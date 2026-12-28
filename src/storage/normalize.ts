import { checkProgress } from "../domain/bills/workflow.ts"
import { refundPrefix } from "../domain/bills/accounting.ts"
import { checkSettings, defaultAllowance, incomePrefix } from "../domain/bills/allowance.ts"
// 读入时补默认值；账单 type 非法或金额不是非负整数分时丢掉该条并记下原因，不让整份文件失败

import { defaults } from "../domain/model.ts"
import type {
  Bill, Progress,
  Attachment,
  Category,
  CategorySource,
  CustomIcon,
  InvoiceMeta,
  ReadIssue,
  Rule,
  Settings,
} from "../domain/model.ts"

interface ListRead<T> {
  value: T[]
  issues: ReadIssue[]
  broken: boolean
}

export function normalizeSettings(raw: unknown, file: string): { value: Settings, issues: ReadIssue[] } {
  const value: Settings = { basis:"cash", budgetFen: null, invoiceDate: "actual", allowance:defaultAllowance() }
  if (raw == null) return { value, issues: [] }
  if (!isRecord(raw)) {
    return { value, issues: [{ file, reason: "设置不是对象" }] }
  }
  if (raw.basis!=="cash" && raw.basis!=="personal") return {value,issues:[{file,reason:"收支统计方式无效"}]}
  value.basis=raw.basis
  try { value.allowance=checkSettings(raw.allowance) }
  catch (e) { return {value,issues:[{file,reason:(e as Error).message}]} }
  if ("features" in raw) {
    const features = raw.features
    if (!isRecord(features) || Object.keys(defaults).some(k=>typeof features[k] !== "boolean")) {
      return {value,issues:[{file,reason:"功能设置损坏"}]}
    }
    value.features = {...defaults,...features}
  }
  if (raw.invoiceDate === "issue") value.invoiceDate = "issue"
  const amount = raw.budgetFen
  if (amount == null) return { value, issues: [] }
  if (typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0) {
    value.budgetFen = amount
    return { value, issues: [] }
  }
  return { value, issues: [{ file, reason: "预算不是非负整数分" }] }
}

export function normalizeCategories(raw: unknown, file: string): ListRead<Category> {
  return mapList(raw, "categories", file, categoryFrom)
}

export function normalizeIcons(raw: unknown, file: string): ListRead<CustomIcon> {
  return mapList(raw, "icons", file, iconFrom)
}

export function normalizeRules(raw: unknown, file: string): ListRead<Rule> {
  return mapList(raw, "rules", file, ruleFrom)
}

export function normalizeBills(raw: unknown, file: string): ListRead<Bill> {
  return mapList(raw, "bills", file, billFrom)
}

export function normalizeMonths(raw: unknown, file: string): { value: string[], issues: ReadIssue[], broken: boolean } {
  const list = listDocument(raw, "months", file)
  if (list.broken) return { value: [], issues: list.issues, broken: true }
  const seen = new Set<string>()
  const value: string[] = []
  for (const item of list.items) {
    if (typeof item !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(item)) {
      list.issues.push({ file, reason: `月份非法: ${String(item)}` })
      continue
    }
    if (seen.has(item)) continue
    seen.add(item)
    value.push(item)
  }
  value.sort()
  return { value, issues: list.issues, broken: false }
}

export interface InvoiceIndexRow {
  id: string
  progress: Progress|null
  contentHash: string
  invoiceNumber: string
  fileName: string
  mime: string
}

/** 报销状态只存索引，共用同一发票的账单始终引用同一个状态 */
export function normalizeInvoiceIndex(
  raw: unknown,
  file: string,
): { value: InvoiceIndexRow[], issues: ReadIssue[], broken: boolean } {
  const list = listDocument(raw, "invoices", file)
  if (list.broken) return { value: [], issues: list.issues, broken: true }
  if (raw != null && (!isRecord(raw) || !Array.isArray(raw.invoices))) {
    return { value: [], issues: [{ file, reason: "发票索引缺少列表" }], broken: true }
  }
  const value: InvoiceIndexRow[] = []
  const seen = new Set<string>()
  for (const item of list.items) {
    if (!isRecord(item)) {
      list.issues.push({ file, reason: "发票索引项不是对象" })
      continue
    }
    const id = text(item, "id")
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || seen.has(id) || id === "index") {
      list.issues.push({ file, reason: "发票 ID 无效或重复" })
      continue
    }
    seen.add(id)
    const progress=item.progress as Progress|null
    try { if (progress!==null) checkProgress(progress) }
    catch { list.issues.push({file,reason:"发票报销状态无效"}); continue }
    value.push({
      id, progress,
      contentHash: text(item, "contentHash"),
      invoiceNumber: text(item, "invoiceNumber"),
      fileName: text(item, "fileName"),
      mime: text(item, "mime"),
    })
  }
  return { value, issues: list.issues, broken: false }
}

/** 发票元数据 */
export function normalizeInvoice(raw: unknown, file: string): { value: InvoiceMeta | null, issues: ReadIssue[] } {
  if (raw == null) return { value: null, issues: [] }
  if (!isRecord(raw)) {
    return { value: null, issues: [{ file, reason: "发票元数据不是对象" }] }
  }
  return {
    value: {
      id: text(raw, "id"),
      fileName: text(raw, "fileName"),
      mime: text(raw, "mime"),
      contentHash: text(raw, "contentHash"),
      invoiceNumber: text(raw, "invoiceNumber"),
      text: text(raw, "text"),
    },
    issues: [],
  }
}

function mapList<T>(
  raw: unknown,
  key: string,
  file: string,
  mapItem: (item: unknown, file: string, issues: ReadIssue[]) => T | null,
): ListRead<T> {
  const list = listDocument(raw, key, file)
  if (list.broken) return { value: [], issues: list.issues, broken: true }
  const value: T[] = []
  for (const item of list.items) {
    const mapped = mapItem(item, file, list.issues)
    if (mapped) value.push(mapped)
  }
  return { value, issues: list.issues, broken: false }
}

function listDocument(raw: unknown, key: string, file: string): {
  items: unknown[]
  issues: ReadIssue[]
  broken: boolean
} {
  if (raw == null) return { items: [], issues: [], broken: false }
  if (!isRecord(raw)) {
    return { items: [], issues: [{ file, reason: "文件不是对象" }], broken: true }
  }
  if (!(key in raw) || raw[key] == null) {
    return { items: [], issues: [], broken: false }
  }
  if (!Array.isArray(raw[key])) {
    return { items: [], issues: [{ file, reason: `${key} 不是数组` }], broken: true }
  }
  return { items: raw[key], issues: [], broken: false }
}

function categoryFrom(raw: unknown, file: string, issues: ReadIssue[]): Category | null {
  if (!isRecord(raw)) {
    issues.push({ file, reason: "类别不是对象" })
    return null
  }
  const parentId = typeof raw.parentId === "string" && raw.parentId !== "" ? raw.parentId : null
  return {
    id: text(raw, "id"),
    parentId,
    name: text(raw, "name"),
    icon: text(raw, "icon"),
    matchPattern: text(raw, "matchPattern"),
    sort: typeof raw.sort === "number" && Number.isSafeInteger(raw.sort) ? raw.sort : 0,
  }
}

/**
 * type 不是 income / expense，或 amountFen 存在但不是非负整数分时丢掉该条
 * 缺 amountFen 记 0，缺 categorySource 记 manual，无发票记空字符串
 */
function billFrom(raw: unknown, file: string, issues: ReadIssue[]): Bill | null {
  if (!isRecord(raw)) {
    issues.push({ file, reason: "账单不是对象" })
    return null
  }
  if (text(raw,"id").startsWith(incomePrefix) || text(raw,"id").startsWith(refundPrefix) || "refundOf" in raw || "claimId" in raw) {
    issues.push({file,reason:"自动生成的收入不能重复存为普通账单"})
    return null
  }
  if (raw.type !== "income" && raw.type !== "expense") {
    issues.push({ file, reason: `账单类型非法: ${String(raw.type)}` })
    return null
  }
  let amountFen = 0
  if ("amountFen" in raw && raw.amountFen != null) {
    const amount = raw.amountFen
    if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0) {
      issues.push({ file, reason: `账单金额非法: ${text(raw, "id")}` })
      return null
    }
    amountFen = amount
  }
  const progress=raw.progress as Progress|undefined
  if (progress!==undefined) {
    try {
      checkProgress(progress)
      if (raw.invoiceId || raw.type!=="expense" || (progress.paidFen ?? 0)>amountFen || (raw.needsInvoice && progress.state!=="draft"))
        throw new Error("账单报销信息与支出不符")
    } catch (e) { issues.push({file,reason:(e as Error).message}); return null }
  }
  const attachments: Attachment[] = []
  if (raw.attachments !== undefined) {
    if (!Array.isArray(raw.attachments)) issues.push({file,reason:"附件列表损坏"})
    else for (const a of raw.attachments) {
      if (!isRecord(a) || !/^[a-zA-Z0-9_-]+$/.test(text(a,"id")) || !text(a,"fileName") ||
          typeof a.size !== "number" || !Number.isSafeInteger(a.size) || a.size <= 0 ||
          attachments.some(item => item.id === a.id)) {
        issues.push({file,reason:"附件信息损坏"})
        continue
      }
      attachments.push({id:text(a,"id"),fileName:text(a,"fileName"),mime:text(a,"mime"),size:a.size})
    }
  }
  const categorySource: CategorySource = raw.categorySource === "auto" ? "auto" : "manual"
  return {
    id: text(raw, "id"),
    type: raw.type,
    date: text(raw, "date"),
    amountFen,
    categoryId: text(raw, "categoryId"),
    remark: text(raw, "remark"),
    invoiceId:text(raw,"invoiceId"),
    ...(progress ? {progress} : {}),
    ...(text(raw,"tripId") ? {tripId:text(raw,"tripId")} : {}),
    ...(!raw.invoiceId && raw.needsInvoice === true ? {needsInvoice:true} : {}),
    ...(attachments.length ? {attachments} : {}),
    categorySource,
  }
}

function ruleFrom(raw: unknown, file: string, issues: ReadIssue[]): Rule | null {
  if (!isRecord(raw)) {
    issues.push({ file, reason: "规则不是对象" })
    return null
  }
  return {
    id: text(raw, "id"),
    pattern: text(raw, "pattern"),
    categoryId: text(raw, "categoryId"),
    enabled: raw.enabled !== false,
    sort: typeof raw.sort === "number" && Number.isSafeInteger(raw.sort) ? raw.sort : 0,
  }
}

function iconFrom(raw: unknown, file: string, issues: ReadIssue[]): CustomIcon | null {
  if (!isRecord(raw)) {
    issues.push({ file, reason: "图标不是对象" })
    return null
  }
  return {
    name: text(raw, "name"),
    svg: text(raw, "svg"),
  }
}

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === "string" ? value : ""
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
