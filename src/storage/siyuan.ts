import type { Plugin } from "siyuan"
import type { StoragePort } from "./port.ts"
import { assertRelativeStoragePath } from "./paths.ts"

/**
 * 思源私有目录适配器
 * 直接读取内核响应，区分缺少文件和临时读取错误，避免 loadData 回退为空。
 */
export class SiyuanStorage implements StoragePort {
  private readonly plugin: Plugin
  private readonly root: string

  constructor(plugin: Plugin) {
    this.plugin = plugin
    this.root = `/data/storage/petal/${plugin.name}/`
  }

  async read(name: string): Promise<unknown> {
    const response = await this.get(name)
    return response ? response.json() : ""
  }

  async write(name: string, data: unknown): Promise<void> {
    const result = await this.plugin.saveData(name, data)
    const code = typeof result === "object" && result !== null && "code" in result ? result.code : undefined
    if (code === 0) return
    const msg = typeof result === "object" && result !== null && "msg" in result && typeof result.msg === "string"
      ? result.msg
      : ""
    throw new Error(msg || `保存失败: ${name}`)
  }

  async remove(name: string): Promise<void> {
    const result = await this.plugin.removeData(name)
    const code = typeof result === "object" && result !== null && "code" in result ? result.code : undefined
    if (code === 0) return
    const msg = typeof result === "object" && result !== null && "msg" in result && typeof result.msg === "string"
      ? result.msg
      : ""
    throw new Error(msg || `删除失败: ${name}`)
  }

  private async get(name: string) {
    assertRelativeStoragePath(name)
    const path = `${this.root}${name}`
    const response = await fetch("/api/file/getFile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    })
    if (response.status === 200) return response
    if (response.status === 202) {
      const failure = await response.json() as {code: number, msg?: string}
      if (failure.code === 404) return null
      throw new Error(failure.msg || "读取失败 " + name)
    }
    throw new Error("读取失败 " + name + " (HTTP " + response.status + ")")
  }

  async readBytes(name: string): Promise<Uint8Array | null> {
    const response = await this.get(name)
    return response ? new Uint8Array(await response.arrayBuffer()) : null
  }

  async writeBytes(name: string, data: Uint8Array): Promise<void> {
    assertRelativeStoragePath(name)
    await putBytes(this.root + name, data)
  }

  async removeBytes(name: string): Promise<void> {
    assertRelativeStoragePath(name)
    const path = `${this.root}${name}`
    const response = await fetch("/api/file/removeFile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    })
    const json = await response.json() as { code?: number, msg?: string }
    if (json.code === 0) return
    throw new Error(json.msg || `删除失败: ${name}`)
  }

}

export async function putBytes(path: string, data: Uint8Array) {
  const body = new FormData()
  body.append("path", path)
  body.append("isDir", "false")
  body.append("modTime", String(Date.now()))
  body.append("file", new Blob([data.slice()]), path.split("/").pop())
  const response = await fetch("/api/file/putFile", { method: "POST", body })
  const json = await response.json() as { code?: number, msg?: string }
  if (!response.ok || json.code !== 0) throw new Error(json.msg || "文件保存失败")
}
