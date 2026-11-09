import type { Plugin } from "siyuan"
import type { StoragePort } from "./port.ts"
import { assertRelativeStoragePath } from "./paths.ts"

/**
 * 思源私有目录适配器
 * 读取前清掉 Plugin.data 里的同名缓存，否则文件缺失时可能返回旧内容而不是空字符串
 * saveData / removeData 兑现后仍要看 code，0 才是成功
 * 二进制经 /api/file 读写，路径落在 petal 插件目录下
 */
export class SiyuanStorage implements StoragePort {
  private readonly plugin: Plugin
  private readonly root: string

  constructor(plugin: Plugin) {
    this.plugin = plugin
    this.root = `/data/storage/petal/${plugin.name}/`
  }

  read(name: string): Promise<unknown> {
    const cache = this.plugin.data
    if (cache && typeof cache === "object") delete cache[name]
    return this.plugin.loadData(name)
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

  async readBytes(name: string): Promise<Uint8Array | null> {
    assertRelativeStoragePath(name)
    const path = `${this.root}${name}`
    const response = await fetch("/api/file/getFile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    })
    if (!response.ok) return null
    const type = response.headers.get("content-type") ?? ""
    if (type.includes("application/json")) return null
    const buf = await response.arrayBuffer()
    return new Uint8Array(buf)
  }

  async writeBytes(name: string, data: Uint8Array): Promise<void> {
    assertRelativeStoragePath(name)
    const path = `${this.root}${name}`
    const body = new FormData()
    body.append("path", path)
    body.append("isDir", "false")
    body.append("modTime", String(Date.now()))
    const copy = new Uint8Array(data.length)
    copy.set(data)
    body.append("file", new Blob([copy]))
    const response = await fetch("/api/file/putFile", { method: "POST", body })
    if (response.ok) return
    let msg = ""
    try {
      const json = await response.json() as { msg?: string }
      msg = json.msg ?? ""
    } catch {
      // 非 JSON 应答
    }
    throw new Error(msg || `保存失败: ${name}`)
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
