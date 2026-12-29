import assert from "node:assert/strict"
import { describe,it } from "node:test"
import {defaults,type Bill,type Claim,type Trip} from "../../src/domain/model.ts"
import {invoiceGroups} from "../../src/domain/invoices/register.ts"
import {draftProgress,indexClaims,attachmentPath,describeFile,pendingMatches,similarBills} from "../../src/domain/bills/workflow.ts"
import {zipLibrary,unzipLibrary} from "../../src/domain/invoices/export-pack.ts"
import {BookLibrary} from "../../src/storage/books.ts"
import {MemoryStorage} from "../../src/storage/memory.ts"
import {LedgerRepository,type BatchEntry} from "../../src/storage/repository.ts"

const route:Trip={id:"t",name:"跨月出差",from:"2026-09-28",to:"2026-10-04",note:""}
const bill:Bill={id:"old",amountFen:2348,date:"2026-09-30",type:"expense",categoryId:"",categorySource:"manual",remark:"手动备注",
  tripId:"t",needsInvoice:true,invoiceId:""}
function entry(id:string, original?:Bill):BatchEntry {
  return {
    bill:original ?? {...bill,id,invoiceId:id,date:"2026-10-01"},
    invoice:{id,contentHash:id,invoiceNumber:id,fileName:id+".pdf",mime:"application/pdf",text:""},
    source:new Blob(["invoice"]),progress:draftProgress(),original,
  }
}
const claim:Claim={trips:[route],lines:[],allowancePaidFen:0,recordIncome:false,id:"c",name:"差旅费",invoiceIds:["a","b"],state:"submitted",requestedFen:4696,paidFen:0,submittedOn:"2026-10-20",paidOn:"",note:""}

describe("book features and trip workflow",()=>{
  it("keeps feature switches separate and preserves configured preferences",async()=>{
    const library=new BookLibrary(new MemoryStorage())
    const main=library.repository((await library.list())[0].id)
    const other=library.repository((await library.create("日用")).changed.id)
    assert.ok(Object.values(defaults).every(Boolean))
    for (const repo of [main,other]) assert.deepEqual((await repo.loadSettings()).value.features,defaults)
    const flags={...defaults,trips:false}
    await main.saveSettings({features:flags})
    await main.saveSettings({budgetFen:200,invoiceDate:"issue"})
    await other.saveSettings({features:{...defaults,invoices:false}})
    assert.deepEqual((await main.loadSettings()).value.features,flags)
    assert.equal((await other.loadSettings()).value.features?.invoices,false)
    await main.changeTrip(route)
    assert.deepEqual(await other.loadTrips(),[])
    await assert.rejects(main.changeTrip({...route,id:"dup"}),/同名/)
    await assert.rejects(main.changeTrip({...route,id:"bad",to:"2026-02-30"}),/日期/)
  })

  it("links a batch to an existing bill without duplicating its amount or losing attachments, and restores the book",async()=>{
    const library=new BookLibrary(new MemoryStorage())
    const repo=library.repository((await library.list())[0].id)
    await repo.changeTrip(route)
    const files=[new File(["payload"],"凭证.png"),new File(["itinerary"],"行程单.pdf")]
    const attachments=files.map(describeFile)
    const old={...bill,attachments}
    await repo.withAttachments(attachments,new Map(attachments.map((a,i)=>[a.id,files[i]])),()=>repo.saveBill(old))
    await assert.rejects(repo.changeTrip(null,route),/解除/)
    await repo.saveInvoiceBatch([entry("a",old),entry("b")])
    const bills=(await repo.loadBills()).value
    assert.equal(bills.length,2)
    assert.equal(bills[0].invoiceId,"a")
    assert.ok(!bills[0].needsInvoice)
    assert.equal(bills[0].remark,bill.remark)
    assert.equal(bills[0].tripId,route.id)
    assert.deepEqual(bills[0].attachments,attachments)
    await repo.changeClaim(claim)
    const paid:Claim={...claim,state:"paid",paidOn:"2026-10-26",paidFen:4200}
    await repo.changeClaim(paid,claim)
    const entries=unzipLibrary(zipLibrary(await repo.readLibraryEntries()))
    const other=library.repository((await library.create("恢复")).changed.id)
    await assert.rejects(other.restoreLibrary(entries.filter(e=>e.path!==attachmentPath(attachments[0].id))),/附件/)
    await other.restoreLibrary(entries)
    assert.deepEqual(await other.loadTrips(),[route])
    assert.deepEqual((await other.loadInvoiceIndex()).claims,[paid])
    assert.deepEqual((await other.loadBills()).value,bills)
    assert.equal(new TextDecoder().decode((await other.readAttachment(attachments[1].id))!),"itinerary")
    await assert.rejects(other.changeClaim(null,paid),/撤销到账/)
    await other.changeClaim(claim,paid)
    await other.changeClaim(null,claim)
    await other.deleteBill(bill.id,bill.date,bills[0])
    assert.equal(await other.readAttachment(attachments[0].id),null)
    assert.ok(await repo.readAttachment(attachments[0].id))
  })

  it("rejects conflicting claims, updates invoice states together and protects linked originals",async()=>{
    const repo=new LedgerRepository(new MemoryStorage())
    await repo.changeTrip(route)
    await repo.saveInvoiceBatch([entry("a"),entry("b")])
    await repo.changeClaim(claim)
    await assert.rejects(repo.changeClaim({...claim,id:"other"}),/其他报销单/)
    await assert.rejects(repo.setProgress(["a"],null),/报销单/)
    await assert.rejects(repo.deleteBill("a","2026-10-01"),/报销单/)
    const paid:Claim={...claim,state:"paid",paidOn:"2026-10-26",paidFen:4200}
    await assert.rejects(repo.changeClaim({...paid,paidOn:"2026-10-19"},claim),/到账/)
    await repo.changeClaim(paid,claim)
    assert.equal((await repo.loadInvoiceIndex()).claims[0].state,"paid")
    await assert.rejects(repo.changeClaim(null,claim),/已更改/)
    await repo.changeClaim({...claim,state:"returned"},paid)
    assert.equal((await repo.loadInvoiceIndex()).claims[0].state,"returned")
    assert.equal((await repo.loadBills()).value.length,2)
  })

  it("uses the claim as the authoritative status on read and refuses partial manual overrides",async()=>{
    const port=new MemoryStorage(),repo=new LedgerRepository(port)
    await repo.changeTrip(route)
    await repo.saveInvoiceBatch([entry("a"),entry("b"),entry("c")])
    const paid:Claim={...claim,state:"paid",paidOn:"2026-10-26",paidFen:4200}
    await repo.changeClaim(paid)
    const writes=port.writes.length
    const current=await repo.loadInvoiceIndex()
    const owners=indexClaims(current.claims).byInvoice
    const bills=(await repo.loadBills()).value
    assert.deepEqual(invoiceGroups(bills,current.value,{from:"",to:""},"paid","",owners).map(r=>r.invoice.id).sort(),["a","b"])
    assert.ok(current.value.every(r=>r.progress?.state==="draft"))
    await assert.rejects(repo.setProgress(["c","b"],null),/报销单/)
    await assert.rejects(repo.changeClaim({...paid,id:"other"}),/其他报销单/)
    assert.equal(port.writes.length,writes)
    await repo.setProgress(["c"],{...draftProgress(),state:"paid" as const,submittedOn:"2026-12-05",paidOn:"2026-12-06"})
    await repo.changeClaim({...claim,state:"returned"},paid)
    assert.deepEqual((await repo.loadInvoiceIndex()).value.filter(r=>r.progress?.state==="paid").map(r=>r.id),["c"])
    await assert.rejects(repo.changeClaim({...claim,id:"duplicate",invoiceIds:["a","a"]}),/其他报销单/)
    await assert.rejects(repo.setProgress(["a","c"],null),/报销单/)
  })

  it("rejects stale or double matches and rolls back all new files on a failed write",async()=>{
    const port=new MemoryStorage(), repo=new LedgerRepository(port)
    await assert.rejects(repo.saveBill(bill),/行程/)
    await repo.changeTrip(route)
    await repo.saveBill(bill)
    await assert.rejects(repo.saveInvoiceBatch([entry("a",bill),entry("b",bill)]),/不能重复/)
    await repo.saveBill({...bill,remark:"changed"},bill)
    await assert.rejects(repo.saveInvoiceBatch([entry("a",bill)]),/其他设备/)
    assert.equal((await repo.loadInvoiceIndex()).value.length,0)
    assert.equal(await port.readBytes("files/a.pdf"),null)
    const file=new File(["one"],"a.docx"), meta=describeFile(file)
    await assert.rejects(repo.withAttachments([meta],new Map([[meta.id,file]]),async()=>{throw new Error("full")}),/full/)
    assert.equal(await repo.readAttachment(meta.id),null)
    assert.throws(()=>attachmentPath("../index"))
  })

  it("ranks pending candidates and limits similar warnings by amount, date and type",()=>{
    const input={...bill,id:"new",categoryId:"taxi"}
    const other={...bill,id:"two",date:"2026-10-01",categoryId:"taxi"}
    const rows:Bill[]=[other,bill,{...bill,id:"three",needsInvoice:false,invoiceId:"b"},{...bill,id:"inc",type:"income"}]
    assert.deepEqual(pendingMatches(rows,input).map(b=>b.id),["old","two"])
    assert.deepEqual(similarBills(rows,input).map(b=>b.id),["two","old","three"])
    assert.deepEqual(similarBills(rows,{...input,amountFen:2500}),[])
    assert.deepEqual(similarBills(rows,{...input,date:"2026-11-01"}),[])
  })
})
