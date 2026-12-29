import type { Bill } from "../domain/model.ts"
import { parseYuanToFen } from "../domain/money/money.ts"
import { pendingMatches, similarBills, type Candidate } from "../domain/bills/workflow.ts"

interface Options { similar: boolean, matching: boolean }

export interface InvoiceReview {
  linked: readonly Bill[]
  similarLinked?: Bill
  similar: Bill[]
  targets: Bill[]
  repeatOf?: number
  needsConfirmation?: boolean
  similarTo?: number
  similarRepeat?: "sameDay" | "nearby"
}

export function billCandidate(amount: string, date: string, categoryId: string, type: Bill["type"], id: string) {
  try {
    return {amountFen:parseYuanToFen(amount), date, categoryId, type, id}
  } catch {
    // 金额尚未填完时仍须提示同一文件或票号。
    return undefined
  }
}

/** 金额和发票均按账本建索引，编辑批量草稿时只复查相关账单。 */
export function indexReviewBills(bills: readonly Bill[]) {
  const byAmount = new Map<number, Bill[]>()
  const byInvoice = new Map<string, Bill[]>()
  const pending: Bill[] = []
  function append<K>(map: Map<K, Bill[]>, key: K, bill: Bill) {
    const list = map.get(key)
    if (list) list.push(bill)
    else map.set(key, [bill])
  }
  for (const bill of bills) {
    append(byAmount, bill.amountFen, bill)
    if (bill.invoiceId) append(byInvoice, bill.invoiceId, bill)
    else if (bill.needsInvoice) pending.push(bill)
  }
  return {byAmount, byInvoice, pending}
}
type ReviewIndex = ReturnType<typeof indexReviewBills>

/** 同一笔既关联了这张发票，又满足相似条件时，合并展示两个判断。 */
export function reviewBill(
  input: Candidate | undefined, index: ReviewIndex | undefined, linked: readonly Bill[], options: Options,
): InvoiceReview {
  const targets = options.matching && input && index ? pendingMatches(index.pending, input) : []
  if (!options.similar || !input?.date) return {linked, targets, similar:[]}
  const overlap = similarBills(linked, input)
  const similarLinked = overlap.find(b => b.date === input.date) ?? overlap[0]
  const covered = new Set([...linked, ...targets].map(b => b.id))
  const similar = similarBills(index?.byAmount.get(input.amountFen) ?? [], input).filter(b => !covered.has(b.id))
  return {linked, similarLinked, targets, similar}
}

interface ImportRow {
  index: number
  checked: boolean
  group: {first: number, previous?: {id: string}}
  date: string
  category: string
  type: Bill["type"]
  amount: string
  target?: Bill
}

/** 文件是否重复由整批决定，是否会多记一笔则只看勾选项。 */
export function reviewBatch(
  rows: readonly ImportRow[], index: ReviewIndex, options: Options,
) {
  const result = new Map<number, InvoiceReview>()
  const selected = new Map<number, number>()
  const inputs = new Map<number, Candidate>()
  const earlier: (Candidate & {index: number, group: number})[] = []
  for (const row of rows) {
    const {first, previous} = row.group
    const input = row.target ?? billCandidate(row.amount, row.date, row.category, row.type, "import:" + row.index)
    const linked = previous ? index.byInvoice.get(previous.id) ?? [] : []
    const review = reviewBill(input, row.target ? undefined : index, linked, options)
    const prior = selected.get(first)
    if (row.checked && (previous || prior !== undefined)) review.needsConfirmation = true
    if (first !== row.index) {
      review.repeatOf = prior ?? first
      const other = inputs.get(review.repeatOf)
      if (options.similar && input?.date && other && similarBills([other], input).length) {
        review.similarRepeat = other.date === input.date ? "sameDay" : "nearby"
      }
    }
    if (row.checked && prior === undefined) selected.set(first, row.index)
    if (input) inputs.set(row.index, input)
    if (options.similar && input?.date && !row.target) {
      const peer = similarBills(earlier, input).find(b => b.group !== first)
      if (peer) review.similarTo = peer.index
      if (row.checked) earlier.push({...input, index:row.index, group:first})
    }
    result.set(row.index, review)
  }
  return result
}
