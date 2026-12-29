import type {AllowanceLine,AllowanceRate,Claim,ClaimTrip,DayUnits,Trip} from "../model.ts"
import {periodTrip,tripEnd} from "./claim-period.ts"
import {validDate} from "./dates.ts"

const dayMs=86400000

export function tripRoute(trip:Trip) {
  if (trip.origin && trip.destination) return trip.origin+" → "+trip.destination
  return trip.origin ? "从 "+trip.origin+" 出发" : trip.destination ? "前往 "+trip.destination : ""
}

export function tripLabel(trip:Trip) {
  return [trip.name,tripRoute(trip)].filter(Boolean).join(" · ")
}

/** 账单日须落在唯一一个行程内。转场当天或行程重叠时留给用户选择。 */
export function uniqueTripForDate(trips: readonly Trip[], date: string, today: string): Trip | undefined {
  if (!validDate(date)) return
  let match: Trip | undefined
  for (const trip of trips) {
    if (date < trip.from || date > tripEnd(trip, today)) continue
    if (match) return
    match = trip
  }
  return match
}

export function byDeparture(a:Trip,b:Trip) {
  return a.from.localeCompare(b.from) || (a.to || "9999-12-31").localeCompare(b.to || "9999-12-31") || a.id.localeCompare(b.id)
}

export function tripDays(trip:ClaimTrip,today?:string) {
  return Math.max(0,(Date.parse(tripEnd(trip,today))-Date.parse(trip.from))/dayMs+1)
}

/** 日历用 UTC 整日递增，跨时区、夏令时不改变日期。 */
export function* datesBetween(from:string,to:string) {
  const end=Date.parse(to)
  for (let day=Date.parse(from);day<=end;day+=dayMs) yield new Date(day).toISOString().slice(0,10)
}

/** 只合并实际覆盖的区间，跨月空档不计。 */
export function tripSpan(trips:readonly ClaimTrip[]) {
  let days=0, sum=0, end=-Infinity, gaps=0
  for (const t of trips.map(periodTrip).sort(byDeparture)) {
    const from=Date.parse(t.from), to=Date.parse(t.to)
    if (from>to) continue
    if (Number.isFinite(end) && from>end+dayMs) gaps+=(from-end)/dayMs-1
    days+=Math.max(0,(to-Math.max(from,end+dayMs))/dayMs+1)
    sum+=tripDays(t)
    end=Math.max(end,to)
  }
  return {days,overlap:sum-days,gaps}
}

export function units(dates:DayUnits) {
  return Object.values(dates).reduce<number>((n,count)=>n+count,0)
}

export function halfDays(line:AllowanceLine) {
  return line.dates ? units(line.dates) : line.halfDays
}

export function dateSummary(dates:DayUnits) {
  const ranges:{from:string,to:string,count:number}[]=[]
  for (const date of Object.keys(dates).sort()) {
    const last=ranges.at(-1)
    if (last && last.count===dates[date] && Date.parse(date)-Date.parse(last.to)===dayMs) last.to=date
    else ranges.push({from:date,to:date,count:dates[date]})
  }
  return ranges.map(r=>r.from+(r.to!==r.from?" 至 "+r.to:"")+(r.count===1?"（半天）":"")).join("、")
}

export type Usage=Map<string,Map<string,number>>

export function rateKey(name:string) {
  return name.trim().normalize("NFKC").toLowerCase()
}

/** 同一账本内按补贴名称和日期占用额度。草稿也占用，撤销或删掉该行后释放。 */
export function allowanceUsage(claims:readonly Claim[],exceptId?:string):Usage {
  const result:Usage=new Map()
  for (const claim of claims) {
    if (claim.id===exceptId) continue
    const trips=new Map(claim.trips.map(t=>[t.id,periodTrip(t)]))
    for (const line of claim.lines) {
      if (line.kind==="expense") continue
      if (line.kind==="bonus") {
        if (line.tripId!==undefined && !trips.has(line.tripId)) throw new Error("定额补贴的行程不在本单内")
        continue
      }
      if (!trips.size && line.tripId===undefined && line.dates===undefined) continue
      const trip=trips.get(line.tripId ?? "")
      if (!trip || line.halfDays!==undefined || !line.dates || typeof line.dates!=="object" ||
          Array.isArray(line.dates) || !Object.keys(line.dates).length) throw new Error("请为差补选择行程与日期")
      const key=rateKey(line.name)
      const dates=result.get(key) ?? new Map<string,number>()
      for (const [date,count] of Object.entries(line.dates)) {
        if ((count!==1 && count!==2) || !validDate(date) || date<trip.from || date>trip.to)
          throw new Error("差补日期或天数不在本次报销范围内，请核对「"+trip.name+"」")
        const next=(dates.get(date) ?? 0)+count
        if (next>2) throw new Error(date+" 的「"+line.name+"」重复申请，跨行程和报销单合计不能超过一天")
        dates.set(date,next)
      }
      result.set(key,dates)
    }
  }
  return result
}

export interface DatedInput {name:string,dates?:DayUnits}

export function occupiedDates(name:string,others:readonly DatedInput[]) {
  const key=rateKey(name)
  const taken=new Map<string,number>()
  for (const row of others) if (row.dates && rateKey(row.name)===key) {
    for (const [date,count] of Object.entries(row.dates)) taken.set(date,(taken.get(date) ?? 0)+count)
  }
  return taken
}

/** 仅计算可用余额，不改写已保存的草稿或用户调过的日期。 */
export function remainingDates(trip:ClaimTrip,name:string,used:Usage,others:readonly DatedInput[]=[]):DayUnits {
  return availableDays(periodTrip(trip),used.get(rateKey(name)),occupiedDates(name,others))
}

function availableDays(trip:Trip & {to:string},previous?:ReadonlyMap<string,number>,taken?:ReadonlyMap<string,number>) {
  const result:DayUnits={}
  for (const date of datesBetween(trip.from,trip.to)) {
    const left=2-(previous?.get(date) ?? 0)-(taken?.get(date) ?? 0)
    if (left===1 || left===2) result[date]=left
  }
  return result
}

/** 从先出发的行程开始分配。仅计选中的行程，不用整个出差跨度乘日标准。 */
export function planAllowances(trips:readonly ClaimTrip[],rates:readonly AllowanceRate[],used:Usage,keep:readonly DatedInput[]=[]):AllowanceLine[] {
  const lines:AllowanceLine[]=[]
  const occupied:Usage=new Map()
  function reserve(row:DatedInput) {
    if (!row.dates) return
    const key=rateKey(row.name)
    const dates=occupied.get(key) ?? new Map<string,number>()
    for (const [day,count] of Object.entries(row.dates)) dates.set(day,(dates.get(day) ?? 0)+count)
    occupied.set(key,dates)
  }
  keep.forEach(reserve)
  for (const t of trips.map(periodTrip).sort(byDeparture)) for (const rate of rates) {
    const key=rateKey(rate.name), taken=occupied.get(key), previous=used.get(key)
    const dates=availableDays(t,previous,taken)
    if (!Object.keys(dates).length) continue
    const line:AllowanceLine={kind:"allowance",name:rate.name,dailyFen:rate.dailyFen,note:"",tripId:t.id,dates}
    lines.push(line)
    reserve(line)
  }
  return lines
}
