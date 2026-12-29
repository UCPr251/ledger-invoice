import type { AllowanceSettings, Bill, Claim, ClaimLine, DayUnits } from "../model.ts"
import { distribute } from "../money/distribute.ts"
import { halfDays, rateKey } from "./trip-days.ts"
import type { InvoiceGroup } from "../invoices/register.ts"
import { addFen, assertFen, formatFen, parseYuanToFen } from "../money/money.ts"

export function defaultAllowance():AllowanceSettings {
  return {autoIncome:true,rates:[{name:"差旅补贴",dailyFen:8000}]}
}

export function checkSettings(raw:unknown):AllowanceSettings {
  const config=raw as AllowanceSettings
  if (typeof config?.autoIncome!=="boolean" || !Array.isArray(config.rates)) throw new Error("差补设置不完整")
  const names=new Set<string>()
  for (const rate of config.rates) {
    if (typeof rate?.name!=="string" || !rate.name.trim() || names.has(rateKey(rate.name))) throw new Error("请填写不同的补贴名称")
    names.add(rateKey(rate.name))
    assertFen(rate.dailyFen)
    if (!rate.dailyFen) throw new Error("每日标准须大于零")
  }
  return config
}

export function parseHalfDays(input:string) {
  const value=input.trim()
  if (!/^(?:0|[1-9]\d*)(?:\.[05]0?)?$/.test(value)) throw new Error("天数须为 0.5 天的整数倍")
  const count=Number(value)*2
  if (!Number.isSafeInteger(count) || count<1) throw new Error("补贴天数至少为半天")
  return count
}

/** 每项按半天数计算，半分进一分。金额全程使用整数。 */
export function lineAmount(row:ClaimLine) {
  if (row.kind!=="allowance") {
    assertFen(row.amountFen)
    if (!row.amountFen) throw new Error("费用金额须大于零")
    return row.amountFen
  }
  assertFen(row.dailyFen)
  const count=halfDays(row)
  if (!row.dailyFen || !Number.isSafeInteger(count) || count<1) throw new Error("请核对天数和每日标准")
  const value=Number((BigInt(row.dailyFen)*BigInt(count)+1n)/2n)
  assertFen(value)
  return value
}

export function sumLines(lines:readonly ClaimLine[]) {
  const totals={allowance:0,expense:0,total:0}
  for (const row of lines) {
    const value=lineAmount(row)
    const key=row.kind==="expense"?"expense":"allowance"
    totals[key]=addFen(totals[key],value)
    totals.total=addFen(totals.total,value)
  }
  return totals
}

/** 每组发票只走一遍。跨行程拆票可在任一所属行程申请，每次按整张票计。 */
export function pendingByTrip(groups:readonly InvoiceGroup[], owners:ReadonlyMap<string,Claim>) {
  const result=new Map<string,InvoiceGroup[]>()
  for (const group of groups) {
    if (group.invoice.progress?.state!=="draft" || owners.has(group.invoice.id) || group.bills.some(b=>b.type!=="expense")) continue
    const seen=new Set<string>()
    for (const bill of group.bills) {
      if (!bill.tripId || bill.type!=="expense" || seen.has(bill.tripId)) continue
      seen.add(bill.tripId)
      const list=result.get(bill.tripId) ?? []
      list.push(group)
      result.set(bill.tripId,list)
    }
  }
  return result
}

export function pendingExpenses(bills:readonly Bill[], owners:ReadonlyMap<string,Claim>) {
  const groups=new Map<string,Bill[]>()
  for (const b of bills) {
    if (!b.tripId || b.invoiceId || b.needsInvoice || b.type!=="expense" || !b.amountFen ||
        b.progress?.state!=="draft" || owners.has(b.id)) continue
    const rows=groups.get(b.tripId) ?? []
    rows.push(b)
    groups.set(b.tripId,rows)
  }
  return groups
}

export function expenseLine(b:Bill, name:string):ClaimLine {
  return {kind:"expense",name,billId:b.id,amountFen:b.amountFen,note:b.remark}
}

export const incomePrefix="allowance-income-"

export function allowanceShares(c:Claim) {
  const sums=new Map<string,number>()
  for (const line of c.lines) if (line.kind!=="expense") {
    const id=line.tripId || ""
    sums.set(id,addFen(sums.get(id) ?? 0,lineAmount(line)))
  }
  return distribute([...sums].map(([id,amountFen])=>({id,amountFen})),c.allowancePaidFen)
}

/** 每个行程一笔差补收入，与报销单共享生命周期，补贴尾差按整数分分配。 */
export function claimIncomes(c:Claim):Bill[] {
  if (!c.recordIncome || c.state!=="paid" || !c.allowancePaidFen) return []
  return allowanceShares(c).filter(s=>s.amountFen>0).map(({id,amountFen})=>({
    id:incomePrefix+c.id+"/"+id,claimId:c.id,date:c.paidOn,amountFen,type:"income",
    categoryId:"allowance",categorySource:"auto",invoiceId:"",remark:"差补 · "+c.name,
    ...(id ? {tripId:id} : {}),
  }))
}

export function checkLinks(claims:readonly Claim[], bills:readonly Bill[], trips:ReadonlySet<string>) {
  const byId=new Map<string,Bill>()
  const eligible=new Map<string,Set<string>>()
  const invalid=new Set<string>()
  for (const bill of bills) {
    if (byId.has(bill.id)) throw new Error("存在重复账单，请等待同步完成后重试")
    byId.set(bill.id,bill)
    if (bill.invoiceId) {
      if (bill.type!=="expense") invalid.add(bill.invoiceId)
      else {
        const ids=eligible.get(bill.invoiceId) ?? new Set<string>()
        if (bill.tripId) ids.add(bill.tripId)
        eligible.set(bill.invoiceId,ids)
      }
    }
  }
  for (const c of claims) {
    const selected=new Set(c.trips.map(t=>t.id))
    if (c.trips.some(t=>!trips.has(t.id))) throw new Error("报销单的行程已移除或尚未同步")
    if (c.invoiceIds.some(id=>invalid.has(id) || !eligible.has(id))) throw new Error("报销单发票缺少对应支出，请核对账单或等待同步完成")
    for (const id of c.invoiceIds) for (const trip of eligible.get(id)!) {
      if (!selected.has(trip)) throw new Error("发票涉及其他行程，请核对报销单关联的行程")
    }
    for (const row of c.lines) {
      if (row.kind!=="expense") continue
      const bill=byId.get(row.billId)
      if (!bill || bill.type!=="expense" || bill.invoiceId || bill.needsInvoice || bill.progress?.state==="paid" || row.amountFen!==bill.amountFen) {
        throw new Error("关联的无票支出已变化，请核对原账单")
      }
      if (bill.tripId && !selected.has(bill.tripId)) throw new Error("无票支出所属行程未关联，请核对报销单")
    }
  }
}

export interface LineInput {
  /** 草稿内区分同名的多个差补区间。parseLine 不写入这个标识。 */
  key:symbol
  kind:ClaimLine["kind"]
  name:string
  amount:string
  days:string
  tripId?:string
  dates?:DayUnits
  billId:string
  note:string
}

export function parseLine(input:LineInput):ClaimLine {
  const common={name:input.name.trim(),note:input.note.trim()}
  const fen=parseYuanToFen(input.amount)
  if (input.kind==="allowance") {
    if (input.tripId) return {...common,kind:"allowance",dailyFen:fen,tripId:input.tripId,dates:{...input.dates}}
    return {...common,kind:"allowance",dailyFen:fen,halfDays:parseHalfDays(input.days)}
  }
  if (input.kind==="bonus") return {...common,kind:"bonus",amountFen:fen,...(input.tripId?{tripId:input.tripId}:{})}
  if (!input.billId) throw new Error("请选择实际支出账单")
  return {...common,kind:"expense",amountFen:fen,billId:input.billId}
}

export function lineInput(row:ClaimLine):LineInput {
  const extra=row.kind==="allowance"
    ? {amount:formatFen(row.dailyFen),days:row.dates?"":String(row.halfDays/2),billId:"",
       ...(row.dates ? {tripId:row.tripId,dates:{...row.dates}} : {})}
    : {amount:formatFen(row.amountFen),days:"",billId:row.kind==="expense"?row.billId:"",
       ...(row.kind==="bonus" && row.tripId ? {tripId:row.tripId} : {})}
  return {key:Symbol(),kind:row.kind,name:row.name,note:row.note,...extra}
}

/** 有差额时不能假定公司扣减的是垫付费用，必须明确差补实收。 */
export function paidAllowance(amount:string, paid:number, requested:number, allowance:number, total=requested) {
  if (!allowance) return 0
  if (!amount.trim() && (paid!==requested || paid!==total || paid<allowance)) throw new Error("请填写实收差补，未收到时填 0")
  const value=amount.trim() ? parseYuanToFen(amount) : allowance
  if (value>Math.min(paid,allowance)) throw new Error("实收差补不能超过差补合计或到账金额")
  return value
}
