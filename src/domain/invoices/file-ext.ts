/** 读取、备份和导出共用同一套发票原件扩展名规则 */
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
