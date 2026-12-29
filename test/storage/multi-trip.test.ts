import assert from "node:assert/strict"
import {describe,it} from "node:test"
import {accounting} from "../../src/domain/bills/accounting.ts"
import {assignDay,applyCalendar,calendarPlan,setRange} from "../../src/domain/bills/allowance-calendar.ts"
import {defaultAllowance,expenseLine,lineInput,parseLine,pendingByTrip,pendingExpenses,sumLines} from "../../src/domain/bills/allowance.ts"
import {claimAdditions,pendingCosts,sourceClaims,relatedTrips,supplementTrips} from "../../src/domain/bills/claim-costs.ts"
import {claimReport,claimText,tripTotals} from "../../src/domain/bills/claim-report.ts"
import {allowanceUsage,dateSummary,planAllowances,remainingDates,tripLabel,tripSpan,units} from "../../src/domain/bills/trip-days.ts"
import {claimsFrom,draftProgress,indexClaimBills,indexClaims,tripsFrom} from "../../src/domain/bills/workflow.ts"
import {unzipLibrary,zipLibrary} from "../../src/domain/invoices/export-pack.ts"
import {invoiceGroups} from "../../src/domain/invoices/register.ts"
import type {Bill,Claim,Trip} from "../../src/domain/model.ts"
import {BookLibrary} from "../../src/storage/books.ts"
import {MemoryStorage} from "../../src/storage/memory.ts"

const a:Trip={id:"a",origin:"重庆",destination:"昆明",name:"昆明",from:"2026-07-05",to:"2026-07-20",note:"进场"}
const b={id:"b",origin:"昆明",destination:"玉溪",name:"玉溪",from:"2026-07-20",to:"2026-08-14",note:""} satisfies Trip
const c:Trip={id:"c",name:"曲靖",from:"2026-08-20",to:"2026-09-03",note:""}
const trips=[a,b,c]
const {rates}=defaultAllowance()
const lines=planAllowances(trips,rates,new Map())
const draft:Claim={...draftProgress(),id:"draft",name:"三地差旅",invoiceIds:[],trips,
  lines,recordIncome:false,requestedFen:448000,paidFen:0,allowancePaidFen:0}
const day="2026-07-20"
function bill(id:string,trip:Trip,amountFen:number,invoiceId=""):Bill {
  return {id,amountFen,date:trip.from,tripId:trip.id,categoryId:"",categorySource:"manual",remark:id,type:"expense",
    invoiceId,...(!invoiceId?{progress:draftProgress()}:{})}
}
function entry(row:Bill) {
  const id=row.invoiceId
  return {bill:row,invoice:{id,contentHash:id,invoiceNumber:id,fileName:id+".pdf",mime:"application/pdf",text:""},
    source:new Blob(["test"]),progress:draftProgress()}
}

describe("dated allowances",()=>{
  it("uses union of actual dates, even out of order, including overlapping, nested and disjoint spans",()=>{
    assert.deepEqual(tripSpan([b,c,a]),{days:56,gaps:5,overlap:1})
    assert.deepEqual(tripSpan([a,{...a,id:"same"},b]),{days:41,gaps:0,overlap:17})
    assert.equal(sumLines(lines).total,448000)
    assert.deepEqual(lines,planAllowances([c,b,a],rates,new Map()))
    assert.equal(lines[0].dates![day],2)
    assert.equal(lines[1].dates![day],undefined)
    assert.equal(lines[2].dates!["2026-08-16"],undefined)
    assert.equal(tripLabel(a),"昆明 · 重庆 → 昆明")
    assert.equal(tripLabel(c),"曲靖")
    assert.match(tripLabel({...c,destination:"上海"}),/前往 上海/)
    assert.throws(()=>tripsFrom([{...c,origin:5}]),/出发地/)
  })

  it("applies exclusions, transfers and rate edits on a copy and never releases another request's half",()=>{
    const inputs=lines.map(lineInput)
    inputs[1].amount="100.00"
    inputs[1].note="高原地区"
    const name=rates[0].name
    const usage=new Map([[name,new Map([["2026-07-05",1],["2026-07-06",2]])]])
    const plan=calendarPlan(trips,inputs,inputs[0],usage)
    assert.throws(()=>assignDay(plan,"2026-07-05","a","a"),/额度/)
    assert.throws(()=>assignDay(plan,day,"a","c"),/范围/)
    assert.throws(()=>assignDay(plan,"2026-08-16","b"),/范围/)
    assert.throws(()=>setRange(plan,"2026-08-02","2026-08-01"),/范围/)
    setRange(plan,a.from,b.to)
    assignDay(plan,day,"a","b")
    assert.equal(inputs[0].dates![day],2)
    const split=applyCalendar(inputs,inputs[0],plan.chosen)
    const second=calendarPlan(trips,split,split[1],usage)
    setRange(second,"2026-08-01","2026-08-02",true)
    const next=applyCalendar(split,split[1],second.chosen)
    assert.equal(next.length,3)
    assert.equal(next[2],inputs[2])
    assert.equal(next[0].dates!["2026-07-05"],1)
    assert.equal(next[0].dates!["2026-07-06"],undefined)
    assert.equal(next[0].dates![day],1)
    assert.equal(next[1].dates![day],1)
    assert.equal(next[1].dates!["2026-08-02"],undefined)
    assert.equal(next[1].note,"高原地区")
    assert.equal(sumLines(next.map(parseLine)).allowance,14*8000+23.5*10000+15*8000)
    assignDay(plan,day,"b","b")
    assert.equal(next[0].dates![day],1)
    const moved=applyCalendar(inputs,inputs[0],plan.chosen)
    assert.equal(moved[1].dates![day],2)
    assert.equal(moved[0].dates![day],undefined)
  })

  it("supports transfer halves, excludes days and only offers unused halves of the same type, even between different claims",()=>{
    const half=structuredClone(draft)
    const [first,second]=half.lines
    assert.ok(first.kind==="allowance" && first.dates && second.kind==="allowance" && second.dates)
    first.dates[day]=1
    second.dates[day]=1
    second.dailyFen=10000
    delete second.dates["2026-07-21"]
    assert.equal(sumLines(half.lines).total,1550*80+2450*100+1500*80)
    const used=allowanceUsage([half])
    assert.deepEqual(remainingDates(b,rates[0].name,used),{"2026-07-21":2})
    assert.equal(units(remainingDates(b,"交通补贴",used)),52)
    assert.equal(units(remainingDates(b,rates[0].name,allowanceUsage([half],half.id))),52)
    assert.match(dateSummary(first.dates),/2026-07-19、2026-07-20（半天）/)
    delete second.dates[day]
    const rest=planAllowances(trips,rates,allowanceUsage([half]))
    assert.equal(sumLines(rest).total,12000)
    assert.deepEqual(rest[0].dates,{[day]:1})
    assert.doesNotThrow(()=>claimsFrom([half,{...draft,id:"more",lines:rest}],[]))
    assert.throws(()=>claimsFrom([half,{...draft,id:"more"}],[]),/重复申请/)
    for (const dates of [{"2026-06-20":1},{"2026-07-32":2},{[day]:3},{[day]:0},{}]) {
      assert.throws(()=>claimsFrom([{...draft,lines:[{...first,dates}]}],[]),/差补|日期|标准/)
    }
    assert.throws(()=>claimsFrom([{...draft,lines:[{...first,tripId:"missing"}]}],[]),/行程/)
    assert.throws(()=>claimsFrom([{...draft,lines:[{...first,halfDays:3}]}],[]),/行程/)
    assert.throws(()=>claimsFrom([{...draft,trips:[a,a]}],[]),/行程/)
  })
})

describe("merge, top up, file a supplement and settle",()=>{
  it("includes a split original exactly once, protects exclusions and leaves late costs pending until chosen",async()=>{
    const lib=new BookLibrary(new MemoryStorage())
    const repo=lib.repository((await lib.list())[0].id)
    for (const t of trips) await repo.changeTrip(t)
    const train=bill("train",a,13000,"shared"), ride=bill("ride",b,2800,"shared"), parking=bill("parking",b,2400)
    const skipped=bill("skip",a,1100)
    await repo.saveInvoiceBatch([entry(train),entry(ride)])
    await repo.saveBill(skipped)
    await repo.saveBill(parking)
    const load=async()=>{
      const bills=(await repo.loadBills()).value
      const reg=await repo.loadInvoiceIndex(), owners=indexClaims(reg.claims)
      const groups=invoiceGroups(bills,reg.value,{from:"",to:""})
      return {bills,reg,owners,groups,pending:{invoices:pendingByTrip(groups,owners.byInvoice),expenses:pendingExpenses(bills,owners.byExpense)}}
    }
    const start=await load()
    const one=pendingCosts([a],start.pending)
    assert.equal(one.outside.length,1)
    assert.equal(one.invoices.length,0)
    assert.equal(one.amountFen,1100)
    assert.deepEqual(relatedTrips([train,ride,train],new Map(trips.map(t=>[t.id,t]))),[a,b])
    const all=pendingCosts(trips,start.pending)
    assert.equal(all.invoices.length,1)
    assert.equal(all.amountFen,19300)
    const initial:Claim={...draft,invoiceIds:["shared"],lines:[...lines,expenseLine(parking,"停车")],requestedFen:466200,
      ignored:{invoiceIds:[],billIds:[skipped.id]}}
    await assert.rejects(repo.changeClaim({...initial,trips:[a],lines:[lines[0]]}),/其他行程/)
    await repo.changeClaim(initial)
    assert.equal(claimAdditions(initial,(await load()).pending).count,0)
    const late=bill("late",a,7000,"hotel")
    await repo.saveInvoiceBatch([entry(late)])
    const late2=bill("meal",b,1234)
    await repo.saveBill(late2)
    const delta=claimAdditions(initial,(await load()).pending)
    assert.equal(delta.count,2)
    assert.equal(delta.amountFen,8234)
    assert.deepEqual((await repo.loadInvoiceIndex()).claims,[initial])
    const submitted:Claim={...initial,ignored:undefined,state:"submitted",submittedOn:"2026-09-07",
      invoiceIds:["shared","hotel"],requestedFen:473200}
    await repo.changeClaim(submitted,initial)
    const saved=(await load()).reg.claims[0]
    await assert.rejects(repo.changeClaim({...saved,requestedFen:1},saved),/已固定/)
    await assert.rejects(repo.saveBill({...train,tripId:c.id},train),/报销单/)
    await assert.rejects(repo.saveBill({...parking,tripId:c.id},parking),/报销单/)
    await repo.changeTrip({...a,name:"更名",origin:"新地点",to:"2026-07-22"},a)
    const prior=await load()
    assert.equal(prior.reg.claims[0].trips[0].origin,"重庆")
    assert.deepEqual(sourceClaims([b,a],prior.owners.byTrip),[draft.id])
    assert.deepEqual(supplementTrips(trips,prior.pending),[a,b])
    assert.deepEqual(supplementTrips([b,c],prior.pending),[b])
    assert.deepEqual(supplementTrips([c],prior.pending),[c])
    assert.equal(planAllowances([b],rates,allowanceUsage(prior.reg.claims)).length,0)
    const extra:Claim={...draft,id:"more",supplementOf:[draft.id],invoiceIds:[],trips:[b],name:"补报",
      requestedFen:1234,lines:[expenseLine(late2,"迟来的支出")]}
    await repo.changeClaim(extra)
    await assert.rejects(repo.changeClaim(null,saved),/补报单/)
    const settled:Claim={...saved,state:"paid",paidFen:470001,allowancePaidFen:446001,recordIncome:true,paidOn:"2026-09-15"}
    await repo.changeClaim(settled,saved)
    const {bills,reg,owners}=await load()
    assert.equal(owners.byTrip.get(b.id)?.length,2)
    assert.equal(owners.supplements.get(draft.id)?.[0].id,"more")
    const linked=indexClaimBills(bills,owners).byClaim.get(draft.id)!
    const finance=accounting(bills,reg.value,reg.claims)
    const totals=tripTotals(settled,linked,finance.recovered)
    assert.deepEqual([...totals.values()].map(r=>[r.invoiceFen,r.expenseFen,r.allowanceFen]),[[20000,0,128000],[2800,2400,200000],[0,0,120000]])
    assert.equal([...totals.values()].reduce((n,r)=>n+r.paidFen,0),470001)
    assert.equal([...totals.values()].reduce((n,r)=>n+r.requestedFen,0),473200)
    const income=bills.filter(b=>b.claimId)
    assert.equal(income.length,3)
    assert.equal(income.reduce((n,b)=>n+b.amountFen,0),446001)
    const text=claimText(settled,claimReport(settled,linked,new Map()),totals)
    assert.match(text,/重庆 → 昆明/)
    assert.match(text,/覆盖 56 天/)
    assert.match(text,/200\.00\t0\.00\t1280\.00/)
    const archive=unzipLibrary(zipLibrary(await repo.readLibraryEntries()))
    const other=lib.repository((await lib.create("恢复")).changed.id)
    await other.restoreLibrary(archive)
    assert.deepEqual((await other.loadInvoiceIndex()).claims,reg.claims)
    assert.deepEqual((await other.loadBills()).value,bills)
    await other.changeClaim(saved,settled)
    assert.equal((await other.loadBills()).value.filter(b=>b.claimId).length,0)
  })
})
