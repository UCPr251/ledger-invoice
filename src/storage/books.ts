import {defaults} from "../domain/model.ts"
import { sampleCategories, sampleTravelRule } from "./sample.ts"
import type { StoragePort } from "./port.ts"
import { assertRelativeStoragePath } from "./paths.ts"
import { LedgerRepository } from "./repository.ts"

export interface Book {
  id: string
  name: string
}

const INDEX = "books.json"
const validId = (id: string) => /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)

/** 持有不可变的账本路径，正在进行的读写和回退不会因界面切换而改变目标。 */
function bookStorage(root: StoragePort, id: string, mutate: (action: () => Promise<void>) => Promise<void>): StoragePort {
  if (!validId(id)) throw new Error("账本标识无效")
  const prefix = "books/" + id + "/"
  function path(name: string) {
    assertRelativeStoragePath(name)
    if (!/^(?:settings\.json|trips\.json|categories\.json|icons\.json|rules\.json|(?:bills|invoices|files|attachments)\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)$/.test(name)) {
      throw new Error("无效的账本文件路径")
    }
    return prefix + name
  }
  return {
    async read(name) {
      const value = await root.read(path(name))
      if (name === "categories.json" && (value == null || value === "")) {
        throw new Error("账本尚未同步完整，请同步后重试")
      }
      return value
    },
    write: (name, data) => mutate(() => root.write(path(name), data)),
    remove: name => mutate(() => root.remove(path(name))),
    readBytes: name => root.readBytes(path(name)),
    writeBytes: (name, data) => mutate(() => root.writeBytes(path(name), data)),
    removeBytes: name => mutate(() => root.removeBytes(path(name))),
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
    return new LedgerRepository(bookStorage(this.root, id, action => this.lock(async () => {
      if (!(await this.readCatalog()).some(b => b.id === id)) throw new Error("账本已删除，请刷新后重试")
      await action()
    })))
  }

  list() {
    return this.lock(async () => {
      const books = await this.readCatalog()
      if (!books.length) await this.add(books, "默认账本")
      return books
    })
  }

  private async readCatalog(): Promise<Book[]> {
    const raw = await this.root.read(INDEX)
    if (raw == null || raw === "") return []
    const doc = typeof raw === "string" ? JSON.parse(raw) : raw
    if (doc?.version !== 5 || !Array.isArray(doc.books) || !doc.books.length) throw new Error("账本目录格式错误")
    const books: Book[] = []
    for (const entry of doc.books) {
      if (typeof entry?.id !== "string" || !validId(entry.id) || books.some(b => b.id === entry.id)
        || typeof entry.name !== "string") throw new Error("账本目录中有无效或重复的账本")
      books.push({id: entry.id, name: bookName(entry.name, books)})
    }
    return books
  }

  create(name: string) {
    return this.lock(async () => this.add(await this.readCatalog(), name))
  }

  private async add(books: Book[], name: string) {
    const changed = { id: crypto.randomUUID(), name: bookName(name, books) }
    const repo = new LedgerRepository(bookStorage(this.root, changed.id, action => action()))
    try {
      await repo.saveSettings({features:{...defaults}})
      await repo.saveCategories(sampleCategories())
      await repo.saveRules([sampleTravelRule()])
      books.push(changed)
      await this.publish(books)
      return {books, changed}
    } catch (e) {
      await this.root.remove("books/" + changed.id).catch(() => {})
      throw e
    }
  }

  rename(id: string, name: string) {
    return this.lock(async () => {
      const books = await this.readCatalog()
      const changed = books.find(b => b.id === id)
      if (!changed) throw new Error("未找到该账本，请刷新后重试")
      changed.name = bookName(name, books, id)
      await this.publish(books)
      return {books, changed}
    })
  }

  deleteBook(target: Book) {
    return this.lock(async () => {
      const books = await this.readCatalog()
      const book = books.find(b => b.id === target.id && b.name === target.name)
      if (!book) throw new Error("账本已更改，请刷新后重试")
      if (books.length <= 1) throw new Error("至少保留一个账本")
      const kept = books.filter(b => b.id !== book.id)
      await this.publish(kept)
      try {
        await this.root.remove("books/" + book.id)
      } catch (e) {
        await this.publish(books)
        throw e
      }
      return kept
    })
  }

  private publish(books: Book[]) {
    return this.root.write(INDEX, {version: 5, books})
  }

  private lock<T>(action: () => Promise<T>) {
    const result = this.queue.then(action)
    this.queue = result.then(() => {}, () => {})
    return result
  }
}
