import assert from "node:assert/strict"
import {describe,it} from "node:test"
import type {Bill,Claim,ClaimLine,Trip} from "../../src/domain/model.ts"
import {checkSettings,defaultAllowance,lineAmount,lineInput,paidAllowance,parseHalfDays,parseLine,sumLines,pendingByTrip} from "../../src/domain/bills/allowance.ts"
import {tripDays,planAllowances,allowanceUsage} from "../../src/domain/bills/trip-days.ts"
import {pendingCosts} from "../../src/domain/bills/claim-costs.ts"
import {draftProgress,claimsFrom,indexClaims} from "../../src/domain/bills/workflow.ts"
import {invoiceGroups} from "../../src/domain/invoices/register.ts"
import {zipLibrary,unzipLibrary} from "../../src/domain/invoices/export-pack.ts"
import {BookLibrary} from "../../src/storage/books.ts"
import {MemoryStorage} from "../../src/storage/memory.ts"
import {LedgerRepository} from "../../src/storage/repository.ts"

const trip:Trip={id:"trip",name:"跨月",from:"2026-09-29",to:"2026-10-02",note:""}
const allowance:ClaimLine={kind:"allowance",name:"差旅补贴",dailyFen:8000,halfDays:7,note:"返程半天"}
const dated:ClaimLine={kind:"allowance",name:"差旅补贴",dailyFen:8000,tripId:trip.id,
  dates:{"2026-09-29":2,"2026-09-30":2,"2026-10-01":2,"2026-10-02":1},note:"返程半天"}
const parking:ClaimLine={kind:"expense",name:"停车",amountFen:3000,note:"",billId:"b"}
const expense:Bill={id:"b",type:"expense",amountFen:3000,date:"2026-09-30",tripId:trip.id,
  categoryId:"",remark:"停车费",categorySource:"manual",invoiceId:""}
const claim:Claim={id:"c",name:"跨月差旅",invoiceIds:[],trips:[trip],state:"submitted",requestedFen:31000,
  paidFen:0,submittedOn:"2026-10-03",paidOn:"",note:"",lines:[dated,parking],allowancePaidFen:0,recordIncome:false}
const paid:Claim={...claim,state:"paid",paidOn:"2026-10-08",paidFen:30000,allowancePaidFen:27000,recordIncome:true}

describe("travel allowances and unreceipted expenses",()=>{
  it("counts both trip endpoints including leap days and rounds a half fen once per allowance line",()=>{
    assert.equal(tripDays(trip),4)
    assert.equal(tripDays({...trip,to:trip.from}),1)
    assert.equal(tripDays({...trip,from:"2028-02-28",to:"2028-03-01"}),3)
    assert.equal(tripDays({...trip,from:"2026-12-31",to:"2027-01-01"}),2)
    assert.equal(parseHalfDays("0.50"),1)
    assert.equal(lineAmount({...allowance,halfDays:1}),4000)
    assert.equal(lineAmount({...allowance,halfDays:3,dailyFen:101}),152)
    for (const days of ["0","-1","1.75","1.01","1e3",""]) assert.throws(()=>parseHalfDays(days))
    assert.throws(()=>lineAmount({...allowance,dailyFen:Number.MAX_SAFE_INTEGER}))
    assert.deepEqual(claim.lines.map(lineInput).map(parseLine),claim.lines)
    assert.deepEqual(sumLines(claim.lines),{allowance:28000,expense:3000,total:31000})
  })

  it("isolates standards and the settlement preference by book",async()=>{
    const library=new BookLibrary(new MemoryStorage())
    const first=library.repository((await library.list())[0].id)
    const second=library.repository((await library.create("日用")).changed.id)
    const custom={autoIncome:false,rates:[{name:"伙食",dailyFen:6000},{name:"交通",dailyFen:2000}]}
    await first.saveSettings({allowance:custom})
    await first.saveSettings({budgetFen:800})
    assert.deepEqual((await first.loadSettings()).value.allowance,custom)
    assert.deepEqual((await second.loadSettings()).value.allowance,defaultAllowance())
    assert.throws(()=>checkSettings({...custom,rates:[...custom.rates,custom.rates[0]]}),/不同/)
    await assert.rejects(first.saveSettings({allowance:{...custom,rates:[{name:"伙食",dailyFen:0}]}}))
    assert.deepEqual((await first.loadSettings()).value.allowance,custom)
  })

  it("preselects each eligible invoice once and reserves claimed half days across all trips",async()=>{
    const repo=new LedgerRepository(new MemoryStorage())
    await repo.changeTrip(trip)
    const ids=["available","paid","other","taken"]
    await repo.saveInvoiceBatch(ids.map(id=>({
      invoice:{id,contentHash:id,invoiceNumber:id,fileName:id+".pdf",mime:"application/pdf",text:""},
      source:new Blob(["file"]),bill:{...expense,id,invoiceId:id,tripId:id==="other"?undefined:trip.id},progress:id==="paid" ? {...draftProgress(),state:"paid" as const,submittedOn:"2026-12-05",paidOn:"2026-12-06"} : draftProgress(),
    })))
    const prior={...claim,lines:[dated],invoiceIds:["taken"]}
    await repo.changeClaim(prior)
    const register=await repo.loadInvoiceIndex()
    const groups=invoiceGroups((await repo.loadBills()).value,register.value,{from:"",to:""})
    const rates=defaultAllowance()
    rates.rates.push({name:"交通",dailyFen:2000})
    const {byInvoice}=indexClaims(register.claims)
    const pending=pendingByTrip(groups,byInvoice)
    const seed=pendingCosts([trip],{invoices:pending,expenses:new Map()})
    assert.deepEqual(seed.invoices.map(g=>g.invoice.id),["available"])
    const usage=allowanceUsage(register.claims)
    assert.equal(sumLines(planAllowances([trip],rates.rates,usage)).total,12000)
    assert.equal(sumLines(planAllowances([{...trip,id:"another"}],rates.rates,usage)).total,12000)
  })

  it("requires a breakdown for partial settlements and rejects invalid or empty lines",()=>{
    assert.equal(paidAllowance("",31000,31000,28000),28000)
    assert.equal(paidAllowance("0",10000,31000,28000),0)
    assert.equal(paidAllowance("270",30000,31000,28000),27000)
    assert.throws(()=>paidAllowance("",30000,31000,28000),/填写/)
    assert.throws(()=>paidAllowance("",30000,30000,28000,31000),/填写/)
    assert.throws(()=>paidAllowance("281",30000,31000,28000),/超过/)
    assert.throws(()=>paidAllowance("270",26000,31000,28000),/超过/)
    for (const c of [{...claim,lines:[]},{...claim,lines:[{...parking,name:" "}]},{...claim,lines:[{...allowance,halfDays:1.5}]},
      {...claim,recordIncome:true},{...paid,allowancePaidFen:28001},{...paid,paidFen:1},{...paid,lines:[parking]}]) {
      assert.throws(()=>claimsFrom([c],[]))
    }
  })

  it("uses one stable income entry with date, search, cached reload, reversal and deletion tied to the claim",async()=>{
    const store=new MemoryStorage(),repo=new LedgerRepository(store)
    await repo.changeTrip(trip)
    await repo.saveBill(expense)
    await repo.changeClaim(claim)
    assert.deepEqual((await repo.loadBills()).value,[expense])
    await assert.rejects(repo.changeTrip(null,trip),/报销单/)
    store.writes.length=0
    await repo.changeClaim(paid,claim)
    assert.deepEqual(store.writes,["invoices/index.json"])
    await repo.changeClaim(paid,paid)
    const before=(await repo.loadBills()).value
    assert.equal(before.length,2)
    const entry=before[1]
    assert.equal(entry.amountFen,27000)
    assert.equal(entry.tripId,trip.id)
    assert.equal(entry.categoryId,"allowance")
    assert.equal(entry.date,paid.paidOn)
    assert.deepEqual((await repo.searchBills({text:"跨月差旅"})).value,[entry])
    await assert.rejects(repo.saveBill(entry),/报销单/)
    await assert.rejects(repo.deleteBill(entry.id,entry.date),/报销单/)
    await assert.rejects(repo.saveSplit([entry]),/报销单/)
    const changed={...paid,paidOn:"2026-11-01",allowancePaidFen:27550}
    await repo.saveBill({...expense,id:"ordinary",date:"2026-10-08"})
    await repo.changeClaim(changed,paid)
    const cached=await repo.loadBills(undefined,{bills:before,changed:new Set(["2026-10"])})
    assert.equal(cached.value.length,3)
    assert.equal(cached.value.find(b=>b.id===entry.id)?.amountFen,27550)
    assert.equal((await repo.summarize({to:"2026-10-31"})).value.incomeFen,0)
    assert.equal((await repo.summarize({from:"2026-11-01"})).value.incomeFen,30000)
    await assert.rejects(repo.changeClaim(paid,paid),/已更改/)
    await repo.changeClaim(claim,changed)
    assert.equal((await repo.summarize({})).value.incomeFen,0)
    await repo.changeClaim(paid,claim)
    await assert.rejects(repo.changeClaim(null,paid),/撤销到账/)
    await repo.changeClaim(claim,paid)
    await repo.changeClaim(null,claim)
    assert.equal((await repo.loadBills()).value.length,2)
    assert.equal((await repo.summarize({})).value.incomeFen,0)
  })

  it("preserves manual allowance income and never books another income for reimbursement of expenses",async()=>{
    const repo=new LedgerRepository(new MemoryStorage())
    await repo.changeTrip(trip)
    const manual={...expense,type:"income" as const,categoryId:"allowance"}
    await repo.saveBill(manual)
    await repo.saveBill({...expense,id:"parking"})
    await repo.changeClaim({...paid,lines:[dated],paidFen:27000,recordIncome:false})
    await repo.changeClaim({...paid,id:"other",lines:[{...parking,billId:"parking"}],requestedFen:3000,paidFen:3000,allowancePaidFen:0,recordIncome:false})
    assert.deepEqual((await repo.loadBills()).value.filter(b=>b.type==="income"),[manual])
  })

  it("locks linked expenses and detects duplicate and stale references",async()=>{
    const repo=new LedgerRepository(new MemoryStorage())
    await repo.changeTrip(trip)
    const linked={...claim,lines:[{...parking,billId:expense.id}],requestedFen:3000}
    await assert.rejects(repo.changeClaim(linked),/无票支出/)
    await repo.saveBill(expense)
    await repo.changeClaim(linked)
    await assert.rejects(repo.changeClaim({...linked,id:"dup"}),/重复报销/)
    await assert.rejects(repo.saveBill({...expense,amountFen:1},expense),/报销单/)
    await assert.rejects(repo.saveBill({...expense,needsInvoice:true},expense),/报销单/)
    await assert.rejects(repo.saveBill({...expense,invoiceId:"i"},expense),/报销单/)
    await assert.rejects(repo.deleteBill(expense.id,expense.date),/报销单/)
    await repo.saveBill({...expense,remark:"已确认"},expense)
    assert.equal((await repo.summarize({})).value.expenseFen,3000)
    await repo.changeClaim(null,linked)
    await repo.deleteBill(expense.id,expense.date)
    assert.deepEqual((await repo.loadBills()).value,[])
  })

  it("keeps a claim with no invoices when the first batch import rolls back",async()=>{
    const port=new MemoryStorage(),repo=new LedgerRepository(port)
    await repo.changeTrip(trip)
    const only={...paid,lines:[dated],paidFen:27000}
    await repo.changeClaim(only)
    const write=port.write.bind(port)
    port.write=async (path,data)=>{
      if (path==="bills/index.json") throw new Error("full")
      await write(path,data)
    }
    await assert.rejects(repo.saveInvoiceBatch([{
      invoice:{id:"x",contentHash:"x",invoiceNumber:"x",fileName:"x.pdf",mime:"application/pdf",text:""},
      source:new Blob(["x"]),bill:{...expense,invoiceId:"x"},progress:draftProgress(),
    }]),/full/)
    assert.deepEqual((await repo.loadInvoiceIndex()).claims,[only])
    assert.equal((await repo.loadBills()).value[0].amountFen,27000)
  })

  it("round-trips income and links through a book archive without duplicate monthly data",async()=>{
    const library=new BookLibrary(new MemoryStorage())
    const repo=library.repository((await library.list())[0].id)
    const target=library.repository((await library.create("目标")).changed.id)
    await repo.changeTrip(trip)
    await repo.saveBill(expense)
    await repo.changeClaim({...paid,lines:[dated,{...parking,billId:expense.id}]})
    const entries=unzipLibrary(zipLibrary(await repo.readLibraryEntries()))
    assert.ok(!entries.some(e=>e.path==="bills/2026-10.json"))
    await assert.rejects(target.restoreLibrary(entries.filter(e=>!e.path.startsWith("bills/"))),/无票支出/)
    await target.restoreLibrary(entries)
    assert.deepEqual((await target.loadBills()).value,(await repo.loadBills()).value)
  })
})
