import * as pdfjs from "pdfjs-dist"
import { pageText } from "./pdf-layout.ts"

declare const __LEDGER_PDF_WORKER__: string

export function openPdf(bytes: Uint8Array) {
  pdfjs.GlobalWorkerOptions.workerSrc = __LEDGER_PDF_WORKER__
  // 铁路客票等 PDF 依赖外部 CMap。预览与提取共用思源自带的离线资源。
  const base = import.meta.env.DEV ? "/node_modules/pdfjs-dist/" : "/stage/protyle/js/pdf/"
  const root = new URL(base, document.baseURI)
  return pdfjs.getDocument({
    data: bytes.slice(), useSystemFonts: true, cMapPacked: true,
    cMapUrl: new URL("cmaps/", root).href,
    standardFontDataUrl: new URL("standard_fonts/", root).href,
  })
}

/** 用 pdfjs 从 PDF 二进制抽出拼接全文，非 PDF 调用方不要走这里 */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const task = openPdf(bytes)
  try {
    const doc = await task.promise
    const parts: string[] = []
    for (let page = 1; page <= doc.numPages; page += 1) {
      const sheet = await doc.getPage(page)
      const content = await sheet.getTextContent()
      parts.push(pageText(content.items))
    }
    return parts.join("\f")
  } finally {
    await task.destroy()
  }
}
