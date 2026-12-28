import {draftProgress} from "../../src/domain/bills/workflow.ts"
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { unzipSync } from "fflate"
import type { Bill, InvoiceMeta } from "../../src/domain/model.ts"
import { invoiceGroups, sumGroups } from "../../src/domain/invoices/register.ts"
import { unzipLibrary, zipLibrary, zipRawFiles } from "../../src/domain/invoices/export-pack.ts"
import { LedgerRepository } from "../../src/storage/repository.ts"
import { MemoryStorage } from "../../src/storage/memory.ts"
import { SiyuanStorage, putBytes } from "../../src/storage/siyuan.ts"

const settled={...draftProgress(),state:"paid" as const,submittedOn:"2026-12-05",paidOn:"2026-12-06"}
function invoice(id:string): InvoiceMeta {
  return {id, invoiceNumber: "number-"+id, contentHash: "hash-"+id, mime:"application/pdf", fileName:"电子发票.pdf", text:"票面文字"}
}

function bill(id:string,date:string,amountFen:number,invoiceIds:string[]): Bill {
  return {id, date, amountFen, type:"expense", categoryId:"travel", categorySource:"manual", remark:"机场", invoiceId:invoiceIds[0] || ""}
}

async function prepare() {
  const port = new MemoryStorage()
  const repo = new LedgerRepository(port)
  await repo.saveCategories([])
  await repo.saveRules([])
  for (const id of ["a","b","c"]) {
    const meta = invoice(id)
    await repo.saveInvoice(meta)
    await repo.saveInvoiceBytes(id,meta.fileName,meta.mime,new Uint8Array([1,2,3]))
  }
  await repo.saveSplit([
    bill("1","2026-11-30",1010,["a"]),
    bill("2","2026-12-01",1000,["a"]),
    bill("3","2026-12-01",2000,["a"]),
  ])
  await repo.saveBill(bill("4","2026-12-01",500,["b"]))
  await repo.saveBill(bill("5","2026-12-02",1250,["c"]))
  await repo.saveBill(bill("6","2026-12-01",50000,[]))
  return {repo,port}
}

describe("invoice reimbursement", () => {
  it("rejects edits and deletions of a bill changed by another window", async () => {
    const {repo,port} = await prepare()
    const second = new LedgerRepository(port)
    const [draft] = (await repo.loadBills()).value
    await second.saveBill({...draft, remark:"另一端的新备注"})
    await assert.rejects(repo.assertBillCurrent(draft), /其他设备/)
    await assert.rejects(repo.saveBill({...draft, amountFen:1},draft), /其他设备/)
    await assert.rejects(repo.saveBill({...draft, date:"2027-02-01"},draft), /其他设备/)
    await assert.rejects(repo.deleteBill(draft.id,draft.date,draft), /其他设备/)
    const [latest] = (await repo.loadBills()).value
    assert.equal(latest.remark,"另一端的新备注")
    await second.deleteBill(latest.id,latest.date)
    await assert.rejects(repo.saveBill(draft,draft), /已移除/)
  })
  it("allows a draft to save after a different invoice status changed", async () => {
    const {repo,port} = await prepare()
    const second = new LedgerRepository(port)
    const [draft] = (await repo.loadBills()).value
    await second.setProgress(["a","c"],settled)
    await repo.saveBill({...draft, remark:"补充行程"}, draft)
    await repo.setProgress(["b"],settled)
    assert.equal((await repo.loadBills()).value[0].remark,"补充行程")
    assert.equal((await second.loadInvoiceIndex()).value.filter(r => r.progress?.state==="paid").length,3)
  })
  it("updates selected IDs once, preserving metadata and status across re-import", async () => {
    const {repo,port} = await prepare()
    port.writes.length = 0
    assert.equal(await repo.setProgress(["a","a","c"],settled), 2)
    assert.equal(await repo.setProgress(["a"],settled),0)
    assert.equal(await repo.setProgress([],draftProgress()),0)
    assert.deepEqual(port.writes,["invoices/index.json"])
    await repo.saveInvoice(invoice("a"))
    assert.equal((await repo.findInvoiceDuplicate("hash-a",""))?.progress?.state,"paid")
    assert.equal((await repo.findInvoiceDuplicate("","number-b"))?.progress?.state,"draft")
    assert.equal(await repo.setProgress(["c","a"],draftProgress()),2)
    assert.ok((await repo.loadInvoiceIndex()).value.every(row => row.progress?.state==="draft"))
  })
  it("rejects a stale batch and never replaces a damaged index",async () => {
    const {repo,port} = await prepare()
    port.writes.length = 0
    await assert.rejects(repo.setProgress(["b","gone"],settled),/移除/)
    assert.deepEqual(port.writes,[])
    await port.write("invoices/index.json",{invoices:[{id:"b",progress:"no"}]})
    await assert.rejects(repo.setProgress(["b"],settled),/索引/)
    assert.equal(port.writes.length,1)
  })
  it("filters by inclusive bill dates and counts shared invoices only once", async () => {
    const {repo} = await prepare()
    await repo.setProgress(["a"],settled)
    const bills = (await repo.loadBills()).value
    const index = (await repo.loadInvoiceIndex()).value
    const day = {from:"2026-12-01",to:"2026-12-01"}
    const all = invoiceGroups(bills,index,day)
    assert.equal(all.length,2)
    assert.equal(sumGroups(all),3500)
    assert.equal(sumGroups(invoiceGroups(bills,index,day,"paid")),3000)
    assert.equal(sumGroups(invoiceGroups(bills,index,day,"draft")),500)
    assert.equal(sumGroups(invoiceGroups(bills,index,{from:"",to:""},"all","number-a")),4010)
    assert.equal(invoiceGroups(bills,index,day,"all","机场").length,2)
    assert.equal(invoiceGroups(bills,index,day,"all","电子发票").length,2)
    assert.equal(invoiceGroups(bills,index,day,"all","no results").length,0)
    const raw = zipRawFiles(all.map(g => ({meta:g.invoice,bytes:new Uint8Array([1])})))
    assert.equal(Object.keys(unzipSync(raw)).length,2)
  })
  it("preserves shared files on unlink, then deletes the last reference", async () => {
    const {repo,port} = await prepare()
    await repo.setProgress(["a"],settled)
    await assert.rejects(repo.deleteBill("1","2026-11-30"),/撤销/)
    await repo.setProgress(["a"],draftProgress())
    await repo.deleteBill("1","2026-11-30")
    await repo.deleteBill("2","2026-12-01")
    assert.equal((await repo.findInvoiceDuplicate("hash-a",""))?.progress?.state,"draft")
    assert.equal(port.byteRemoves.length,0)
    await repo.deleteBill("3","2026-12-01")
    assert.deepEqual(port.byteRemoves,["files/a.pdf"])
    assert.equal(await repo.findInvoiceDuplicate("hash-a",""),null)
  })
  it("rolls back all touched split months when the last write fails", async () => {
    const {repo,port} = await prepare()
    const write = port.write.bind(port)
    port.write = async (path,value) => {
      if (path==="bills/index.json") throw new Error("offline")
      await write(path,value)
    }
    await assert.rejects(repo.saveSplit([bill("7","2026-12-01",5,["a"]),bill("8","2027-01-01",5,["a"])]))
    assert.equal((await repo.loadBills()).value.length,6)
    assert.equal(await port.read("bills/2027-01.json"),"")
  })
})

describe("backup",() => {
  it("round trips files, reimbursement and links, replacing stale data",async () => {
    const {repo} = await prepare()
    await repo.setProgress(["a","b"],settled)
    const entries = unzipLibrary(zipLibrary(await repo.readLibraryEntries()))
    await repo.setProgress(["a","b"],draftProgress())
    await repo.saveBill(bill("outside","2027-01-01",800,[]))
    await repo.restoreLibrary(entries)
    assert.equal((await repo.loadBills()).value.length,6)
    assert.equal((await repo.billsReferencingInvoice("a")).length,3)
    assert.deepEqual((await repo.loadInvoiceIndex()).value.map(r => r.progress?.state==="paid"),[true,true,false])
    assert.deepEqual(await repo.readInvoiceBytes("a","电子发票.pdf","application/pdf"),new Uint8Array([1,2,3]))
  })
  it("rejects empty, incomplete or unknown entries before writing",async () => {
    const {repo,port} = await prepare()
    const entries = await repo.readLibraryEntries()
    port.writes.length = 0
    await assert.rejects(repo.restoreLibrary([]))
    await assert.rejects(repo.restoreLibrary(entries.filter(e => e.path!=="files/a.pdf")))
    await assert.rejects(repo.restoreLibrary([...entries,{path:"arbitrary.json",kind:"json",payload:{}}]))
    assert.deepEqual(port.writes,[])
    assert.deepEqual(port.removes,[])
  })
  it("restores previous values after a failed restore",async () => {
    const {repo,port} = await prepare()
    await repo.saveSettings({budgetFen:1234})
    const entries = await repo.readLibraryEntries()
    await repo.saveSettings({budgetFen:4000})
    const write = port.write.bind(port)
    port.write = async (path,value) => {
      if(path==="rules.json") throw new Error("disk full")
      await write(path,value)
    }
    await assert.rejects(repo.restoreLibrary(entries),/disk full/)
    assert.equal((await repo.loadSettings()).value.budgetFen,4000)
  })
})

describe("SiYuan file responses",() => {
  it("distinguishes missing files from sync failure, and checks the putFile result",async t => {
    const store = new SiyuanStorage({name:"ledger-invoice"} as ConstructorParameters<typeof SiyuanStorage>[0])
    const responses = [Response.json({code:404},{status:202}),Response.json({code:503,msg:"offline"},{status:202}),Response.json({code:-1,msg:"full"})]
    t.mock.method(globalThis,"fetch",async () => responses.shift())
    assert.equal(await store.read("settings.json"),"")
    await assert.rejects(store.read("bills/index.json"),/offline/)
    await assert.rejects(putBytes("/temp/export/test.pdf",new Uint8Array([0])),/full/)
  })
})
