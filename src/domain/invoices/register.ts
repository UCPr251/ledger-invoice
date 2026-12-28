import type { Bill, Stage } from "../model.ts"
import type { InvoiceIndexRow } from "../../storage/normalize.ts"
import { addFen } from "../money/money.ts"

export type Status = "all" | "none" | "outstanding" | Stage
export function matchesStatus(state:Stage|undefined, status:Status) {
  if (status==="outstanding") return !!state && state!=="paid"
  return status==="all" || (state ?? "none")===status
}
export interface Period { from: string, to: string }
export interface InvoiceGroup {
  invoice: InvoiceIndexRow
  bills: Bill[]
  amountFen: number
}

/** 日期约束作用于账单。跨月拆票只汇总区间内的金额，原件和报销状态始终按票处理。 */
export function invoiceGroups(bills: readonly Bill[], index: readonly InvoiceIndexRow[], period: Period, status: Status = "all", text = "", owners?:ReadonlyMap<string,{state:Stage}>) {
  const byId = new Map(index.map(row => [row.id, row]))
  const groups = new Map<string, InvoiceGroup>()
  for (const bill of bills) {
    if (bill.date < period.from || (period.to && bill.date > period.to)) continue
    const id = bill.invoiceId
    const invoice = byId.get(id)
    if (!invoice || !matchesStatus(owners?.get(id)?.state ?? invoice.progress?.state,status)) continue
    const group: InvoiceGroup = groups.get(id) ?? { invoice, bills: [], amountFen: 0 }
    group.bills.push(bill)
    group.amountFen = addFen(group.amountFen, bill.amountFen)
    groups.set(id, group)
  }
  const needle = text.trim().toLowerCase()
  const result = [...groups.values()].filter(({ invoice, bills }) => !needle ||
    [invoice.fileName, invoice.invoiceNumber, ...bills.map(b => b.remark)].some(s => s.toLowerCase().includes(needle)))
  for (const group of result) group.bills.sort(newest)
  return result.sort((a, b) => newest(a.bills[0], b.bills[0]))
}

export function newest(a: Bill, b: Bill) {
  return b.date.localeCompare(a.date)
}

export function sumGroups(groups: readonly InvoiceGroup[]) {
  return groups.reduce((total, group) => addFen(total, group.amountFen), 0)
}
