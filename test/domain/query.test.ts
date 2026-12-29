import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type {
  Bill,
  Category,
  InvoiceMeta,
} from "../../src/domain/model.ts"
import { searchBills, summarize } from "../../src/domain/bills/query.ts"

const categories: Category[] = [
  category("meal", "餐饮", null),
  category("breakfast", "早餐", "meal"),
  category("lunch", "午餐", "meal"),
  category("travel", "出行", null),
  category("wage", "工资", null),
]

const invoices: InvoiceMeta[] = [
  invoice("inv-1", "INV-001", "正文里的星巴克"),
  invoice("inv-2", "ZZ-9", ""),
]

describe("searchBills", () => {
  it("includes the category and its descendants, and excludes siblings", () => {
    const bills = [
      bill("parent", "expense", "2026-11-01", 100, "meal"),
      bill("morning", "expense", "2026-11-01", 200, "breakfast"),
      bill("noon", "expense", "2026-11-01", 300, "lunch"),
      bill("ride", "expense", "2026-11-01", 400, "travel"),
    ]

    assert.deepEqual(ids(searchBills(bills, categories, [], { categoryId: "breakfast" })), ["morning"])
    assert.deepEqual(ids(searchBills(bills, categories, [], { categoryId: "meal" })), ["parent", "morning", "noon"])
    assert.deepEqual(ids(searchBills(bills, categories, [], { categoryId: "travel" })), ["ride"])
  })

  it("matches remark, category name and invoice number, ignoring case", () => {
    const bills = [
      bill("coffee", "expense", "2026-11-01", 100, "breakfast", { remark: "星巴克" }),
      bill("ride", "expense", "2026-11-02", 200, "travel", { invoiceId: "inv-1" }),
      bill("other", "expense", "2026-11-03", 300, "lunch", { invoiceId: "inv-2" }),
    ]

    assert.deepEqual(ids(searchBills(bills, categories, invoices, { text: "星巴克" })), ["coffee"])
    assert.deepEqual(ids(searchBills(bills, categories, invoices, { text: "早餐" })), ["coffee"])
    assert.deepEqual(ids(searchBills(bills, categories, invoices, { text: "inv-001" })), ["ride"])
    assert.deepEqual(ids(searchBills(bills, categories, invoices, { text: "zz-9" })), ["other"])
  })

  it("treats from and to as a closed date interval and filters type and invoice presence", () => {
    const bills = [
      bill("before", "expense", "2026-11-01", 100, "meal"),
      bill("start", "expense", "2026-11-02", 100, "meal", { invoiceId: "inv-1" }),
      bill("end", "income", "2026-11-03", 100, "wage"),
      bill("after", "expense", "2026-11-04", 100, "meal"),
    ]

    assert.deepEqual(
      ids(searchBills(bills, categories, invoices, { from: "2026-11-02", to: "2026-11-03" })),
      ["start", "end"],
    )
    assert.deepEqual(ids(searchBills(bills, categories, invoices, { type: "income" })), ["end"])
    assert.deepEqual(ids(searchBills(bills, categories, invoices, { hasInvoice: true })), ["start"])
    assert.deepEqual(
      ids(searchBills(bills, categories, invoices, { hasInvoice: false })),
      ["before", "end", "after"],
    )
  })
})

describe("summarize", () => {
  it("gives the same totals for filtered lists and a query across nested categories", () => {
    const rows = [
      bill("parent", "expense", "2026-10-31", 1200, "meal"),
      bill("a", "expense", "2026-11-01", 600, "breakfast"),
      bill("b", "expense", "2026-11-02", 880, "lunch"),
      bill("other", "expense", "2026-11-02", 650, "travel"),
    ]
    const query = { categoryId: "meal", from: "2026-11-01" }
    const result = summarize(searchBills(rows, categories, [], query))
    assert.deepEqual(result, summarize(rows, categories, [], query))
    assert.equal(result.expenseFen, 1480)
    assert.deepEqual(result.byCategory.map(item => item.categoryId), ["breakfast", "lunch"])
    assert.deepEqual(summarize([]), { incomeFen: 0, expenseFen: 0, byCategory: [], byDate: [] })
  })

  it("separates expense and income, and totals by day and by the bill category only", () => {
    const bills = [
      bill("morning-a", "expense", "2026-11-01", 10, "breakfast"),
      bill("morning-b", "expense", "2026-11-01", 20, "breakfast"),
      bill("pay", "income", "2026-11-01", 500, "wage"),
      bill("parent", "expense", "2026-11-02", 100, "meal"),
    ]

    const summary = summarize(bills)

    assert.equal(summary.expenseFen, 130)
    assert.equal(summary.incomeFen, 500)
    assert.deepEqual(summary.byCategory, [
      { categoryId: "breakfast", expenseFen: 30, incomeFen: 0 },
      { categoryId: "meal", expenseFen: 100, incomeFen: 0 },
      { categoryId: "wage", expenseFen: 0, incomeFen: 500 },
    ])
    assert.deepEqual(summary.byDate, [
      { date: "2026-11-01", expenseFen: 30, incomeFen: 500 },
      { date: "2026-11-02", expenseFen: 100, incomeFen: 0 },
    ])
  })
})

function category(id: string, name: string, parentId: string | null): Category {
  return {
    id,
    parentId,
    name,
    icon: "",
    matchPattern: "",
    sort: 0,
  }
}

function invoice(id: string, invoiceNumber: string, text: string): InvoiceMeta {
  return {
    id,
    fileName: `${id}.pdf`,
    mime: "application/pdf",
    contentHash: id,
    invoiceNumber,
    text,
  }
}

function bill(
  id: string,
  type: Bill["type"],
  date: string,
  amountFen: number,
  categoryId: string,
  extra: Partial<Pick<Bill, "remark" | "invoiceId">> = {},
): Bill {
  return {
    id,
    type,
    date,
    amountFen,
    categoryId,
    remark: extra.remark ?? "",
    invoiceId: extra.invoiceId ?? "",
    categorySource: "manual",
  }
}

function ids(bills: readonly Bill[]): string[] {
  return bills.map((item) => item.id)
}
