import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { periodSeries, sortBills } from "../../src/domain/bills/period.ts"
import { monthRange, shiftMonth } from "../../src/domain/bills/dates.ts"
import type { Bill } from "../../src/domain/model.ts"

describe("shared month navigation and filter presets", () => {
  it("moves across December and January", () => {
    assert.equal(shiftMonth("2026-12", 1), "2027-01")
    assert.equal(shiftMonth("2027-01", -1), "2026-12")
  })

  it("includes the last day of short months", () => {
    assert.deepEqual(monthRange(shiftMonth("2024-03", -1)), { from: "2024-02-01", to: "2024-02-29" })
    assert.deepEqual(monthRange(shiftMonth("2025-01", 1)), { from: "2025-02-01", to: "2025-02-28" })
  })

  it("keeps the year within the date picker's range", () => {
    assert.equal(shiftMonth("1000-01", -1), "1000-01")
    assert.equal(shiftMonth("9999-12", 1), "9999-12")
  })
})

describe("bill list order and period charts", () => {
  it("orders globally and retains the latest date for amount ties without mutating the input", () => {
    const bills = [30,10,30,80].map((amountFen,i) => ({date:"2026-01-0"+(i+1),amountFen,id:String(i)} as Bill))
    assert.deepEqual(sortBills(bills,"large").map(b=>b.id),["3","2","0","1"])
    assert.deepEqual(sortBills(bills,"small").map(b=>b.id),["1","2","0","3"])
    assert.deepEqual(sortBills(bills,"").map(b=>b.id),["3","2","1","0"])
    assert.deepEqual(sortBills(bills,"oldest").map(b=>b.id),["0","1","2","3"])
    assert.equal(bills[0].id,"0")
  })

  it("pads days including leap day, clips the last week, and separates months and years",() => {
    const first = {date:"2024-02-28",expenseFen:10,incomeFen:90}
    const last = {...first,date:"2024-03-01"}
    const short = periodSeries([first,last],"","")
    assert.deepEqual(short.data.map(d=>d.expenseFen),[10,0,10])
    assert.equal(short.data[1].title,"2024-02-29")
    assert.equal(periodSeries([first],"","").data.length,1)
    const weeks = periodSeries([first,last],"2024-02-28","2024-03-31")
    assert.equal(weeks.data[0].from,"2024-02-28")
    assert.equal(weeks.data[0].to,"2024-03-05")
    assert.equal(weeks.data.at(-1)?.to,"2024-03-31")
    assert.equal(weeks.data[0].incomeFen,180)
    assert.equal(weeks.data.at(-1)?.title,"2024-03-27 至 2024-03-31")
    const months = periodSeries([first,last],"2023-12-01","2024-03-31")
    assert.equal(months.data[2].to,"2024-02-29")
    assert.deepEqual(months.data.map(d=>d.incomeFen),[0,0,90,90])
    const years = periodSeries([first,last],"1900-01-01","2099-12-31")
    assert.ok(years.data.length <= 24)
    assert.equal(years.data.reduce((n,d)=>n+d.incomeFen,0),180)
    assert.deepEqual(periodSeries([],"","").data,[])
  })
})
