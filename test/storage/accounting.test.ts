import {describe,it} from "node:test"
import assert from "node:assert/strict"
import type {Bill,Claim,Progress} from "../../src/domain/model.ts"
import {accounting,allocate,metricBills,metricFen} from "../../src/domain/bills/accounting.ts"
import {draftProgress,checkProgress} from "../../src/domain/bills/workflow.ts"
import {expenseLine,pendingExpenses} from "../../src/domain/bills/allowance.ts"
import {stackedSeries} from "../../src/domain/bills/period.ts"
import {summarize} from "../../src/domain/bills/query.ts"
import {matchesStatus} from "../../src/domain/invoices/register.ts"
import {MemoryStorage} from "../../src/storage/memory.ts"
import {LedgerRepository} from "../../src/storage/repository.ts"
import {validateBackup} from "../../src/storage/backup.ts"
import {BookLibrary} from "../../src/storage/books.ts"

function expense(id:string,amountFen:number,date="2026-08-14",invoiceId=""):Bill {
  return {id,amountFen,type:"expense",categoryId:"rail",categorySource:"manual",date,invoiceId,remark:""}
}
const paid:Progress={state:"paid",submittedOn:"2026-08-17",paidOn:"2026-08-20",paidFen:null,note:""}
const settled:Claim={...paid,id:"trip",trips:[],name:"差旅",invoiceIds:["rail"],requestedFen:325100,
  lines:[{kind:"allowance",name:"补贴",halfDays:82,dailyFen:6000,note:""}],
  paidFen:325100,allowancePaidFen:246000,recordIncome:true}
const four=[expense("a",38100,"2026-07-05","rail"),expense("b",2900,"2026-07-05","rail"),
  expense("c",35200,"2026-08-14","rail"),expense("d",2900,"2026-08-14","rail")]
const aug={from:"2026-08-01",to:"2026-08-31"}
async function invoice(repo:LedgerRepository,id:string) {
  await repo.saveInvoice({id,fileName:id+".pdf",mime:"application/pdf",contentHash:id,invoiceNumber:id,text:""})
  await repo.saveInvoiceBytes(id,id+".pdf","application/pdf",new Uint8Array([1]))
}
async function fixture() {
  const repo=new LedgerRepository(new MemoryStorage())
  await repo.saveCategories([])
  await invoice(repo,"rail")
  await invoice(repo,"open")
  await repo.saveSplit([...four,expense("due",41100,"2026-08-20","open")])
  return repo
}
describe("reimbursement accounting",()=>{
  it("uses the original month for personal costs and the date received for cash and allowances",async()=>{
    const repo=await fixture()
    await repo.changeClaim(settled)
    const cash=(await repo.summarize(aug)).value
    assert.deepEqual([cash.expenseFen,cash.incomeFen],[79200,325100])
    assert.equal(cash.byCategory.find(c=>c.categoryId==="repayment")?.incomeFen,79100)
    await repo.saveSettings({basis:"personal"})
    const personal=(await repo.summarize(aug)).value
    assert.deepEqual([personal.expenseFen,personal.incomeFen],[41100,246000])
    assert.equal((await repo.summarize({to:"2026-07-31"})).value.expenseFen,0)
    const rollback:Claim={...settled,state:"returned",paidFen:0,paidOn:"",allowancePaidFen:0,recordIncome:false}
    await repo.changeClaim(rollback,settled)
    const current=(await repo.summarize(aug)).value
    assert.deepEqual([current.expenseFen,current.incomeFen],[79200,0])
    await repo.changeClaim({...settled,recordIncome:false,paidOn:"2026-09-01"},rollback)
    await repo.saveSettings({basis:"cash"})
    assert.equal((await repo.summarize(aug)).value.incomeFen,0)
    assert.equal((await repo.summarize({from:"2026-09-01"})).value.incomeFen,79100)
  })
  it("resolves fractional cents consistently even for values above safe floating point products",()=>{
    const rows=[expense("b",101),expense("a",101),expense("c",101)]
    const split=allocate(rows,2)
    assert.deepEqual(split,allocate([...rows].reverse(),2))
    assert.deepEqual(split.map(a=>[a.billId,a.amountFen]),[["a",1],["b",1],["c",0]])
    const large=allocate([expense("a",Number.MAX_SAFE_INTEGER-2),expense("b",2)],Number.MAX_SAFE_INTEGER-1)
    assert.equal(large.reduce((n,a)=>n+a.amountFen,0),Number.MAX_SAFE_INTEGER-1)
    assert.throws(()=>allocate(rows,304),/超过/)
    assert.throws(()=>allocate(rows,1,split),/不符/)
    assert.throws(()=>allocate(rows,2,split.slice(1)),/逐笔/)
  })
  it("allocates an explicitly reduced claim across an invoice and an unreceipted expense without double counting",async()=>{
    const repo=await fixture()
    const parking={...expense("park",900),progress:draftProgress()}
    await repo.saveBill(parking)
    const claim:Claim={...settled,lines:[expenseLine(parking,"停车"),{kind:"bonus",name:"餐补",amountFen:500,note:""}],
      requestedFen:80500,paidFen:79600,allowancePaidFen:500,allocations:[...four,parking].map(b=>({billId:b.id,amountFen:b===parking?0:b.amountFen}))}
    await repo.changeClaim(claim)
    const saved=await repo.loadInvoiceIndex()
    const all=(await repo.loadBills()).value
    const f=accounting(all,saved.value,saved.claims)
    assert.equal(f.recovered.get("park"),0)
    assert.equal(f.progress.get("park")?.state,"paid")
    assert.equal(f.refunds.length,4)
    assert.equal(f.refunds.reduce((n,b)=>n+b.amountFen,0),79100)
    await assert.rejects(repo.saveBill({...parking,progress:paid},parking),/报销单/)
    await assert.rejects(repo.saveSplit([expense("x",1,"2026-08-01","rail")]),/报销单/)
    await assert.rejects(repo.saveBill(f.refunds[0]),/回款/)
    await assert.rejects(repo.changeClaim({...claim,paidFen:79599},claim),/不符/)
    await assert.rejects(repo.changeClaim({...claim,invoiceIds:[]},claim),/撤销到账/)
    const entries=await repo.readLibraryEntries()
    validateBackup(entries)
    const register=entries.find(e=>e.path==="invoices/index.json")!.payload as {claims:Claim[]}
    register.claims[0].allocations![0].amountFen--
    assert.throws(()=>validateBackup(entries),/不符/)
    const personal=metricBills([...all,...f.refunds],f.recovered,"personal")
    assert.equal(personal.filter(b=>b.type==="expense").reduce((n,b)=>n+b.amountFen,0),42000)
    assert.equal(personal.filter(b=>b.type==="income").length,1)
  })
  it("keeps independent split invoices and bare expenses distinct in bulk settlement, and rejects stale progress",async()=>{
    const repo=await fixture()
    const snapshot=(await repo.loadInvoiceIndex()).value
    await assert.rejects(repo.setProgress(["open","rail"],{...paid,paidFen:5},snapshot),/逐张/)
    await repo.setProgress(["open","rail"],paid,snapshot)
    await assert.rejects(repo.setProgress(["rail"],null,snapshot),/已更改/)
    await assert.rejects(repo.changeClaim(settled),/独立到账/)
    await assert.rejects(repo.setProgress(["rail"],{...paid,paidFen:80000}),/超过/)
    await repo.setProgress(["rail"],{...paid,paidFen:39550})
    const parking={...expense("parking",500),progress:{...paid,paidFen:120}}
    await repo.saveBill(parking)
    assert.equal((await repo.summarize(aug)).value.incomeFen,41100+39550+120)
    await repo.saveSettings({basis:"personal"})
    assert.equal((await repo.summarize(aug)).value.expenseFen,19050+380)
    await assert.rejects(repo.deleteBill(parking.id,parking.date),/撤销/)
    await assert.rejects(repo.saveBill({...parking,progress:{...paid,paidFen:501}},parking),/不符/)
    await repo.setProgress(["rail"],null)
    assert.equal((await repo.summarize(aug)).value.expenseFen,38100+380)
  })
  it("selects only marked draft expenses for trip defaults and distinguishes personal, pending and settled segments",()=>{
    const marked={...expense("a",100),tripId:"t",progress:draftProgress()}
    const rows:Bill[]=[marked,{...marked,id:"missing",needsInvoice:true},{...marked,id:"self",progress:undefined},
      {...marked,id:"paid",progress:{...paid,paidFen:70}},{...marked,id:"returned",progress:{...draftProgress(),state:"returned",submittedOn:"2026-08-15"}}]
    assert.deepEqual(pendingExpenses(rows,new Map()).get("t"),[marked])
    assert.equal(pendingExpenses(rows,new Map([["a",settled]])).size,0)
    const f=accounting(rows,[],[])
    assert.equal(rows.filter(b=>matchesStatus(f.progress.get(b.id)?.state,"outstanding")).length,3)
    const all=[...rows,...f.refunds]
    for (const mode of ["cash","personal"] as const) {
      const view=metricBills(all,f.recovered,mode)
      const stats=summarize(view)
      const data=stackedSeries(stats.byDate,aug.from,aug.to,view,f,mode==="personal").data
      assert.deepEqual(data[13].expense,[130,300,mode==="cash"?70:0])
      assert.deepEqual(data[19].income,[0,0,mode==="cash"?70:0])
      for (const d of data) for (const side of ["income","expense"] as const) {
        assert.equal(d[side].reduce((n,v)=>n+v,0),d[side==="expense"?"expenseFen":"incomeFen"])
      }
    }
  })
  it("keeps trip amounts aligned with monthly charts for full and partial settlement", () => {
    const rows = [
      { ...expense("a", 500), progress: paid },
      { ...expense("b", 800), progress: { ...paid, paidFen: 650 } },
      { ...expense("c", 1000), progress: draftProgress() },
      { ...expense("d", 2400), type: "income" as const, categoryId: "allowance" },
    ]
    const { recovered, refunds } = accounting(rows, [], [])
    const all = [...rows, ...refunds]
    for (const mode of ["cash", "personal"] as const) {
      const summary = summarize(metricBills(all, recovered, mode))
      const sum = (type: Bill["type"]) => all.filter(b => b.type === type)
        .reduce((n, b) => n + metricFen(b, recovered, mode), 0)
      assert.equal(sum("expense"), mode === "cash" ? 2300 : 1150)
      assert.equal(sum("income"), mode === "cash" ? 3550 : 2400)
      assert.equal(sum("expense"), summary.expenseFen)
      assert.equal(sum("income"), summary.incomeFen)
    }
  })
  it("validates the progress calendar and preserves independent progress on unlink",async()=>{
    assert.throws(()=>checkProgress({...paid,paidOn:"2026-02-30"}))
    assert.throws(()=>checkProgress({...paid,state:"returned"}))
    assert.throws(()=>checkProgress({...paid,paidOn:"2026-08-01"}))
    const repo=await fixture()
    const returned:Progress={...draftProgress(),state:"returned",submittedOn:"2026-08-14",note:"补材料"}
    await repo.setProgress(["rail"],returned)
    const submitted:Claim={...settled,state:"submitted",paidOn:"",paidFen:0,allowancePaidFen:0,recordIncome:false}
    await repo.changeClaim(submitted)
    await assert.rejects(repo.setProgress(["rail"],null),/报销单/)
    await repo.changeClaim(null,submitted)
    assert.deepEqual((await repo.loadInvoiceIndex()).value.find(i=>i.id==="rail")?.progress,returned)
  })
  it("persists the selected basis independently of other books",async()=>{
    const lib=new BookLibrary(new MemoryStorage())
    const first=lib.repository((await lib.list())[0].id)
    const second=lib.repository((await lib.create("二")).changed.id)
    await first.saveSettings({basis:"personal"})
    await first.saveSettings({budgetFen:100})
    assert.equal((await first.loadSettings()).value.basis,"personal")
    assert.equal((await second.loadSettings()).value.basis,"cash")
  })
})
