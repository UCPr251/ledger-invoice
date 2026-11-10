import * as pdfjs from "pdfjs-dist"
import pluginInfo from "../../../plugin.json" with { type: "json" }

let workerReady = false

function ensureWorker() {
  if (workerReady) return
  pdfjs.GlobalWorkerOptions.workerSrc = `/plugins/${pluginInfo.name}/pdf.worker.min.mjs`
  workerReady = true
}

/** 用 pdfjs 从 PDF 二进制抽出拼接全文，非 PDF 调用方不要走这里 */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  ensureWorker()
  const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true })
  const doc = await task.promise
  const parts: string[] = []
  for (let page = 1; page <= doc.numPages; page += 1) {
    const sheet = await doc.getPage(page)
    const content = await sheet.getTextContent()
    parts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "))
  }
  return parts.join("\n")
}
