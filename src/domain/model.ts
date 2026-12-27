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
  invoiceId: string
  tripId?: string
  claimId?: string
  needsInvoice?: boolean
  attachments?: Attachment[]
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

export interface Attachment {
  id: string
  fileName: string
  mime: string
  size: number
}

export interface Trip {
  id: string
  name: string
  from: string
  to: string
  note: string
}

export interface AllowanceRate {
  name: string
  dailyFen: number
}

export interface AllowanceSettings {
  rates: AllowanceRate[]
  autoIncome: boolean
}

export type ClaimLine =
  | { kind:"allowance", name:string, dailyFen:number, halfDays:number, note:string }
  | { kind:"expense", name:string, amountFen:number, billId:string, note:string }

export interface Claim {
  tripId: string
  lines: ClaimLine[]
  allowancePaidFen: number
  recordIncome: boolean
  id: string
  name: string
  state: "draft" | "submitted" | "returned" | "paid"
  invoiceIds: string[]
  requestedFen: number
  paidFen: number
  submittedOn: string
  paidOn: string
  note: string
}

export interface Features {
  invoices: boolean
  trips: boolean
  claims: boolean
  matching: boolean
  similar: boolean
}

export const defaults: Features = {invoices:true,trips:false,claims:false,matching:false,similar:true}

export interface Settings {
  allowance: AllowanceSettings
  features?: Features
  budgetFen: number | null
  invoiceDate: InvoiceDatePreference
}

export interface ReadIssue {
  file: string
  reason: string
}
