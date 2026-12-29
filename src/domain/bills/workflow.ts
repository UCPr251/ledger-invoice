import { periodError,periodEnds } from "./claim-period.ts"
import { validDate } from "./dates.ts"
import { allowanceUsage } from "./trip-days.ts"
import { sumLines } from "./allowance.ts"
import type { Attachment, Bill, Claim, Trip, Progress } from "../model.ts"
import { assertFen } from "../money/money.ts"

export { validDate }

export const stages = {draft:"待提交",submitted:"已提交",returned:"已退回",paid:"已到账"} as const


function records<T extends Trip | Claim>(raw:unknown, label:string, validate:(row:T)=>void): T[] {
  if (!Array.isArray(raw)) throw new Error(label+"列表损坏")
  const ids = new Set<string>()
  for (const row of raw) {
    if (!row || typeof row.id !== "string" || !/^[\w-]+$/.test(row.id) || ids.has(row.id) ||
        typeof row.name !== "string" || !row.name.trim() || typeof row.note !== "string") throw new Error(label+"信息不完整")
    ids.add(row.id)
    validate(row)
  }
  return raw
}

export function tripsFrom(raw:unknown) {
  const names = new Set<string>()
  return records<Trip>(raw,"行程",row=>{
    if (!validDate(row.from) || row.to!==undefined && row.to!=="" && (!validDate(row.to) || row.from>row.to))
      throw new Error("请核对行程起止日期")
    if ([row.origin,row.destination].some(value=>value!==undefined && typeof value!=="string")) throw new Error("请核对行程出发地和目的地")
    if (names.has(row.name)) throw new Error("已有同名行程")
    names.add(row.name)
  })
}

export function draftProgress():Progress {
  return {state:"draft",submittedOn:"",paidOn:"",paidFen:null,note:""}
}

export function checkProgress(p:Progress, claim=false) {
  if (!p || !Object.hasOwn(stages,p.state) || typeof p.note!=="string" ||
      typeof p.submittedOn!=="string" || typeof p.paidOn!=="string") throw new Error("报销进度不完整")
  if (p.state==="draft" ? p.submittedOn : !validDate(p.submittedOn)) throw new Error("请核对提交日期")
  if (p.paidFen!==null) assertFen(p.paidFen)
  if (p.state==="paid") {
    if (!validDate(p.paidOn) || p.paidOn<p.submittedOn || p.paidFen===0) throw new Error("请核对到账日期和实际到账金额")
  } else if (p.paidOn || p.paidFen || p.allocations) throw new Error("未到账时不能登记回款")
  if (p.allocations) {
    if (!claim || !Array.isArray(p.allocations)) throw new Error("到账明细格式错误")
    const ids=new Set<string>()
    for (const a of p.allocations) {
      if (!a?.billId || ids.has(a.billId)) throw new Error("到账明细重复或缺少账单")
      assertFen(a.amountFen)
      ids.add(a.billId)
    }
  }
}

export function claimsFrom(raw:unknown,index:readonly {id:string,progress:Progress|null}[]) {
  const available = new Map(index.map(row=>[row.id,row]))
  const linked = new Set<string>()
  const claims=records<Claim>(raw,"报销单",row=>{
    if (!Object.hasOwn(stages,row.state) || !Array.isArray(row.trips) || !Array.isArray(row.invoiceIds) ||
        !Array.isArray(row.lines) || typeof row.recordIncome!=="boolean") throw new Error("报销单信息不完整")
    tripsFrom(row.trips)
    for (const t of row.trips) {
      if (t.to ? t.asOf!==undefined : !t.asOf || !validDate(t.asOf)) throw new Error(t.name+" · 请核对行程快照日期")
      if (t.period===undefined) continue
      const error=periodError(t,t.period)
      if (error) throw new Error(t.name+" · "+error)
    }
    const validIds=(ids:string[])=>Array.isArray(ids) && ids.every(id=>typeof id==="string" && !!id) && new Set(ids).size===ids.length
    if (row.ignored!==undefined && (row.state!=="draft" || !row.ignored || !validIds(row.ignored.invoiceIds) || !validIds(row.ignored.billIds)))
      throw new Error("草稿排除的费用记录不完整")
    if (row.supplementOf!==undefined && (!validIds(row.supplementOf) || row.supplementOf.includes(row.id))) throw new Error("补报单关联无效")
    if (!row.invoiceIds.length && !row.lines.length) throw new Error("请选择发票或添加无票费用")
    for (const item of row.lines) {
      if (typeof item?.name!=="string" || !item.name.trim() || typeof item.note!=="string") throw new Error("请填写无票费用名称")
      if (item.kind==="allowance" || item.kind==="bonus") continue
      if (item.kind!=="expense" || typeof item.billId!=="string" || !item.billId) throw new Error("无票费用类型错误")
      if (linked.has(item.billId)) throw new Error("同一笔支出不能重复报销")
      linked.add(item.billId)
    }
    const {allowance}=sumLines(row.lines)
    assertFen(row.allowancePaidFen)
    if (row.allowancePaidFen>Math.min(row.paidFen,allowance) || (row.state!=="paid" && (row.paidFen || row.paidOn || row.allowancePaidFen)) ||
        (row.recordIncome && !row.allowancePaidFen)) throw new Error("请核对实收差补金额")
    for (const id of row.invoiceIds) {
      const invoice=available.get(id)
      if (!invoice) throw new Error("发票已移除或已关联其他报销单，同一张发票只能申请一次")
      available.delete(id)
      if (invoice.progress?.state==="paid") throw new Error("独立到账的发票不可重复报销")
    }
    assertFen(row.requestedFen)
    assertFen(row.paidFen)
    if (!row.requestedFen) throw new Error("请填写申请金额")
    checkProgress(row,true)
  })
  allowanceUsage(claims)
  const parents=new Map(claims.map(c=>[c.id,c]))
  for (const c of claims) for (const id of c.supplementOf ?? []) {
    const parent=parents.get(id)
    if (!parent || parent.supplementOf?.length || !parent.trips.some(t=>c.trips.some(other=>other.id===t.id)))
      throw new Error("请保留补报单对应的原单和共同的行程")
  }
  return claims
}

/** 账本快照的反向索引。只保存引用，不额外持久化。 */
export function indexClaims(claims:readonly Claim[]) {
  const byId=new Map<string,Claim>()
  const byInvoice=new Map<string,Claim>()
  const byTrip=new Map<string,Claim[]>()
  const byExpense=new Map<string,Claim>()
  const supplements=new Map<string,Claim[]>()
  for (const c of claims) {
    byId.set(c.id,c)
    for (const trip of c.trips) {
      const list=byTrip.get(trip.id) ?? []
      list.push(c)
      byTrip.set(trip.id,list)
    }
    for (const id of c.supplementOf ?? []) {
      const list=supplements.get(id) ?? []
      list.push(c)
      supplements.set(id,list)
    }
    for (const id of c.invoiceIds) byInvoice.set(id,c)
    for (const r of c.lines) if (r.kind==="expense") byExpense.set(r.billId,c)
  }
  return {byId,byTrip,byInvoice,byExpense,supplements,until:periodEnds(claims)}
}

export function indexClaimBills(bills:readonly Bill[], {byInvoice,byExpense}:ReturnType<typeof indexClaims>) {
  const byClaim=new Map<string,Bill[]>()
  const allowances=new Map<string,Bill[]>()
  for (const bill of bills) {
    if (bill.tripId && bill.type==="income" && bill.categoryId==="allowance") {
      const entries=allowances.get(bill.tripId) ?? []
      entries.push(bill)
      allowances.set(bill.tripId,entries)
    }
    const owner=bill.invoiceId ? byInvoice.get(bill.invoiceId) : byExpense.get(bill.id)
    if (!owner) continue
    const list=byClaim.get(owner.id) ?? []
    list.push(bill)
    byClaim.set(owner.id,list)
  }
  return {byClaim,allowances}
}

export function attachmentPath(id:string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("附件标识无效")
  return "attachments/" + id + ".bin"
}

export function describeFile(file:File): Attachment {
  const ext = file.name.split(".").at(-1)?.toLowerCase() || ""
  const preview:Record<string,string> = {pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp"}
  return {id:crypto.randomUUID(),fileName:file.name,mime:preview[ext] || "application/octet-stream",size:file.size}
}

export interface Candidate {
  amountFen:number
  date:string
  categoryId:string
  type:Bill["type"]
  id?:string
}

/** 只建议，不自动绑定。金额一致时可跨开票日，日期一致时允许小额偏差。 */
export function pendingMatches(bills:readonly Bill[], input:Candidate) {
  return bills.filter(b=>b.needsInvoice && !b.invoiceId && b.type===input.type && b.id!==input.id)
    .map(b=>{
      const amount = b.amountFen===input.amountFen
      const category = !!input.categoryId && b.categoryId===input.categoryId
      const distance = Math.abs(Date.parse(b.date)-Date.parse(input.date))/86400000
      const near = distance === 0 && category && Math.abs(b.amountFen-input.amountFen)<=Math.max(100,b.amountFen*.1)
      const score = amount || near ? (amount?8:0)+(distance===0?4:distance<=3?2:0)+(category?1:0) : 0
      return {bill:b,score}
    }).filter(r=>r.score>0).sort((a,b)=>b.score-a.score).map(r=>r.bill)
}

export function similarBills<T extends Candidate>(bills:readonly T[], input:Candidate) {
  return bills.filter(b=>b.id!==input.id && input.amountFen>0 && b.type===input.type && b.amountFen===input.amountFen &&
    (b.date===input.date || (input.categoryId && b.categoryId===input.categoryId &&
      Math.abs(Date.parse(b.date)-Date.parse(input.date))<=86400000)))
}
