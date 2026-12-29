import type {Bill,Claim,ClaimPeriod,ClaimTrip,Trip} from "../model.ts"
import {localToday,nextDate,validDate} from "./dates.ts"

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

/** 未返程的行程以本机当天为界，报销单则使用保存时的快照日。 */
export function tripEnd(t:ClaimTrip,today?:string) {
  return t.to || t.asOf || today || localToday()
}

export function snapshotTrip(t:ClaimTrip,today?:string):ClaimTrip {
  return t.to || t.asOf ? t : {...t,asOf:today || localToday()}
}

export function nextPeriod(t:Trip,until?:string,today?:string):ClaimPeriod|undefined {
  const to=t.to || today || localToday()
  if (t.from>to || until && until>=to) return
  return {from:until && until>=t.from ? nextDate(until) : t.from,to}
}

export function periodError(trip:Trip,period:ClaimPeriod) {
  if (!period || !validDate(period.from) || !validDate(period.to)) return "请填写完整的报销起止日期"
  if (period.from>period.to) return "报销开始日期不能晚于截止日期"
  if (period.from<trip.from || trip.to && period.to>trip.to) return "报销区间须在行程起止日期内"
  return ""
}

export function withPeriod(t:ClaimTrip,period:ClaimPeriod,today?:string):ClaimTrip {
  const error=periodError(t,period)
  if (error) throw new Error(error)
  return {...snapshotTrip(t,today),period:{from:period.from,to:period.to}}
}

export function nextClaimTrip(t:Trip,ends:ReadonlyMap<string,string>,today?:string):ClaimTrip {
  const snapshot=snapshotTrip(t,today)
  const period=nextPeriod(t,ends.get(t.id),snapshot.asOf)
  return period ? withPeriod(snapshot,period) : snapshot
}

/** 草稿主动刷新行程时，分期边界只向内收缩。 */
export function refreshedTrip(before:ClaimTrip,latest:Trip,today?:string):ClaimTrip {
  const was=before.period
  if (!was) return snapshotTrip(latest,today)
  const from=was.from<latest.from?latest.from:was.from
  const to=latest.to && was.to>latest.to?latest.to:was.to
  if (from>to) throw new Error("「"+latest.name+"」与原报销区间没有交集，请移除后重新选择")
  return withPeriod(latest,{from,to},today)
}

export function periodTrip(t:ClaimTrip):Trip & {to:string} {
  const {period,asOf,...trip}=t
  return {...trip,from:period?.from ?? t.from,to:period?.to ?? tripEnd(t)}
}

export function partialPeriod(t:ClaimTrip) {
  return !!t.period && (t.period.from!==t.from || t.period.to!==t.to)
}

export function periodText(t:ClaimTrip) {
  const range=periodTrip(t)
  return range.from>range.to ? range.from+" 计划出发" : range.from+" 至 "+range.to
}

export function tripDates(t:ClaimTrip) {
  if (t.to) return t.from+" 至 "+t.to
  if (t.asOf && t.from>t.asOf) return t.from+" 计划出发"
  return t.asOf ? t.from+" 出发 · 建单时未返程" : t.from+" 出发 · 进行中"
}

export function inPeriod(trip:ClaimTrip|undefined,day:string) {
  if (!trip) return false
  if (trip.period) return day>=trip.period.from && day<=trip.period.to
  return !!trip.to || day>=trip.from && day<=tripEnd(trip)
}

export function inScope(scope:ReadonlyMap<string,ClaimTrip>,bill:Pick<Bill,"tripId"|"date">) {
  return inPeriod(scope.get(bill.tripId || ""),bill.date)
}
