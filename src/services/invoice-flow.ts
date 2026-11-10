import { sha256Hex } from "@/domain/invoices/hash.ts"
import { parseInvoiceText, splitInvoiceLines } from "@/domain/invoices/invoice-parse.ts"
import { matchText } from "@/domain/categories/match.ts"
import { addFen, formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import type { Bill, Category, InvoiceMeta, Rule } from "@/domain/model.ts"
import { extractPdfText } from "@/domain/invoices/pdf-text.ts"
import type { LedgerRepository } from "@/storage/repository.ts"

const ACCEPT = new Set(["application/pdf", "image/png", "image/jpeg"])

export interface InvoicePrefill {
  amountYuan: string
  date: string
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
  duplicateInLibrary: boolean
  duplicateBills: Bill[]
  splitLines: SplitDraftLine[]
  splitSumWarning: string
}

const pendingBytes = new Map<string, Uint8Array>()

/** 用户还没保存账单时丢弃暂存的原文件 */
export function dropPendingInvoice(id: string) {
  pendingBytes.delete(id)
}

/** 保存账单前才把原文件和元数据写入私有目录 */
export async function storePendingInvoice(repo: LedgerRepository, invoice: InvoiceMeta): Promise<void> {
  const bytes = pendingBytes.get(invoice.id)
  if (!bytes) return
  await repo.saveInvoiceBytes(invoice.id, invoice.fileName, invoice.mime, bytes)
  await repo.saveInvoice(invoice)
  pendingBytes.delete(invoice.id)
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
): Promise<ImportInvoiceResult> {
  const mime = file.type || mimeFromName(file.name)
  if (!ACCEPT.has(mime)) throw new Error("仅支持 pdf、png、jpg")
  const bytes = new Uint8Array(await file.arrayBuffer())
  const contentHash = await sha256Hex(bytes)
  let text = ""
  if (mime === "application/pdf") {
    try {
      text = await extractPdfText(bytes)
    } catch {
      text = ""
    }
  }
  const parsed = text ? parseInvoiceText(text) : { invoiceNumber: "", issueDate: "", totalFen: null }
  const duplicate = await repo.findInvoiceDuplicate(contentHash, parsed.invoiceNumber)
  const existingId = duplicate?.id
  const invoice: InvoiceMeta = {
    id: existingId ?? crypto.randomUUID(),
    fileName: file.name,
    mime,
    contentHash,
    invoiceNumber: parsed.invoiceNumber,
    text,
  }
  if (!existingId) pendingBytes.set(invoice.id, bytes)
  const matched = text ? matchText(text, rules, categories) : { categoryId: "", level: "none" as const, ruleId: "" }
  const amountYuan = parsed.totalFen === null ? "" : formatFen(parsed.totalFen)
  const prefill: InvoicePrefill = {
    amountYuan,
    date: parsed.issueDate,
    categoryId: matched.categoryId,
    categorySource: matched.categoryId ? "auto" : "manual",
    remark: "",
    invoiceId: invoice.id,
  }
  let duplicateBills: Bill[] = []
  if (existingId) duplicateBills = await repo.billsReferencingInvoice(invoice.id)
  const split = parsed.totalFen === null
    ? []
    : splitInvoiceLines(text, parsed.totalFen).map((line) => ({
      date: line.date || parsed.issueDate,
      amountYuan: line.amountFen === null ? "" : formatFen(line.amountFen),
      categoryId: matched.categoryId,
      categorySource: matched.categoryId ? "auto" as const : "manual" as const,
      remark: line.remark,
    }))
  let splitSumWarning = ""
  if (split.length > 1) {
    const hasEmptyAmount = split.some((line) => !line.amountYuan.trim())
    if (hasEmptyAmount) {
      splitSumWarning = "部分明细金额未识别"
    } else if (parsed.totalFen !== null) {
      try {
        let total = 0
        for (const line of split) total = addFen(total, parseYuanToFen(line.amountYuan))
        if (total !== parsed.totalFen) {
          splitSumWarning = `明细之和 ${formatFen(total)} 元与价税合计 ${formatFen(parsed.totalFen)} 元不一致`
        }
      } catch {
        splitSumWarning = "部分明细金额无法解析"
      }
    }
  }
  return {
    invoice,
    prefill,
    duplicateInLibrary: !!existingId,
    duplicateBills,
    splitLines: split,
    splitSumWarning,
  }
}
