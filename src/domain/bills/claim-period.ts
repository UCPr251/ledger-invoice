import type {Bill,Claim,ClaimPeriod,ClaimTrip,Trip} from "../model.ts"
import {nextDate,validDate} from "./dates.ts"

/** 所有已保存的分期单均预留区间，取最晚截止日，补报及单独选票不推进下一期。 */
export function periodEnds(claims:readonly Claim[],editing?:Claim) {
  const ends=new Map<string,string>()
  // 重开较早的一期时，后续报销单不能作为该期的「上期」。
  const starts=new Map(editing?.trips.map(t=>[t.id,t.period?.from]))
  for (const c of claims) {
    if (c.id===editing?.id || c.supplementOf?.length) continue
    for (const t of c.trips) {
      const before=starts.get(t.id)
      if (!t.period || before && t.period.to>=before) continue
      if (t.period.to>(ends.get(t.id) ?? "")) ends.set(t.id,t.period.to)
    }
  }
  return ends
}

export function nextPeriod(t:Trip,until?:string):ClaimPeriod|undefined {
  if (until && until>=t.to) return
  return {from:until && until>=t.from ? nextDate(until) : t.from,to:t.to}
}

export function periodError(trip:Trip,period:ClaimPeriod) {
  if (!period || !validDate(period.from) || !validDate(period.to)) return "请填写完整的报销起止日期"
  if (period.from>period.to) return "报销开始日期不能晚于截止日期"
  if (period.from<trip.from || period.to>trip.to) return "报销区间须在行程起止日期内"
  return ""
}

export function withPeriod(t:Trip,period:ClaimPeriod):ClaimTrip {
  const error=periodError(t,period)
  if (error) throw new Error(error)
  return {...t,period:{from:period.from,to:period.to}}
}

export function nextClaimTrip(t:Trip,ends:ReadonlyMap<string,string>):ClaimTrip {
  const period=nextPeriod(t,ends.get(t.id))
  return period ? withPeriod(t,period) : t
}

/** 草稿主动刷新行程时，分期边界只向内收缩。 */
export function refreshedTrip(before:ClaimTrip,latest:Trip):ClaimTrip {
  const was=before.period
  if (!was) return latest
  const from=was.from<latest.from?latest.from:was.from
  const to=was.to>latest.to?latest.to:was.to
  if (from>to) throw new Error("「"+latest.name+"」与原报销区间没有交集，请移除后重新选择")
  return withPeriod(latest,{from,to})
}

export function periodTrip(t:ClaimTrip):Trip {
  if (!t.period) return t
  const {period,...trip}=t
  return {...trip,from:period.from,to:period.to}
}

export function partialPeriod(t:ClaimTrip) {
  return !!t.period && (t.period.from!==t.from || t.period.to!==t.to)
}

export function periodText(t:ClaimTrip) {
  const range=t.period ?? t
  return range.from+" 至 "+range.to
}

export function inPeriod(trip:ClaimTrip|undefined,day:string) {
  return !!trip && (!trip.period || day>=trip.period.from && day<=trip.period.to)
}

export function inScope(scope:ReadonlyMap<string,ClaimTrip>,bill:Pick<Bill,"tripId"|"date">) {
  return inPeriod(scope.get(bill.tripId || ""),bill.date)
}
