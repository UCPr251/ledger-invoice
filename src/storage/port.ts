/** 插件私有存储：read 在文件不存在时返回空字符串，存在时返回对象或 JSON 字符串 */
export interface StoragePort {
  read(name: string): Promise<unknown>
  write(name: string, data: unknown): Promise<void>
  /** 删除指定文件或整个子目录 */
  remove(name: string): Promise<void>
  /** 二进制读，缺失时返回 null */
  readBytes(name: string): Promise<Uint8Array | null>
  writeBytes(name: string, data: Uint8Array): Promise<void>
  removeBytes(name: string): Promise<void>
}
