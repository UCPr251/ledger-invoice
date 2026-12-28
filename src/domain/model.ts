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

export type Stage = "draft" | "submitted" | "returned" | "paid"
export type Basis = "cash" | "personal"
export interface Allocation { billId:string, amountFen:number }

export interface Progress {
  state:Stage
  submittedOn:string
  paidOn:string
  paidFen:number | null // 独立费用留空时按全额到账
  note:string
  allocations?:Allocation[]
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
  progress?: Progress
  refundOf?: string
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
  | { kind:"bonus", name:string, amountFen:number, note:string }

export interface Claim extends Progress {
  tripId: string
  lines: ClaimLine[]
  allowancePaidFen: number
  recordIncome: boolean
  id: string
  name: string
  invoiceIds: string[]
  requestedFen: number
  paidFen: number
}

export interface Features {
  invoices: boolean
  trips: boolean
  claims: boolean
  matching: boolean
  similar: boolean
}

export const defaults: Features = {invoices:true,trips:true,claims:true,matching:true,similar:true}

export interface Settings {
  basis: Basis
  allowance: AllowanceSettings
  features?: Features
  budgetFen: number | null
  invoiceDate: InvoiceDatePreference
}

export interface ReadIssue {
  file: string
  reason: string
}
