import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Trip } from "../../src/domain/model.ts"
import { uniqueTripForDate } from "../../src/domain/bills/trip-days.ts"

const visit: Trip = {id:"a", name:"到场", from:"2026-12-29", to:"2027-01-01", note:""}
const stay: Trip = {id:"b", name:"驻场", from:"2027-01-01", note:""}
const today = "2027-02-03"

describe("unique trip for a bill date", () => {
  it("includes departure, return and single-day trips across calendar years", () => {
    for (const day of [visit.from, "2026-12-31", visit.to!]) {
      assert.equal(uniqueTripForDate([visit], day, today), visit)
    }
    const dayTrip = {...visit, to:visit.from}
    assert.equal(uniqueTripForDate([dayTrip], visit.from, today), dayTrip)
    assert.equal(uniqueTripForDate([visit], "2027-01-02", today), undefined)
  })

  it("does not guess on handover days, overlapping trips or missing dates", () => {
    for (const list of [[visit, stay], [stay, visit]]) {
      assert.equal(uniqueTripForDate(list, stay.from, today), undefined)
      assert.equal(uniqueTripForDate(list, "2026-12-30", today), visit)
      assert.equal(uniqueTripForDate(list, "2027-01-02", today), stay)
    }
    assert.equal(uniqueTripForDate([visit, {...stay, from:visit.from}], "2026-12-30", today), undefined)
    for (const day of ["", "2026-12-28", "2027-01-32", "2027-1-1"]) {
      assert.equal(uniqueTripForDate([visit, stay], day, today), undefined)
    }
    assert.equal(uniqueTripForDate([], today, today), undefined)
  })

  it("follows today's date for open trips without assuming future travel", () => {
    for (const trip of [stay, {...stay, to:""}]) {
      assert.equal(uniqueTripForDate([trip], today, today), trip)
      assert.equal(uniqueTripForDate([trip], "2027-02-04", today), undefined)
      assert.equal(uniqueTripForDate([trip], "2027-02-04", "2027-02-04"), trip)
      assert.equal(uniqueTripForDate([trip], trip.from, "2026-12-31"), undefined)
    }
  })
})
