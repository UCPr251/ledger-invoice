import type { Bill } from "../model.ts"

/** 按账单日期闭区间收集发票 id，同一文件只出现一次 */
export function invoiceIdsForBills(
  bills: readonly Bill[],
  range?: { from?: string, to?: string },
): string[] {
  const from = range?.from ?? ""
  const to = range?.to ?? ""
  const ordered: string[] = []
  const seen = new Set<string>()
  for (const bill of bills) {
    if (from && bill.date < from) continue
    if (to && bill.date > to) continue
    for (const id of bill.invoiceIds) {
      if (!id || seen.has(id)) continue
      seen.add(id)
      ordered.push(id)
    }
  }
  return ordered
}

export function fileExt(fileName: string, mime: string): string {
  const dot = fileName.lastIndexOf(".")
  if (dot > 0) {
    const ext = fileName.slice(dot + 1).toLowerCase()
    if (/^[a-z0-9]{1,8}$/.test(ext)) return ext
  }
  if (mime === "application/pdf") return "pdf"
  if (mime === "image/png") return "png"
  if (mime === "image/jpeg") return "jpg"
  return "bin"
}
