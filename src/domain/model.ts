export type BillType = "income" | "expense"

export type CategorySource = "auto" | "manual"

export interface Category {
  id: string
  parentId: string | null
  name: string
  icon: string
  matchPattern: string
  sort: number
}

export interface Bill {
  id: string
  type: BillType
  date: string
  amountFen: number
  categoryId: string
  remark: string
  invoiceIds: string[]
  categorySource: CategorySource
}

export interface InvoiceMeta {
  id: string
  fileName: string
  mime: string
  contentHash: string
  invoiceNumber: string
  text: string
}

export interface Rule {
  id: string
  pattern: string
  categoryId: string
  enabled: boolean
  sort: number
}

export interface CustomIcon {
  name: string
  svg: string
}

export type InvoiceDatePreference = "actual" | "issue"

export interface Settings {
  budgetFen: number | null
  invoiceDate: InvoiceDatePreference
}

export interface ReadIssue {
  file: string
  reason: string
}
