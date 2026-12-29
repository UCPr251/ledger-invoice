import { sha256Hex } from "@/domain/invoices/hash.ts"
import { invoiceRemark, parseInvoiceText, preferredInvoiceDate, splitInvoiceLines, type InvoiceActivity } from "@/domain/invoices/invoice-parse.ts"
import { matchText } from "@/domain/categories/match.ts"
import { formatFen } from "@/domain/money/money.ts"
import type { Bill, Category, InvoiceMeta, Rule, InvoiceDatePreference } from "@/domain/model.ts"
import { extractPdfText } from "@/domain/invoices/pdf-text.ts"
import type { LedgerRepository } from "@/storage/repository.ts"

const ACCEPT = new Set(["application/pdf", "image/png", "image/jpeg"])

export interface InvoicePrefill {
  amountYuan: string
  date: string
  issueDate: string
  activity?: InvoiceActivity
  railFare?: boolean
  multiple?: boolean
  categoryId: string
  categorySource: "auto" | "manual"
  remark: string
  invoiceId: string
}

export interface SplitDraftLine {
  date: string
  amountYuan: string
  categoryId: string
  categorySource: "auto" | "manual"
  remark: string
}

export interface ImportInvoiceResult {
  invoice: InvoiceMeta
  prefill: InvoicePrefill
  duplicateBills: Bill[]
  matchedBy?: "file" | "number"
  splitLines: SplitDraftLine[]
}

const pending = new WeakMap<LedgerRepository, Map<string, Uint8Array>>()

export function invoiceBytes(repo: LedgerRepository, file: Pick<InvoiceMeta,"id"|"fileName"|"mime">) {
  return pending.get(repo)?.get(file.id) ?? repo.readInvoiceBytes(file.id, file.fileName, file.mime)
}

/** 用户还没保存账单时丢弃暂存的原文件 */
export function dropPendingInvoice(repo: LedgerRepository, id: string) {
  pending.get(repo)?.delete(id)
}

/** 保存账单前才把原文件和元数据写入私有目录 */
export async function storePendingInvoice(repo: LedgerRepository, invoice: InvoiceMeta): Promise<void> {
  const bytes = pending.get(repo)?.get(invoice.id)
  // 核对期间其他窗口可能已录入同一张发票，不能把它当作新票继续写入。
  const current = await repo.findInvoiceDuplicate(invoice.contentHash, invoice.invoiceNumber)
  if (current ? current.id !== invoice.id : !bytes) {
    throw new Error("发票记录已更改，请重新导入核对")
  }
  if (!bytes) return
  await repo.saveInvoiceBytes(invoice.id, invoice.fileName, invoice.mime, bytes)
  await repo.saveInvoice(invoice)
  dropPendingInvoice(repo, invoice.id)
}

function mimeFromName(name: string): string {
  const lower = name.toLowerCase()
  if (lower.endsWith(".pdf")) return "application/pdf"
  if (lower.endsWith(".png")) return "image/png"
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg"
  return ""
}

/** 识别文件并预填面板，不写账单，也不写入发票文件 */
export async function importInvoiceFile(
  repo: LedgerRepository,
  file: File,
  categories: readonly Category[],
  rules: readonly Rule[],
  recognize = true,
  preference: InvoiceDatePreference = "actual",
): Promise<ImportInvoiceResult> {
  const { invoice, bytes, prefill, splitLines } = await readInvoice(file,categories,rules,recognize,preference)
  const duplicate = await repo.findInvoiceDuplicate(invoice.contentHash,invoice.invoiceNumber)
  if (duplicate) {
    const duplicateBills = await repo.billsReferencingInvoice(duplicate.id)
    return {
      invoice: {...invoice, ...duplicate},
      prefill: {...prefill,invoiceId:duplicate.id},
      duplicateBills, splitLines, matchedBy:invoice.contentHash === duplicate.contentHash ? "file" : "number",
    }
  }
  if (!pending.has(repo)) pending.set(repo,new Map())
  pending.get(repo)!.set(invoice.id,bytes)
  return { invoice, prefill, duplicateBills: [], splitLines }
}

/** 批量核对只保留 File 引用和识别结果，每次处理一份 PDF。 */
export async function readInvoice(
  file: File, categories: readonly Category[], rules: readonly Rule[],
  recognize: boolean, preference: InvoiceDatePreference,
) {
  const mime = mimeFromName(file.name) || file.type
  if (!ACCEPT.has(mime)) throw new Error("仅支持 pdf、png、jpg")
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!bytes.length) throw new Error("发票文件为空")
  const contentHash = await sha256Hex(bytes)
  let text = ""
  if (recognize && mime === "application/pdf") {
    try {
      text = await extractPdfText(bytes)
    } catch {
      text = ""
    }
  }
  const parsed = parseInvoiceText(text)
  const invoice: InvoiceMeta = {
    id: crypto.randomUUID(), fileName: file.name, mime, contentHash,
    invoiceNumber: parsed.invoiceNumber, text,
  }
  const matched = text && !parsed.multiple ? matchText(text, rules, categories) : { categoryId: "" }
  const date = preferredInvoiceDate(parsed, preference)
  const amountYuan = parsed.totalFen === null ? "" : formatFen(parsed.totalFen)
  const prefill: InvoicePrefill = {
    amountYuan,
    date, issueDate: parsed.issueDate, activity: parsed.activity, railFare: parsed.railFare, multiple: parsed.multiple,
    categoryId: matched.categoryId,
    categorySource: matched.categoryId ? "auto" : "manual",
    remark: parsed.multiple ? "" : invoiceRemark(text),
    invoiceId: invoice.id,
  }
  const split = parsed.totalFen === null
    ? []
    : splitInvoiceLines(text, parsed.totalFen).map((line) => ({
      date: line.date || date,
      amountYuan: line.amountFen === null ? "" : formatFen(line.amountFen),
      categoryId: matched.categoryId,
      categorySource: matched.categoryId ? "auto" as const : "manual" as const,
      remark: line.remark,
    }))
  return {
    invoice,
    prefill,
    bytes,
    splitLines: split,
  }
}
