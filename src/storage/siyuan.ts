import type { Plugin } from "siyuan"
import type { StoragePort } from "./port.ts"

/**
 * 思源私有目录适配器
 * 读取前清掉 Plugin.data 里的同名缓存，否则文件缺失时可能返回旧内容而不是空字符串
 * saveData / removeData 兑现后仍要看 code，0 才是成功
 */
export class SiyuanStorage implements StoragePort {
  private readonly plugin: Plugin

  constructor(plugin: Plugin) {
    this.plugin = plugin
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

}
