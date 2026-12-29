import assert from "node:assert/strict"
import { it } from "node:test"
import { unzipSync } from "fflate"
import { PDFDocument } from "pdf-lib"
import { packageInvoices, unzipLibrary, zipLibrary } from "../../src/domain/invoices/export-pack.ts"
import { LedgerRepository } from "../../src/storage/repository.ts"
import { MemoryStorage } from "../../src/storage/memory.ts"
import { demoLibrary } from "../preview/sample.ts"

it("演示账本能独立恢复，两种口径和合并行程差补一致，共用发票只导出一次", async () => {
  const library = await demoLibrary("2024-02")
  const [work, life] = await library.list()
  assert.equal((await library.repository(life.id).loadBills()).value.length, 0)
  const original = library.repository(work.id)
  const restored = new LedgerRepository(new MemoryStorage())
  await restored.restoreLibrary(unzipLibrary(zipLibrary(await original.readLibraryEntries())))

  const cash = (await restored.summarize({})).value
  assert.deepEqual([cash.expenseFen, cash.incomeFen], [363780, 175360])
  await restored.saveSettings({ basis: "personal" })
  const personal = (await restored.summarize({})).value
  assert.deepEqual([personal.expenseFen, personal.incomeFen], [252420, 8 * 8000])

  const register = await restored.loadInvoiceIndex()
  assert.equal(register.value.length, 11)
  const index = new Map(register.value.map(item => [item.id, item]))
  const ids = (await restored.loadBills()).value
    .filter(b => b.tripId === "fair" && b.date <= "2024-02-18")
    .map(b => b.invoiceId)
  assert.equal(ids.length, 4)
  assert.deepEqual([...new Set(ids)], register.claims.find(c => c.id === "exhibition")!.invoiceIds)
  for (const kind of ["pdf", "zip"] as const) {
    const file = await packageInvoices(kind, ids, index, m => restored.readInvoiceBytes(m.id, m.fileName, m.mime))
    const count = kind === "pdf" ? (await PDFDocument.load(file.bytes)).getPageCount() : Object.keys(unzipSync(file.bytes)).length
    assert.equal(count, 3)
  }
})
