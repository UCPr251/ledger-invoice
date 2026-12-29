import assert from "node:assert/strict"
import {describe,it} from "node:test"
import type {Bill,Claim,ClaimTrip,Trip} from "../../src/domain/model.ts"
import {claimsFrom,draftProgress,indexClaims,tripsFrom} from "../../src/domain/bills/workflow.ts"
import {calendarPlan,resizeAllowances} from "../../src/domain/bills/allowance-calendar.ts"
import {allowanceUsage,planAllowances,tripDays,tripSpan} from "../../src/domain/bills/trip-days.ts"
import {defaultAllowance,lineInput,parseLine,pendingByTrip,pendingExpenses,sumLines} from "../../src/domain/bills/allowance.ts"
import {claimAdditions,pendingCosts,planClaimTrips,relatedTrips} from "../../src/domain/bills/claim-costs.ts"
import {nextClaimTrip,nextPeriod,periodText,refreshedTrip,snapshotTrip,tripEnd,withPeriod} from "../../src/domain/bills/claim-period.ts"
import {claimReport,claimText,tripTotals} from "../../src/domain/bills/claim-report.ts"
import {invoiceGroups} from "../../src/domain/invoices/register.ts"
import {unzipLibrary,zipLibrary} from "../../src/domain/invoices/export-pack.ts"
import {BookLibrary} from "../../src/storage/books.ts"
import {MemoryStorage} from "../../src/storage/memory.ts"

const departure="2026-12-28", today="2026-12-31", tomorrow="2027-01-01", back="2027-01-02"
const open:Trip={id:"stay",name:"驻场",origin:"重庆",destination:"昆明",from:departure,note:""}
const closed={...open,to:back}
const {rates}=defaultAllowance()
const first=nextClaimTrip(open,new Map(),today)
function request(route:ClaimTrip):Claim {
  const lines=planAllowances([route],rates,new Map())
  return {...draftProgress(),id:"first",trips:[route],invoiceIds:[],name:"驻场差旅费",lines,requestedFen:sumLines(lines).total,
    paidFen:0,allowancePaidFen:0,recordIncome:false}
}
const dec=request(first)

describe("open trips",()=>{
  it("accepts an empty or absent return date, keeps a required departure and rejects invalid dates",()=>{
    for (const t of [open,{...open,to:""},closed]) assert.deepEqual(tripsFrom([t]),[t])
    for (const to of [null,0,[]," ","2026-12-27","2027-02-29"]) assert.throws(()=>tripsFrom([{...open,to}]),/日期/)
    assert.throws(()=>tripsFrom([{...open,from:""}]),/日期/)
    assert.equal(tripDays(open,today),4)
    assert.equal(tripDays(open,departure),1)
    assert.equal(tripDays(open,"2026-12-27"),0)
    assert.equal(nextPeriod(open,undefined,"2026-12-27"),undefined)
    const future=snapshotTrip(open,"2026-12-27")
    assert.equal(tripSpan([future]).days,0)
    assert.throws(()=>calendarPlan([future],[],lineInput(dec.lines[0]),new Map()),/出发日/)
    assert.equal(tripEnd(closed,today),back)
    assert.equal(tripDays(closed,today),6)
  })

  it("uses the local day for a new request but freezes the original period, allowance and copied dates",()=>{
    assert.deepEqual(first.period,{from:departure,to:today})
    assert.equal(first.asOf,today)
    assert.equal(first.to,undefined)
    assert.equal(tripEnd(first,back),today)
    assert.equal(tripDays(first,back),4)
    assert.equal(dec.requestedFen,32000)
    const inputs=dec.lines.map(lineInput)
    assert.equal(calendarPlan([first],inputs,inputs[0],new Map()).calendar.size,4)
    const text=claimText(dec,claimReport(dec,[],new Map()),tripTotals(dec,[],new Map()))
    assert.ok(text.includes(departure+" 至 "+today+"\t4 天"))
    assert.ok(text.includes("建单时未返程"))
    assert.doesNotMatch(text,/undefined|NaN/)
    assert.throws(()=>claimsFrom([{...dec,trips:[{...first,asOf:"bad"}]}],[]),/快照日期/)
    assert.throws(()=>claimsFrom([{...dec,trips:[{...first,to:back}]}],[]),/快照日期/)
    assert.deepEqual(claimsFrom([dec],[]),[dec])
    assert.equal(open.to,undefined)
  })

  it("resumes after midnight, stops at the real return and supports an explicitly planned cutoff",()=>{
    const index=indexClaims([dec])
    assert.deepEqual(planClaimTrips([open],index,today).fresh,[])
    const jan=planClaimTrips([open],index,tomorrow).fresh
    assert.deepEqual(jan[0].period,{from:tomorrow,to:tomorrow})
    assert.equal(sumLines(planAllowances(jan,rates,allowanceUsage([dec]))).allowance,8000)
    const final=planClaimTrips([closed],index,"2027-01-15").fresh
    assert.deepEqual(final[0].period,{from:tomorrow,to:back})
    assert.equal(sumLines(planAllowances(final,rates,allowanceUsage([dec]))).allowance,16000)
    const planned=withPeriod(open,{from:departure,to:today},"2026-12-29")
    assert.equal(planned.asOf,"2026-12-29")
    assert.equal(request(planned).requestedFen,32000)
    assert.throws(()=>withPeriod(closed,{from:departure,to:"2027-01-03"}),/区间/)
  })

  it("limits automatic invoices, bare costs and late additions by date even for standalone open-trip snapshots",()=>{
    const bills:Bill[]=[today,tomorrow].flatMap(date=>[true,false].map(receipt=>({
      id:date+(receipt?"-taxi":"-parking"),tripId:open.id,invoiceId:receipt?date:"",date,amountFen:1200,
      type:"expense" as const,categoryId:"",categorySource:"manual" as const,remark:"",...(!receipt?{progress:draftProgress()}:{})
    })))
    const invoices=[today,tomorrow].map(id=>({id,fileName:id+".pdf",mime:"application/pdf",contentHash:id,
      invoiceNumber:id,progress:draftProgress()}))
    const pending={invoices:pendingByTrip(invoiceGroups(bills,invoices,{from:"",to:""}),new Map()),expenses:pendingExpenses(bills,new Map())}
    const selected=relatedTrips(bills,new Map([[open.id,open]]),today)
    assert.equal(selected[0].asOf,today)
    assert.equal(selected[0].period,undefined)
    assert.equal(periodText(selected[0]),departure+" 至 "+today)
    for (const costs of [pendingCosts([first],pending),claimAdditions(dec,pending),pendingCosts(selected,pending)]) {
      assert.deepEqual(costs.invoices.map(g=>g.invoice.id),[today])
      assert.deepEqual(costs.expenses.map(b=>b.date),[today])
    }
    const next=pendingCosts(planClaimTrips([open],indexClaims([dec]),tomorrow).routes,pending)
    assert.deepEqual(next.invoices.map(g=>g.invoice.id),[tomorrow])
    assert.deepEqual(next.expenses.map(b=>b.date),[tomorrow])
  })

  it("trims hand-picked allowances to an early return without adding extra days for an extended trip",()=>{
    const adHoc=snapshotTrip(open,today)
    const lines=request(adHoc).lines.map(lineInput)
    const early=refreshedTrip(adHoc,{...open,to:"2026-12-29"},today)
    const late=refreshedTrip(adHoc,closed,back)
    assert.equal(sumLines(resizeAllowances(lines,adHoc,early,new Map()).map(parseLine)).allowance,16000)
    assert.deepEqual(resizeAllowances(lines,adHoc,late,new Map()),lines)
  })

  it("combines a finished trip and an open trip without paying the transfer day twice",()=>{
    const before={...closed,id:"previous",name:"前程",from:"2026-12-26",to:departure}
    const mixed=planClaimTrips([before,open],indexClaims([]),today)
    assert.deepEqual(tripSpan(mixed.routes),{days:6,overlap:1,gaps:0})
    assert.equal(sumLines(planAllowances(mixed.fresh,rates,new Map())).allowance,48000)
    assert.deepEqual(mixed.routes.map(t=>t.period?.to),[departure,today])
  })

  it("ends, reopens, backs up and restores a trip without rewriting an existing request",async()=>{
    const library=new BookLibrary(new MemoryStorage())
    const repo=library.repository((await library.list())[0].id)
    await repo.changeTrip(open)
    await repo.changeClaim(dec)
    await repo.changeTrip(closed,open)
    assert.deepEqual((await repo.loadInvoiceIndex()).claims,[dec])
    assert.equal((await repo.loadTrips())[0].to,back)
    const early={...open,to:"2026-12-29"}
    const refreshed=refreshedTrip(first,early,back)
    assert.deepEqual(refreshed.period,{from:departure,to:early.to})
    assert.equal(refreshed.asOf,undefined)
    const resized=resizeAllowances(dec.lines.map(lineInput),first,refreshed,new Map())
    assert.equal(sumLines(resized.map(parseLine)).allowance,16000)
    const reopened={...open,to:""}
    await repo.changeTrip(reopened,closed)
    const copy=library.repository((await library.create("备份")).changed.id)
    await copy.restoreLibrary(unzipLibrary(zipLibrary(await repo.readLibraryEntries())))
    const register=await copy.loadInvoiceIndex()
    assert.deepEqual(register.issues,[])
    assert.deepEqual(register.claims,[dec])
    assert.deepEqual(await copy.loadTrips(),[reopened])
    const plan=planClaimTrips(await copy.loadTrips(),indexClaims(register.claims),"2027-01-05")
    assert.deepEqual(plan.fresh[0].period,{from:tomorrow,to:"2027-01-05"})
  })
})
