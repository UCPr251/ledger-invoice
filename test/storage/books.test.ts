import {draftProgress} from "../../src/domain/bills/workflow.ts"
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { BookLibrary } from "../../src/storage/books.ts"
import { MemoryStorage } from "../../src/storage/memory.ts"
import { LedgerRepository } from "../../src/storage/repository.ts"
import { unzipLibrary, zipLibrary } from "../../src/domain/invoices/export-pack.ts"

async function fill(repo: LedgerRepository, n: number) {
  await repo.saveSettings({budgetFen:n,invoiceDate:n === 1 ? "actual" : "issue"})
  await repo.saveCategories([{id:"category",name:"类别"+n,icon:"",parentId:null,matchPattern:"",sort:0}])
  await repo.saveIcons([{name:"moon",svg:"svg"+n}])
  await repo.saveRules([{id:"rule",categoryId:"category",enabled:true,sort:0,pattern:"规则"+n}])
  await repo.saveInvoice({id:"same",fileName:"test.pdf",invoiceNumber:"123456",mime:"application/pdf",contentHash:"hash"+n,text:"票"+n})
  await repo.saveInvoiceBytes("same","test.pdf","application/pdf",new Uint8Array([n]))
  await repo.saveBill({id:"bill",date:"2026-09-03",type:"expense",categorySource:"manual",categoryId:"category",
    amountFen:100*n,remark:"账单"+n,invoiceId: "same"})
  await repo.setProgress(["same"],n===1 ? {...draftProgress(),state:"submitted",submittedOn:"2026-09-03"} : draftProgress())
}

describe("independent books", () => {
  it("isolates all files even with identical bill and invoice IDs",async () => {
    const storage = new MemoryStorage()
    const library = new BookLibrary(storage)
    const main = library.repository((await library.list())[0].id)
    await fill(main,1)
    assert.ok(storage.writes.every(k => k === "books.json" || k.startsWith("books/")))
    const before = await main.readLibraryEntries()
    const {changed} = await library.create("  生活  ")
    const life = library.repository(changed.id)
    assert.equal(changed.name,"生活")
    assert.equal((await life.loadBills()).value.length,0)
    assert.equal((await life.loadSettings()).value.budgetFen,null)
    assert.equal(await life.findInvoiceDuplicate("hash1","123456"),null)
    assert.equal(await life.readInvoiceBytes("same","test.pdf","application/pdf"),null)
    assert.ok((await life.loadCategories()).value.length>10)
    await fill(life,2)
    assert.deepEqual(await main.readLibraryEntries(),before)
    assert.equal((await life.loadInvoiceIndex()).value[0].progress?.state,"draft")
    assert.equal((await life.loadSettings()).value.invoiceDate,"issue")
    assert.ok(storage.byteWrites.includes("books/"+changed.id+"/files/same.pdf"))
    const renamed = await library.rename(changed.id,"个人生活")
    assert.equal(renamed.changed.id,changed.id)
    assert.equal((await library.repository(changed.id).loadBills()).value[0].amountFen,200)
    const archive = unzipLibrary(zipLibrary(await life.readLibraryEntries()))
    await life.deleteBill("bill","2026-09-03")
    assert.equal(await life.readInvoiceBytes("same","test.pdf","application/pdf"),null)
    assert.deepEqual(await main.readLibraryEntries(),before)
    await life.restoreLibrary(archive)
    assert.deepEqual(await life.readInvoiceBytes("same","test.pdf","application/pdf"),new Uint8Array([2]))
    const lifeBefore = await life.readLibraryEntries()
    await main.restoreLibrary(archive)
    assert.deepEqual(await life.readLibraryEntries(),lifeBefore)
    assert.equal((await library.list())[1].name,"个人生活")
    assert.equal((await main.loadBills()).value[0].amountFen,200)
    await assert.rejects(main.restoreLibrary([...before,{kind:"json",path:"books.json",payload:{}}]))
  })

  it("serializes edits to the catalog and prevents invalid paths and duplicate names", async () => {
    const storage = new MemoryStorage(), library = new BookLibrary(storage)
    assert.throws(() => library.repository("../books"))
    assert.throws(() => library.repository("other"))
    await assert.rejects(library.create(" "))
    const [{id}] = await library.list()
    await Promise.all([library.rename(id,"工作"),library.create("个人/日常"),library.create("旅行")])
    assert.deepEqual((await library.list()).map(b => b.name),["工作","个人/日常","旅行"])
    await assert.rejects(library.rename(id,"旅行"),/同名/)
    await assert.rejects(library.create(" 工作 "),/同名/)
    assert.ok(storage.writes.every(name=>!name.includes("个人")))
    await storage.write("books.json",{version:6,books:[{id:"../",name:"错误"}]})
    await assert.rejects(library.create("新账本"),/无效/)
  })

  it("deletes the first book including attachments, rejects stale writes and protects the last book", async () => {
    const storage = new MemoryStorage(), library = new BookLibrary(storage)
    const [a,b] = await Promise.all([library.list(),library.list()])
    assert.deepEqual(a,b)
    const old = library.repository(a[0].id)
    await fill(old,1)
    const {changed} = await library.create("生活")
    await fill(library.repository(changed.id),2)
    const jobs = await Promise.allSettled([library.deleteBook(a[0]),library.deleteBook(changed)])
    assert.deepEqual(jobs.map(j => j.status),["fulfilled","rejected"])
    assert.deepEqual(await library.list(),[changed])
    assert.equal(await old.readInvoiceBytes("same","test.pdf","application/pdf"),null)
    assert.equal((await old.loadBills()).value.length,0)
    await assert.rejects(old.saveCategories([]),/已删除/)
    await assert.rejects(library.deleteBook(changed),/至少/)
    assert.equal((await library.repository(changed.id).loadBills()).value[0].amountFen,200)
    assert.throws(() => library.repository("default"))
  })

  it("restores the catalog if a directory cannot be removed and checks the confirmed name", async () => {
    const storage = new MemoryStorage(), library = new BookLibrary(storage)
    await library.list()
    const {changed} = await library.create("生活")
    const renamed = await library.rename(changed.id,"个人")
    await assert.rejects(library.deleteBook(changed),/已更改/)
    storage.remove = async () => { throw new Error("locked") }
    await assert.rejects(library.deleteBook(renamed.changed),/locked/)
    assert.deepEqual(await library.list(),renamed.books)
  })

  it("does not recreate partially synced data or publish an incomplete book",async () => {
    const storage = new MemoryStorage(), library = new BookLibrary(storage)
    await library.list()
    const {changed} = await library.create("差旅")
    await storage.remove("books/"+changed.id+"/categories.json")
    storage.writes.length = 0
    assert.match((await library.repository(changed.id).loadCategories()).issues[0].reason,/同步/)
    assert.equal(storage.writes.length,0)
    storage.write = async () => { throw new Error("full") }
    await assert.rejects(library.create("生活"),/full/)
    assert.equal((await library.list()).length,2)
  })
})
