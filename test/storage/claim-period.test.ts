import assert from "node:assert/strict"
import {describe,it} from "node:test"
import type {Bill,Claim,ClaimTrip,Trip} from "../../src/domain/model.ts"
import {claimAdditions,pendingCosts,planClaimTrips,supplementTrips} from "../../src/domain/bills/claim-costs.ts"
import {inPeriod,nextClaimTrip,nextPeriod,periodEnds,periodText,refreshedTrip,withPeriod} from "../../src/domain/bills/claim-period.ts"
import {calendarPlan,resizeAllowances,setRange} from "../../src/domain/bills/allowance-calendar.ts"
import {defaultAllowance,expenseLine,lineInput,parseLine,pendingByTrip,pendingExpenses,sumLines} from "../../src/domain/bills/allowance.ts"
import {allowanceUsage,planAllowances,tripSpan} from "../../src/domain/bills/trip-days.ts"
import {claimReport,claimText,tripTotals} from "../../src/domain/bills/claim-report.ts"
import {claimsFrom,draftProgress,indexClaims} from "../../src/domain/bills/workflow.ts"
import {invoiceGroups} from "../../src/domain/invoices/register.ts"
import {unzipLibrary,zipLibrary} from "../../src/domain/invoices/export-pack.ts"
import {BookLibrary} from "../../src/storage/books.ts"
import {MemoryStorage} from "../../src/storage/memory.ts"

const trip={id:"trip",name:"驻场",origin:"重庆",destination:"昆明",from:"2026-09-06",to:"2027-02-01",note:""} satisfies Trip
const end="2026-12-31", start="2027-01-01"
const first=withPeriod(trip,{from:trip.from,to:end})
const second=withPeriod(trip,{from:start,to:trip.to})
const {rates}=defaultAllowance()
function request(id:string,t:ClaimTrip):Claim {
  const lines=planAllowances([t],rates,new Map())
  return {...draftProgress(),id,trips:[t],invoiceIds:[],name:"驻场差旅",lines,requestedFen:sumLines(lines).total,
    paidFen:0,allowancePaidFen:0,recordIncome:false}
}
function bill(id:string,date:string,invoiceId=""):Bill {
  return {id,date,invoiceId,tripId:trip.id,amountFen:1200,type:"expense",categoryId:"",categorySource:"manual",remark:"",
    ...(!invoiceId?{progress:draftProgress()}:{})}
}
const before=bill("early","2026-09-05","outside")
const left=bill("left",trip.from,"depart")
const right=bill("right",end,"hotel")
const next=bill("next",start,"train")
const sharedOne=bill("share1",end,"both"), sharedTwo=bill("share2",start,"both")
const parking=bill("parking",end),meal=bill("meal",start)
const rows=[before,left,right,next,sharedOne,sharedTwo,parking,meal]
const invoices=["depart","hotel","train","outside","both"].map(id=>({
  id,fileName:id+".pdf",contentHash:id,invoiceNumber:id,mime:"application/pdf",progress:draftProgress(),
}))
const pending={invoices:pendingByTrip(invoiceGroups(rows,invoices,{from:"",to:""}),new Map()),expenses:pendingExpenses(rows,new Map())}

describe("claim periods",()=>{
  it("splits a long stay at year-end without changing the trip or counting any day twice",()=>{
    const dec=request("dec",first),jan=request("jan",second)
    assert.equal(dec.requestedFen,936000)
    assert.equal(jan.requestedFen,256000)
    assert.equal(first.to,trip.to)
    assert.equal(tripSpan([first]).days,117)
    assert.equal(tripSpan([second]).days,32)
    assert.equal(tripSpan([first,second]).overlap,0)
    assert.equal(allowanceUsage([jan,dec]).get(rates[0].name)?.size,149)
    assert.equal(sumLines(planAllowances([trip],rates,allowanceUsage([jan,dec]))).total,0)
    assert.deepEqual(nextPeriod(trip,end),second.period)
    assert.deepEqual(nextPeriod(trip,"2026-01-20"),{from:trip.from,to:trip.to})
    assert.deepEqual(nextPeriod({...trip,to:"2028-04-30"},"2028-02-28")?.from,"2028-02-29")
    assert.equal(nextPeriod(trip,trip.to),undefined)
    assert.equal(inPeriod(first,trip.from),true)
    assert.equal(inPeriod(first,end),true)
    assert.equal(inPeriod(first,start),false)
    assert.equal(inPeriod(first,before.date),false)
    const text=claimText(dec,claimReport(dec,[],new Map()),tripTotals(dec,[],new Map()))
    assert.ok(text.includes(periodText(first)+"\t117 天\t"+trip.from+" 至 "+trip.to))
  })

  it("uses the latest saved regular end per trip, independent of order, claim status, supplements and ad hoc invoices",()=>{
    const dec=request("dec",first)
    const supplement={...request("extra",second),supplementOf:[dec.id]}
    const other={...request("other",second),trips:[{...second,id:"otherTrip"}]}
    const manual={...request("manual",trip),lines:[],invoiceIds:["hotel"]}
    const history=[other,supplement,dec,manual]
    const ends=periodEnds(history)
    assert.equal(ends.get(trip.id),end)
    assert.equal(ends.get("otherTrip"),trip.to)
    assert.deepEqual(periodEnds([...history].reverse()),ends)
    assert.equal(periodEnds(history,dec).has(trip.id),false)
    for (const state of ["draft","submitted","returned","paid"] as const) {
      const index=indexClaims([{...dec,state}])
      const plan=planClaimTrips([trip],index)
      assert.deepEqual(plan.routes,[second])
      assert.deepEqual(plan.fresh,[second])
      assert.deepEqual(plan.supplementOf,[])
    }
    const later=request("jan",second)
    assert.equal(periodEnds([later,dec]).get(trip.id),trip.to)
    assert.equal(periodEnds([later,dec],dec).has(trip.id),false)
    assert.equal(periodEnds([later,dec],later).get(trip.id),end)
    assert.deepEqual(nextClaimTrip(trip,ends),second)
    const full=planClaimTrips([trip],indexClaims([{...dec,state:"paid"},{...later,state:"submitted"}]))
    assert.equal(full.fresh.length,0)
    assert.deepEqual(full.supplementOf,["dec","jan"])
  })

  it("limits eligible originals and bare expenses to their bill dates and holds whole cross-period invoices for review",()=>{
    const dec=pendingCosts([first],pending), jan=pendingCosts([second],pending)
    assert.deepEqual(dec.invoices.map(i=>i.invoice.id).sort(),["depart","hotel"])
    assert.deepEqual(dec.expenses,[parking])
    assert.deepEqual(jan.invoices.map(i=>i.invoice.id),["train"])
    assert.deepEqual(jan.expenses,[meal])
    for (const part of [dec,jan]) assert.deepEqual(part.outside.map(g=>g.invoice.id),["both"])
    assert.equal(dec.amountFen,3600)
    assert.equal(jan.amountFen,2400)
    const old={...request("dec",first),invoiceIds:["depart"],ignored:{invoiceIds:[],billIds:["parking"]}}
    assert.deepEqual(claimAdditions(old,pending).invoices.map(g=>g.invoice.id),["hotel"])
    assert.equal(claimAdditions(old,pending).expenses.length,0)
    assert.deepEqual(supplementTrips([first],pending),[first])
    const full=pendingCosts([withPeriod(trip,{from:trip.from,to:trip.to})],pending)
    assert.equal(full.invoices.length,4)
    assert.equal(full.amountFen,8400)
  })

  it("clips calendars per trip, preserves manual edits and rejects malformed or out-of-period allowances",()=>{
    const r=request("dec",first)
    const input=lineInput(r.lines[0])
    input.dates![end]=1
    input.amount="95.00"
    input.note="路途半天"
    delete input.dates!["2026-12-30"]
    const expanded=withPeriod(trip,{from:"2026-12-30",to:"2027-01-02"})
    const resized=resizeAllowances([input],first,expanded,new Map([[rates[0].name,new Map([[start,1]])]]))
    assert.deepEqual(resized[0].dates,{[end]:1,[start]:1,"2027-01-02":2})
    assert.equal(resized[0].note,input.note)
    assert.equal(sumLines(resized.map(parseLine)).total,19000)
    const cal=calendarPlan([first],[input],input.name,new Map())
    setRange(cal,trip.from,trip.to)
    assert.equal(cal.calendar.size,117)
    assert.equal(cal.chosen.get(trip.id)?.[start],undefined)
    const updated=refreshedTrip(first,{...trip,from:"2026-09-11",to:"2027-04-01"})
    assert.deepEqual(updated.period,{from:"2026-09-11",to:end})
    assert.throws(()=>refreshedTrip(first,{...trip,from:start}),/交集/)
    assert.throws(()=>claimsFrom([{...r,lines:request("jan",second).lines}],[]),/范围/)
    for (const period of [{from:"",to:end},{from:"2026-11-31",to:end},{from:end,to:trip.from},{from:before.date,to:end},{from:start,to:"2027-02-02"}]) {
      assert.throws(()=>withPeriod(trip,period),/报销/)
      assert.throws(()=>claimsFrom([{...r,trips:[{...trip,period}]}],[]),/报销/)
    }
  })

  it("restores held half days and excluded dates after shrinking and expanding without reviving deleted lines",()=>{
    const input=lineInput(request("dec",first).lines[0])
    input.dates={[end]:1}
    input.amount="95.00"
    input.note="最后一天半天"
    const history=new Map()
    const narrow=withPeriod(trip,{from:"2026-12-30",to:"2026-12-30"})
    const short=resizeAllowances([input],first,narrow,new Map(),history)
    assert.deepEqual(short,[])
    const restored=resizeAllowances(short,narrow,first,new Map(),history)
    assert.deepEqual(restored,[input])
    assert.deepEqual(resizeAllowances([],first,second,new Map(),history),[])
    assert.equal(history.size,0)
  })

  it("handles independent cutoffs in a merged claim and shares the same date quota between trips",()=>{
    const route={...trip,id:"site2",name:"调试",from:"2026-12-30"}
    const other=withPeriod(route,{from:"2026-12-31",to:"2027-01-02"})
    const plan=planAllowances([first,other],rates,new Map())
    const claim={...request("merge",first),trips:[first,other],lines:plan}
    assert.deepEqual(tripSpan(claim.trips),{days:119,gaps:0,overlap:1})
    assert.equal(sumLines(plan).allowance,119*8000)
    const pendingRoutes=planClaimTrips([trip,route],indexClaims([claim]))
    assert.deepEqual(pendingRoutes.routes.map(t=>t.period?.from),[start,"2027-01-03"])
    const future=planAllowances(pendingRoutes.routes,rates,allowanceUsage([claim]))
    assert.equal(sumLines(future).allowance,30*8000)
  })

  it("settles two periods of one trip independently and reverses only the selected payment",async()=>{
    const lib=new BookLibrary(new MemoryStorage())
    const repo=lib.repository((await lib.list())[0].id)
    await repo.changeTrip(trip)
    const settle=(draft:Claim,day:string):Claim=>({...draft,state:"paid",submittedOn:day,paidOn:day,
      paidFen:draft.requestedFen,allowancePaidFen:draft.requestedFen,recordIncome:true})
    const dec=settle(request("dec",first),end)
    const jan=request("jan",second), paid=settle(jan,trip.to)
    await repo.changeClaim(dec)
    await repo.changeClaim(paid)
    const incomes=(await repo.loadBills()).value
    assert.equal(incomes.length,2)
    assert.equal(incomes.every(b=>b.tripId===trip.id && b.categoryId==="allowance"),true)
    assert.equal((await repo.summarize({to:end})).value.incomeFen,936000)
    assert.equal((await repo.summarize({from:start})).value.incomeFen,256000)
    await repo.changeClaim(jan,paid)
    assert.deepEqual((await repo.loadBills()).value,incomes.filter(b=>b.claimId===dec.id))
    assert.equal((await repo.summarize({})).value.incomeFen,936000)
    assert.equal(indexClaims((await repo.loadInvoiceIndex()).claims).until.get(trip.id),trip.to)
  })

  it("keeps submitted periods immutable and restores progression and late-cost matching across backup and deletion",async()=>{
    const lib=new BookLibrary(new MemoryStorage())
    const repo=lib.repository((await lib.list())[0].id)
    await repo.changeTrip(trip)
    await repo.saveBill(parking)
    await repo.saveBill(meal)
    const dec=request("dec",first)
    const submitted:Claim={...dec,state:"submitted",submittedOn:end,lines:[...dec.lines,expenseLine(parking,"停车")],requestedFen:dec.requestedFen+1200}
    await repo.changeClaim(submitted)
    await assert.rejects(repo.changeClaim({...submitted,trips:[second]},submitted),/固定/)
    const jan=request("jan",second)
    await repo.changeClaim(jan)
    const copy=lib.repository((await lib.create("归档")).changed.id)
    await copy.restoreLibrary(unzipLibrary(zipLibrary(await repo.readLibraryEntries())))
    let register=await copy.loadInvoiceIndex()
    assert.deepEqual(register.issues,[])
    assert.equal(indexClaims(register.claims).until.get(trip.id),trip.to)
    const expenses=pendingExpenses((await copy.loadBills()).value,indexClaims(register.claims).byExpense)
    assert.equal(claimAdditions(submitted,{...pending,expenses}).expenses.length,0)
    assert.deepEqual(claimAdditions(jan,{...pending,expenses}).expenses,[meal])
    await copy.changeClaim(null,jan)
    register=await copy.loadInvoiceIndex()
    assert.deepEqual(planClaimTrips([trip],indexClaims(register.claims)).routes,[second])
    assert.deepEqual(await copy.loadTrips(),[trip])
  })
})
