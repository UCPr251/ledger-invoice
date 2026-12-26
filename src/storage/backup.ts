import type { BackupEntry } from "../domain/invoices/export-pack.ts"
import { fileExt } from "../domain/invoices/invoice-export.ts"
import { assertRelativeStoragePath } from "./paths.ts"
import {
  normalizeBills, normalizeCategories, normalizeIcons, normalizeInvoice, normalizeInvoiceIndex,
  normalizeMonths, normalizeRules, normalizeSettings,
} from "./normalize.ts"

/** 恢复前校验完整性。备份可缺省未使用过的设置，不允许孤立的月份、附件或跨目录路径。 */
export function validateBackup(entries: readonly BackupEntry[]) {
  const documents = new Map<string, Record<string, unknown>>()
  const files = new Set<string>()
  for (const entry of entries) {
    assertRelativeStoragePath(entry.path)
    if (documents.has(entry.path) || files.has(entry.path)) throw new Error("备份包含重复文件")
    if (entry.kind === "bytes") {
      if (!(entry.payload instanceof Uint8Array) || !entry.payload.length) throw new Error("发票原件为空")
      files.add(entry.path)
    } else {
      const obj = typeof entry.payload === "string" ? JSON.parse(entry.payload) : entry.payload
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("无效的账本文件 " + entry.path)
      documents.set(entry.path, obj as Record<string, unknown>)
    }
  }
  function take(path: string, key?: string) {
    const value = documents.get(path)
    documents.delete(path)
    if (value && key && !Array.isArray(value[key])) throw new Error("备份内容异常 " + path)
    return value
  }
  const categories = take("categories.json","categories")
  if (!categories) throw new Error("备份缺少类别文件")
  const months = normalizeMonths(take("bills/index.json","months"),"bills/index.json")
  const invoices = normalizeInvoiceIndex(take("invoices/index.json","invoices"),"invoices/index.json")
  const checks = [
    months, invoices, normalizeCategories(categories,"categories.json"),
    normalizeIcons(take("icons.json","icons"),"icons.json"),
    normalizeRules(take("rules.json","rules"),"rules.json"),
    normalizeSettings(take("settings.json"),"settings.json"),
  ]
  if (checks.some(r => r.issues.length)) throw new Error("备份数据异常，已取消恢复")
  const ids = new Set<string>()
  for (const row of invoices.value) {
    const path = "invoices/" + row.id + ".json"
    const meta = normalizeInvoice(take(path),path).value
    if (!meta || meta.id !== row.id || meta.fileName !== row.fileName || meta.mime !== row.mime ||
        !/^[a-zA-Z0-9_-]+$/.test(row.id) || !files.delete("files/" + row.id + "." + fileExt(row.fileName,row.mime))) {
      throw new Error("发票文件不完整 " + row.fileName)
    }
    ids.add(row.id)
  }
  for (const month of months.value) {
    const path = "bills/" + month + ".json"
    const data = take(path,"bills")
    const rows = normalizeBills(data,path)
    if (!data || rows.issues.length || rows.value.some(b => !b.id || !b.date.startsWith(month+"-") || b.invoiceIds.some(id => !ids.has(id)))) {
      throw new Error("账单或发票引用不完整 " + month)
    }
  }
  if (files.size || documents.size) throw new Error("备份含未知文件或索引不完整")
}
