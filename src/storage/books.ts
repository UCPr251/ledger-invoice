import type { StoragePort } from "./port.ts"
import { assertRelativeStoragePath } from "./paths.ts"
import { LedgerRepository } from "./repository.ts"

export interface Book {
  id: string
  name: string
}

const INDEX = "books.json"
export const DEFAULT_BOOK = "default"
const validId = (id: string) => id === DEFAULT_BOOK ||
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)

/** 持有不可变的账本路径，正在进行的读写和回退不会因界面切换而改变目标。 */
function bookStorage(root: StoragePort, id: string, creating = false): StoragePort {
  if (!validId(id)) throw new Error("账本标识无效")
  // 默认账本沿用旧位置，无需搬动任何账单和附件。
  const prefix = id === DEFAULT_BOOK ? "" : "books/" + id + "/"
  function path(name: string) {
    assertRelativeStoragePath(name)
    if (!/^(?:settings\.json|categories\.json|icons\.json|rules\.json|(?:bills|invoices|files)\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)$/.test(name)) {
      throw new Error("无效的账本文件路径")
    }
    return prefix + name
  }
  return {
    async read(name) {
      const value = await root.read(path(name))
      if (prefix && !creating && name === "categories.json" && (value == null || value === "")) {
        throw new Error("账本尚未同步完整，请同步后重试")
      }
      return value
    },
    write: (name, data) => root.write(path(name), data),
    remove: name => root.remove(path(name)),
    readBytes: name => root.readBytes(path(name)),
    writeBytes: (name, data) => root.writeBytes(path(name), data),
    removeBytes: name => root.removeBytes(path(name)),
  }
}

function bookName(input: string, books: Book[], except?: string) {
  const name = input.normalize("NFC").trim()
  if (!name || name.length > 32 || /[\u0000-\u001f]/.test(name)) throw new Error("请填写 1 至 32 个字符的账本名称")
  if (books.some(book => book.id !== except && book.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("已有同名账本，请换一个名称")
  }
  return name
}

/** 同步目录只保存名称和 ID，选中项由每台设备单独记忆。 */
export class BookLibrary {
  private readonly root: StoragePort
  private queue = Promise.resolve()

  constructor(root: StoragePort) {
    this.root = root
  }

  repository(id: string) {
    return new LedgerRepository(bookStorage(this.root, id))
  }

  async list(): Promise<Book[]> {
    const raw = await this.root.read(INDEX)
    if (raw == null || raw === "") return [{ id: DEFAULT_BOOK, name: "默认账本" }]
    const doc = typeof raw === "string" ? JSON.parse(raw) : raw
    if (doc?.version !== 1 || !Array.isArray(doc.books)) throw new Error("账本目录格式错误")
    const books: Book[] = []
    for (const entry of doc.books) {
      if (typeof entry?.id !== "string" || !validId(entry.id) || books.some(b => b.id === entry.id)
        || typeof entry.name !== "string") throw new Error("账本目录中有无效或重复的账本")
      books.push({id: entry.id, name: bookName(entry.name, books)})
    }
    if (!books.some(b => b.id === DEFAULT_BOOK)) throw new Error("账本目录缺少默认账本")
    return books
  }

  create(name: string) {
    return this.update(async books => {
      const book = { id: crypto.randomUUID(), name: bookName(name, books) }
      const repo = new LedgerRepository(bookStorage(this.root, book.id, true))
      const initial = await repo.loadCategories()
      if (initial.issues.length || !initial.value.length) throw new Error("新账本初始化失败")
      books.push(book)
      return book
    })
  }

  rename(id: string, name: string) {
    return this.update(async books => {
      const book = books.find(b => b.id === id)
      if (!book) throw new Error("未找到该账本，请刷新后重试")
      book.name = bookName(name, books, id)
      return book
    })
  }

  private update(change: (books: Book[]) => Promise<Book>) {
    const result = this.queue.then(async () => {
      const books = await this.list()
      const changed = await change(books)
      await this.root.write(INDEX, {version: 1, books})
      return {books, changed}
    })
    this.queue = result.then(() => {}, () => {})
    return result
  }
}
