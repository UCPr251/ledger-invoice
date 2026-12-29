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
  origin?: string
  destination?: string
  from: string
  /** 未填返回日的行程持续进行，今天只用于计算，不回写。 */
  to?: string
  note: string
}

export interface ClaimPeriod {
  from:string
  to:string
}

/** 手选费用可以只关联行程。分期申请另外保存本次区间，保留完整行程快照。 */
export interface ClaimTrip extends Trip {
  /** 进行中行程的快照日，单独选票时也要固定日历范围。 */
  asOf?:string
  period?:ClaimPeriod
}

export interface AllowanceRate {
  name: string
  dailyFen: number
}

export interface AllowanceSettings {
  rates: AllowanceRate[]
  autoIncome: boolean
}

/** 一个日期最多两份半天，同类差补共用额度。 */
export type DayUnits = Record<string,1|2>
export type AllowanceLine = { kind:"allowance", name:string, dailyFen:number, note:string } & (
  | { tripId:string, dates:DayUnits, halfDays?:never }
  | { tripId?:never, dates?:never, halfDays:number }
)

export type ClaimLine =
  | AllowanceLine
  | { kind:"expense", name:string, amountFen:number, billId:string, note:string }
  | { kind:"bonus", name:string, amountFen:number, note:string, tripId?:string }

export interface Claim extends Progress {
  /** 一份报销单只保存一组行程快照。实际支出仍按原账单的行程归集。 */
  trips: ClaimTrip[]
  /** 草稿中明确排除的费用，后续只提示新出现的项目。 */
  ignored?: {invoiceIds:string[], billIds:string[]}
  supplementOf?: string[]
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
