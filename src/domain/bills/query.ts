import type {
  Bill,
  Category,
  InvoiceMeta,
} from "../model.ts"
import { addFen } from "../money/money.ts"
import type { BillType } from "../model.ts"

export interface BillQuery {
  text?: string
  categoryId?: string
  from?: string
  to?: string
  type?: BillType
  hasInvoice?: boolean
}

interface CategorySummary {
  categoryId: string
  expenseFen: number
  incomeFen: number
}

interface DaySummary {
  date: string
  expenseFen: number
  incomeFen: number
}

export interface BillSummary {
  expenseFen: number
  incomeFen: number
  byCategory: CategorySummary[]
  byDate: DaySummary[]
}

/**
 * 在已载入的账单上筛选，不读文件
 * text 匹配备注、账单自身类别名、发票号码和文件名，大小写不敏感；发票抽出的正文不参与
 */
export function searchBills(
  bills: readonly Bill[],
  categories: readonly Category[],
  invoices: readonly Pick<InvoiceMeta, "id" | "invoiceNumber" | "fileName">[],
  query: BillQuery,
): Bill[] {
  const accepted = query.categoryId
    ? descendantIds(categories, query.categoryId)
    : null
  const needle = query.text?.trim().toLowerCase() ?? ""
  let categoryNames: Map<string, string> | null = null
  let invoiceNumbers: Map<string, string> | null = null
  if (needle) {
    categoryNames = new Map<string, string>()
    for (const category of categories) categoryNames.set(category.id, category.name)
    invoiceNumbers = new Map<string, string>()
    for (const invoice of invoices) invoiceNumbers.set(invoice.id, (invoice.invoiceNumber + " " + invoice.fileName).toLowerCase())
  }
  const matched: Bill[] = []
  for (const bill of bills) {
    if (query.type && bill.type !== query.type) continue
    if (query.from && bill.date < query.from) continue
    if (query.to && bill.date > query.to) continue
    if (query.hasInvoice === true && bill.invoiceIds.length === 0) continue
    if (query.hasInvoice === false && bill.invoiceIds.length > 0) continue
    if (accepted && !accepted.has(bill.categoryId)) continue
    if (needle && !textHits(bill, needle, categoryNames!, invoiceNumbers!)) continue
    matched.push(bill)
  }
  return matched
}

/**
 * 与 searchBills 使用同一组条件
 * 类别合计只计账单自己的 categoryId，子孙金额不滚入父节点；相加走整数分
 */
export function summarize(
  bills: readonly Bill[],
  categories: readonly Category[],
  invoices: readonly Pick<InvoiceMeta, "id" | "invoiceNumber" | "fileName">[],
  query: BillQuery,
): BillSummary {
  const matched = searchBills(bills, categories, invoices, query)
  let expenseFen = 0
  let incomeFen = 0
  const byCategory = new Map<string, CategorySummary>()
  const byDate = new Map<string, DaySummary>()
  for (const bill of matched) {
    let category = byCategory.get(bill.categoryId)
    if (!category) {
      category = {
        categoryId: bill.categoryId,
        expenseFen: 0,
        incomeFen: 0,
      }
      byCategory.set(bill.categoryId, category)
    }
    let day = byDate.get(bill.date)
    if (!day) {
      day = {
        date: bill.date,
        expenseFen: 0,
        incomeFen: 0,
      }
      byDate.set(bill.date, day)
    }
    if (bill.type === "expense") {
      expenseFen = addFen(expenseFen, bill.amountFen)
      category.expenseFen = addFen(category.expenseFen, bill.amountFen)
      day.expenseFen = addFen(day.expenseFen, bill.amountFen)
    } else {
      incomeFen = addFen(incomeFen, bill.amountFen)
      category.incomeFen = addFen(category.incomeFen, bill.amountFen)
      day.incomeFen = addFen(day.incomeFen, bill.amountFen)
    }
  }
  return {
    expenseFen,
    incomeFen,
    byCategory: [...byCategory.values()].sort((left, right) => {
      if (left.categoryId < right.categoryId) return -1
      if (left.categoryId > right.categoryId) return 1
      return 0
    }),
    byDate: [...byDate.values()].sort((left, right) => {
      if (left.date < right.date) return -1
      if (left.date > right.date) return 1
      return 0
    }),
  }
}

function descendantIds(categories: readonly Category[], rootId: string): Set<string> {
  const children = new Map<string, string[]>()
  for (const category of categories) {
    if (!category.parentId) continue
    const list = children.get(category.parentId)
    if (list) list.push(category.id)
    else children.set(category.parentId, [category.id])
  }
  const accepted = new Set<string>()
  const stack = [rootId]
  while (stack.length > 0) {
    const id = stack.pop()!
    if (accepted.has(id)) continue
    accepted.add(id)
    const next = children.get(id)
    if (next) {
      for (const child of next) stack.push(child)
    }
  }
  return accepted
}

function textHits(
  bill: Bill,
  needle: string,
  categoryNames: Map<string, string>,
  invoiceNumbers: Map<string, string>,
): boolean {
  if (bill.remark.toLowerCase().includes(needle)) return true
  if ((categoryNames.get(bill.categoryId) ?? "").toLowerCase().includes(needle)) return true
  for (const id of bill.invoiceIds) {
    if ((invoiceNumbers.get(id) ?? "").toLowerCase().includes(needle)) return true
  }
  return false
}
