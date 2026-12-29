import type { StoragePort } from "../../src/storage/port.ts"

/** 测试用端口，reads / writes / removes 按调用顺序记下路径 */
export class MemoryStorage implements StoragePort {
  readonly reads: string[] = []
  readonly writes: string[] = []
  readonly removes: string[] = []
  readonly byteReads: string[] = []
  readonly byteWrites: string[] = []
  readonly byteRemoves: string[] = []
  private readonly files = new Map<string, unknown>()
  private readonly bytes = new Map<string, Uint8Array>()

  async read(name: string): Promise<unknown> {
    this.reads.push(name)
    if (!this.files.has(name)) return ""
    const value = this.files.get(name)
    if (typeof value === "string") return value
    return JSON.parse(JSON.stringify(value))
  }

  async write(name: string, data: unknown): Promise<void> {
    this.writes.push(name)
    if (typeof data === "string") {
      this.files.set(name, data)
      return
    }
    this.files.set(name, JSON.parse(JSON.stringify(data)))
  }

  async remove(name: string): Promise<void> {
    this.removes.push(name)
    this.files.delete(name)
    for (const map of [this.files, this.bytes]) {
      for (const key of map.keys()) if (key.startsWith(name + "/")) map.delete(key)
    }
  }

  async readBytes(name: string): Promise<Uint8Array | null> {
    this.byteReads.push(name)
    const value = this.bytes.get(name)
    if (!value) return null
    return value.slice()
  }

  async writeBytes(name: string, data: Uint8Array): Promise<void> {
    this.byteWrites.push(name)
    this.bytes.set(name, data.slice())
  }

  async removeBytes(name: string): Promise<void> {
    this.byteRemoves.push(name)
    this.bytes.delete(name)
  }

}
