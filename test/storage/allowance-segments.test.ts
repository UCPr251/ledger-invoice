import assert from "node:assert/strict"
import {describe,it} from "node:test"
import type {Claim,ClaimTrip,Trip} from "../../src/domain/model.ts"
import {claimIncomes,defaultAllowance,lineInput,parseLine,sumLines,type LineInput} from "../../src/domain/bills/allowance.ts"
import {applyCalendar,assignDay,calendarPlan,resizeAllowances,setRange,type AllowanceHistory} from "../../src/domain/bills/allowance-calendar.ts"
import {nextClaimTrip,withPeriod} from "../../src/domain/bills/claim-period.ts"
import {claimReport,claimText,tripTotals} from "../../src/domain/bills/claim-report.ts"
import {allowanceUsage,planAllowances,units,type Usage} from "../../src/domain/bills/trip-days.ts"
import {draftProgress} from "../../src/domain/bills/workflow.ts"
import {BookLibrary} from "../../src/storage/books.ts"
import {MemoryStorage} from "../../src/storage/memory.ts"

const a:Trip={id:"a",name:"第一站",from:"2025-08-20",to:"2025-09-05",note:""}
const b:Trip={id:"b",name:"第二站",from:"2025-09-06",note:""}
const end="2025-12-31", change="2025-10-01"
const first=nextClaimTrip(a,new Map(),end), last=nextClaimTrip(b,new Map(),end)
const routes=[first,last]
const {rates}=defaultAllowance()
const rate=rates[0].name
function extra():LineInput {
  return {key:Symbol(),kind:"allowance",name:rate,days:"",amount:"80",note:"",billId:""}
}

function early() {
  const rows=planAllowances(routes,rates,new Map()).map(lineInput)
  rows[0].amount=rows[1].amount="60"
  rows[0].note="第一站试用期"
  rows[1].note="第二站试用期"
  const plan=calendarPlan(routes,rows,rows[1],new Map())
  setRange(plan,a.from,"2025-09-30")
  return applyCalendar(rows,rows[1],plan.chosen)
}
function full() {
  const rows=early(), row=extra()
  const plan=calendarPlan(routes,rows,row,new Map())
  setRange(plan,change,end)
  return applyCalendar(rows,row,plan.chosen)
}
function describeRows(rows:LineInput[]) {
  return rows.map(r=>[r.tripId,units(r.dates!)/2,r.amount,r.note])
}
function request(rows:LineInput[],trips:ClaimTrip[]=routes):Claim {
  const lines=rows.map(parseLine)
  return {...draftProgress(),id:"one",name:"分段差补",trips,invoiceIds:[],lines,
    requestedFen:sumLines(lines).total,recordIncome:false,paidFen:0,allowancePaidFen:0}
}

describe("multiple segments of one daily allowance",()=>{
  it("appends the new rate and preserves the two earlier lines, notes and date boundaries",()=>{
    const rows=early(), row=extra()
    assert.deepEqual(describeRows(rows),[["a",17,"60","第一站试用期"],["b",25,"60","第二站试用期"]])
    const plan=calendarPlan(routes,rows,row,new Map())
    assert.equal(plan.calendar.get("2025-09-30")!.left,0)
    assert.equal(units(plan.chosen.get(a.id)!),0)
    assert.equal(units(plan.chosen.get(b.id)!),184)
    setRange(plan,change,end)
    const next=applyCalendar(rows,row,plan.chosen)
    assert.equal(next[0],rows[0])
    assert.equal(next[1],rows[1])
    assert.deepEqual(describeRows(next).at(-1),["b",92,"80",""])
    assert.equal(new Set(next.map(r=>r.key)).size,3)
    assert.equal(next[2].dates![change],2)
    assert.equal(next[2].dates![end],2)
    assert.equal(request(next).requestedFen,988000)
    assert.equal(allowanceUsage([request(next)]).get(rate)?.size,134)
    assert.equal(rows.length,2)
  })

  it("keeps other segments and types untouched on reset, exclusion, removal and cancel",()=>{
    const rows=full()
    rows.push(lineInput({kind:"bonus",name:rate,note:"定额",amountFen:1000,tripId:"b"}))
    const edit=calendarPlan(routes,rows,rows[2],new Map())
    setRange(edit,a.from,end)
    assert.deepEqual(applyCalendar(rows,rows[2],edit.chosen),rows)
    setRange(edit,"2025-10-01","2025-10-07",true)
    assert.equal(units(rows[2].dates!),184)
    const next=applyCalendar(rows,rows[2],edit.chosen)
    assert.equal(units(next[2].dates!),170)
    for (const i of [0,1,3]) assert.equal(next[i],rows[i])
    setRange(edit,change,end,true)
    assert.deepEqual(applyCalendar(rows,rows[2],edit.chosen),[rows[0],rows[1],rows[3]])
    assert.equal(units(next[2].dates!),170)
    assert.equal(units(rows[2].dates!),184)
  })

  it("does not erase the current selection when the requested dates are invalid or entirely taken",()=>{
    const rows=full()
    const edit=calendarPlan(routes,rows,rows[1],new Map())
    for (const [from,to] of [[change,end],["2025-09-31",end],[end,a.from],[a.from,"2025-09-05"]]) {
      assert.throws(()=>setRange(edit,from,to))
      assert.equal(units(edit.chosen.get("b")!),50)
    }
    const fresh=calendarPlan(routes,rows,extra(),new Map())
    assert.ok([...fresh.chosen.values()].every(days=>units(days)===0))
    assert.throws(()=>setRange(fresh,a.from,end),/没有可用/)
  })

  it("reserves half days separately for current lines and other claims regardless of the daily rate",()=>{
    const rows=early()
    rows[1].dates![change]=1
    rows[1].name=" "+rate+" "
    const used:Usage=new Map([[rate,new Map([[change,1],["2025-10-02",1]])]])
    const row=extra()
    const plan=calendarPlan(routes,rows,row,used)
    assert.equal(plan.calendar.get(change)?.left,0)
    assert.equal(plan.calendar.get(change)?.other,1)
    assert.equal(plan.calendar.get(change)?.reserved,1)
    assert.throws(()=>assignDay(plan,change,b.id),/额度/)
    setRange(plan,"2025-09-29","2025-10-03")
    assert.deepEqual(plan.chosen.get(b.id),{"2025-10-02":1,"2025-10-03":2})
    const next=applyCalendar(rows,row,plan.chosen)
    assert.equal(next[1].dates![change],1)
    assert.equal(units(next[2].dates!),3)
    const different=calendarPlan(routes,rows,{...extra(),name:"市内交通"},used)
    assert.equal(different.calendar.get(change)?.left,2)
  })

  it("restores hidden segments, days off and half days after changing either boundary, even at one rate",()=>{
    const rows=full(), history:AllowanceHistory=new Map()
    rows[2].amount=rows[1].amount
    rows[2].note="转正"
    delete rows[2].dates!["2025-10-03"]
    rows[2].dates![change]=1
    rows[1].dates!["2025-09-30"]=1
    const earlyPart=withPeriod(last,{from:b.from,to:"2025-09-30"})
    const latePart=withPeriod(last,{from:change,to:end})
    const short=resizeAllowances(rows,last,earlyPart,new Map(),history)
    assert.deepEqual(short,rows.slice(0,2))
    const late=resizeAllowances(short,earlyPart,latePart,new Map(),history)
    assert.deepEqual(late,[rows[0],rows[2]])
    const restored=resizeAllowances(late,latePart,last,new Map(),history)
    assert.deepEqual(restored,rows)
    const again=resizeAllowances(restored.slice(0,2),last,earlyPart,new Map(),history)
    assert.deepEqual(resizeAllowances(again,earlyPart,last,new Map(),history),rows.slice(0,2))
  })

  it("adds new dates to the last rate in chronological order and respects other claims",()=>{
    const [one,two,three]=full()
    const longer=withPeriod(last,{from:b.from,to:"2026-01-02"})
    const used:Usage=new Map([[rate,new Map([["2026-01-01",1]])]])
    const next=resizeAllowances([one,three,two],last,longer,used)
    assert.equal(units(next[2].dates!),50)
    assert.equal(units(next[1].dates!),187)
    assert.equal(next[1].dates!["2026-01-01"],1)
    assert.equal(next[1].dates!["2026-01-02"],2)
  })

  it("round-trips all segments through storage, reports, settlement and per-trip income",async()=>{
    const lib=new BookLibrary(new MemoryStorage())
    const repo=lib.repository((await lib.list())[0].id)
    await repo.changeTrip(a)
    await repo.changeTrip(b)
    const claim=request(full())
    await repo.changeClaim(claim)
    const stored=JSON.parse(JSON.stringify((await repo.loadInvoiceIndex()).claims[0])) as Claim
    assert.deepEqual(stored,claim)
    assert.ok(stored.lines.every(line=>!("key" in line)))
    const report=claimReport(stored,[],new Map())
    const totals=tripTotals(stored,[],new Map())
    assert.equal(report.extras.length,3)
    const text=claimText(stored,report,totals)
    for (const formula of ["60.00 元/天 × 17 天","60.00 元/天 × 25 天","80.00 元/天 × 92 天"]) assert.ok(text.includes(formula))
    const paid:Claim={...stored,state:"paid",submittedOn:end,paidOn:end,paidFen:988000,allowancePaidFen:988000,recordIncome:true}
    await repo.changeClaim(paid,stored)
    assert.deepEqual(claimIncomes(paid).map(b=>[b.tripId,b.amountFen]),[["a",102000],["b",886000]])
    const conflict=full()
    conflict[1].dates![change]=1
    assert.throws(()=>allowanceUsage([request(conflict)]),/重复申请/)
  })
})
