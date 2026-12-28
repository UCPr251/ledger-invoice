import {draftProgress} from "../../src/domain/bills/workflow.ts"
import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { LedgerRepository, type BatchEntry } from "../../src/storage/repository.ts"
import { MemoryStorage } from "../../src/storage/memory.ts"

function item(id:string, date="2026-01-10", hash=id, number=id): BatchEntry {
  return {
    invoice:{id,fileName:id+".pdf",mime:"application/pdf",contentHash:hash,invoiceNumber:number,text:"票面"},
    source:new Blob(["file-" + id]),progress:{...draftProgress(),state:"submitted",submittedOn:"2026-03-10"},
    bill:{id:"bill"+id,type:"expense",amountFen:1200,date,categoryId:"",categorySource:"manual",invoiceId: id,remark:"核对后"},
  }
}

describe("batch invoice import", () => {
  it("reuses by fingerprint or number, writes each month and index only once, and shares status",async () => {
    const port = new MemoryStorage(), repo = new LedgerRepository(port)
    const a = item("a"), b = item("b","2026-02-21","a"), c = item("c","2026-01-01","c","a")
    await repo.saveInvoiceBatch([a,b,c])
    assert.deepEqual(port.byteWrites,["files/a.pdf"])
    assert.equal(port.writes.filter(k=>k==="invoices/index.json").length,1)
    assert.equal(port.writes.filter(k=>k==="bills/2026-01.json").length,1)
    const [previous] = (await repo.loadInvoiceIndex()).value
    assert.equal(previous.progress?.state,"submitted")
    await repo.saveInvoiceBatch([{...item("d","2026-03-10","a"),previous,progress:draftProgress()}])
    assert.equal((await repo.loadInvoiceIndex()).value[0].progress?.state,"draft")
    assert.equal(port.byteWrites.length,1)
    assert.equal((await repo.billsReferencingInvoice("a")).length,4)
    await assert.rejects(repo.saveInvoiceBatch([{...item("e",undefined,"a"),previous}]),/更改/)
    await assert.rejects(repo.saveInvoiceBatch([item("x",undefined,"a")]),/更改/)
  })

  it("validates all selected rows before writing",async () => {
    const port = new MemoryStorage(), repo = new LedgerRepository(port)
    await assert.rejects(repo.saveInvoiceBatch([item("a"),item("b","2026-02-29")]),/日期/)
    const c = item("c")
    c.bill.categoryId = "lost"
    await assert.rejects(repo.saveInvoiceBatch([item("a"),c]),/类别/)
    assert.deepEqual(port.writes,[])
    assert.deepEqual(port.byteWrites,[])
  })

  for (const fail of ["invoices/b.json","invoices/index.json","bills/2026-02.json","bills/index.json"]) {
    it("restores original assets, months and statuses after error at " + fail, async () => {
      const port = new MemoryStorage(), repo = new LedgerRepository(port)
      await repo.saveInvoiceBatch([item("original")])
      const [previous] = (await repo.loadInvoiceIndex()).value
      const before = await repo.readLibraryEntries()
      const write = port.write.bind(port)
      port.write = async (path,value) => {
        if (path === fail) throw new Error("full")
        await write(path,value)
      }
      const rows = [{...item("dup",undefined,"original"),previous,progress:draftProgress()},item("a"),item("b","2026-02-01")]
      await assert.rejects(repo.saveInvoiceBatch(rows),/full/)
      assert.deepEqual(await repo.readLibraryEntries(),before)
      assert.equal(await port.read("invoices/a.json"),"")
      assert.equal(await port.read("invoices/b.json"),"")
      assert.equal(await port.readBytes("files/a.pdf"),null)
      assert.equal(await port.readBytes("files/b.pdf"),null)
      assert.equal(await port.read("bills/2026-02.json"),"")
    })
  }
})
