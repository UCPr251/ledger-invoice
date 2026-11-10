/** 计算二进制内容的 SHA-256 十六进制摘要 */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.length)
  copy.set(bytes)
  const digest = await crypto.subtle.digest("SHA-256", copy)
  const view = new Uint8Array(digest)
  let hex = ""
  for (let index = 0; index < view.length; index += 1) {
    hex += view[index].toString(16).padStart(2, "0")
  }
  return hex
}
