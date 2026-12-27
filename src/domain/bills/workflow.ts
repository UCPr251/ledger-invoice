import { sumLines } from "./allowance.ts"
import type { Attachment, Bill, Claim, Trip } from "../model.ts"
import { assertFen } from "../money/money.ts"

export const stages = {draft:"待提交",submitted:"已提交",returned:"已退回",paid:"已到账"} as const

function validDate(date:string) {
  const time = Date.parse(date + "T00:00:00Z")
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(time) && new Date(time).toISOString().startsWith(date)
}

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
    if (!validDate(row.from) || !validDate(row.to) || row.from > row.to) throw new Error("请核对行程起止日期")
    if (names.has(row.name)) throw new Error("已有同名行程")
    names.add(row.name)
  })
}

export function claimsFrom(raw:unknown, index:readonly {id:string,reimbursed:boolean}[]) {
  const available = new Map(index.map(row=>[row.id,row.reimbursed]))
  const linked = new Set<string>()
  return records<Claim>(raw,"报销单",row=>{
    if (!Object.hasOwn(stages,row.state) || typeof row.tripId!=="string" || !Array.isArray(row.invoiceIds) ||
        !Array.isArray(row.lines) || typeof row.recordIncome!=="boolean") throw new Error("报销单信息不完整")
    if (!row.invoiceIds.length && !row.lines.length) throw new Error("请选择发票或添加无票费用")
    for (const item of row.lines) {
      if (typeof item?.name!=="string" || !item.name.trim() || typeof item.note!=="string") throw new Error("请填写无票费用名称")
      if (item.kind==="allowance") continue
      if (item.kind!=="expense" || typeof item.billId!=="string") throw new Error("无票费用类型错误")
      if (item.billId) {
        if (linked.has(item.billId)) throw new Error("同一笔支出不能重复报销")
        linked.add(item.billId)
      }
    }
    const {allowance}=sumLines(row.lines)
    assertFen(row.allowancePaidFen)
    if (row.allowancePaidFen>Math.min(row.paidFen,allowance) || (row.state!=="paid" && (row.paidFen || row.paidOn || row.allowancePaidFen)) ||
        (row.recordIncome && !row.allowancePaidFen)) throw new Error("请核对实收差补金额")
    for (const id of row.invoiceIds) {
      if (!available.has(id)) throw new Error("发票已移除或已关联其他报销单")
      if (available.get(id) !== (row.state === "paid")) throw new Error("发票与报销单状态不一致")
      available.delete(id)
    }
    assertFen(row.requestedFen)
    assertFen(row.paidFen)
    if (!row.requestedFen) throw new Error("请填写申请金额")
    if (row.state !== "draft" && !validDate(row.submittedOn)) throw new Error("请填写提交日期")
    if (row.state === "paid" && (!validDate(row.paidOn) || row.paidOn < row.submittedOn || !row.paidFen)) {
      throw new Error("请核对到账日期和实际到账金额")
    }
  })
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
