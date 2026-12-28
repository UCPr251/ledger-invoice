import { strFromU8, unzipSync, zipSync } from "fflate"
import { PDFDocument } from "pdf-lib"
import type { InvoiceMeta } from "../model.ts"
import { fileExt } from "./invoice-export.ts"

export interface PackedInvoice {
  meta: Pick<InvoiceMeta, "id" | "fileName" | "mime">
  bytes: Uint8Array
}

export interface MergeResult {
  pdf: Uint8Array | null
  skipped: string[]
}

/** 复制 PDF 页，图片各成一页；失败项记入 skipped */
export async function mergeInvoicesToPdf(items: readonly PackedInvoice[]): Promise<MergeResult> {
  const merged = await PDFDocument.create()
  const skipped: string[] = []
  for (const item of items) {
    try {
      if (item.meta.mime === "application/pdf") {
        const src = await PDFDocument.load(item.bytes, { ignoreEncryption: true })
        if (!src.getPageCount()) throw new Error("发票没有可合并的页面")
        const pages = await merged.copyPages(src, src.getPageIndices())
        for (const page of pages) merged.addPage(page)
        continue
      }
      if (item.meta.mime === "image/png") {
        const image = await merged.embedPng(item.bytes)
        const page = merged.addPage([image.width, image.height])
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
        continue
      }
      if (item.meta.mime === "image/jpeg") {
        const image = await merged.embedJpg(item.bytes)
        const page = merged.addPage([image.width, image.height])
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
        continue
      }
      skipped.push(item.meta.fileName)
    } catch {
      skipped.push(item.meta.fileName)
    }
  }
  if (merged.getPageCount() === 0) return { pdf: null, skipped }
  const pdf = await merged.save()
  return { pdf, skipped }
}

/** 原始文件打进 ZIP */
export function zipRawFiles(items: readonly PackedInvoice[]): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const [i,item] of items.entries()) {
    const name = item.meta.fileName.replace(/[\\/:*?"<>|]/g, "_") || `${item.meta.id}.${fileExt("",item.meta.mime)}`
    files[`${String(i + 1).padStart(3,"0")}-${name}`] = item.bytes
  }
  return zipSync(files)
}

/** 按指定顺序收集原件。缺票或合并失败时不交付残缺的文件。 */
export async function packageInvoices(
  kind:"pdf"|"zip",
  ids:readonly string[],
  index:ReadonlyMap<string,PackedInvoice["meta"]>,
  read:(meta:PackedInvoice["meta"])=>Promise<Uint8Array|null>,
) {
  if (!ids.length) throw new Error("没有可导出的发票")
  const items:PackedInvoice[]=[]
  for (const id of new Set(ids)) {
    const meta=index.get(id)
    if (!meta) throw new Error("发票索引不完整，请同步后重试")
    const bytes=await read(meta)
    if (!bytes?.length) throw new Error("缺少发票原件，请检查同步 · "+meta.fileName)
    items.push({meta,bytes})
  }
  const count=items.length
  if (kind==="zip") return {bytes:zipRawFiles(items),mime:"application/zip",count}
  const {pdf,skipped}=await mergeInvoicesToPdf(items)
  if (!pdf || skipped.length) throw new Error("无法合并，请改用 ZIP · "+skipped.join("、"))
  return {bytes:pdf,mime:"application/pdf",count}
}

export const isAsset = (path:string) => path.startsWith("files/") || path.startsWith("attachments/")

export interface BackupEntry {
  path: string
  kind: "json" | "bytes"
  payload: Uint8Array | unknown
}

/** 整库条目压成单个 ZIP，根路径保留相对路径 */
export function zipLibrary(entries: readonly BackupEntry[]): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  const manifest: string[] = []
  for (const entry of entries) {
    manifest.push(entry.path)
    if (entry.kind === "bytes") {
      files[entry.path] = entry.payload as Uint8Array
      continue
    }
    const text = typeof entry.payload === "string"
      ? entry.payload
      : JSON.stringify(entry.payload)
    files[entry.path] = new TextEncoder().encode(text)
  }
  files["manifest.json"] = new TextEncoder().encode(JSON.stringify({ version: 3, paths: manifest }))
  return zipSync(files)
}

export function unzipLibrary(zipBytes: Uint8Array): BackupEntry[] {
  const decoded = unzipSync(zipBytes)
  const manifestText = decoded["manifest.json"]
  if (!manifestText) throw new Error("备份缺少 manifest.json")
  const manifest = JSON.parse(strFromU8(manifestText)) as { version?: number, paths?: string[] }
  if (manifest.version !== 3 || !Array.isArray(manifest.paths) || !manifest.paths.length) throw new Error("无效的账票本备份清单")
  const paths = manifest.paths
  const entries: BackupEntry[] = []
  for (const path of paths) {
    const payload = decoded[path]
    if (typeof path !== "string" || !(payload instanceof Uint8Array) || !payload.length) throw new Error("备份条目缺失或为空")
    entries.push({
      path,
      kind: isAsset(path) ? "bytes" : "json",
      payload: isAsset(path)
        ? payload
        : JSON.parse(strFromU8(payload)),
    })
  }
  return entries
}
