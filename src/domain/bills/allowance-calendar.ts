import type {DayUnits,Trip} from "../model.ts"
import {byDeparture,datesBetween,rateKey,units,type Usage} from "./trip-days.ts"
import type {LineInput} from "./allowance.ts"

/** 日历修改在副本中进行，确认后才替换同名补贴，不改其他类型或原始标准。 */
export function calendarPlan(trips:readonly Trip[],lines:readonly LineInput[],name:string,used:Usage) {
  const key=rateKey(name)
  const rows=lines.filter(r=>r.kind==="allowance" && rateKey(r.name)===key)
  const calendar=new Map<string,{trips:Trip[],left:number}>()
  const chosen=new Map<string,DayUnits>()
  const existing=used.get(key)
  for (const t of [...trips].sort(byDeparture)) {
    const own=rows.filter(r=>r.tripId===t.id)
    if (own.length>1) throw new Error(t.name+" 有多条同名差补，请先区分名称或合并")
    chosen.set(t.id,{...own[0]?.dates})
    for (const day of datesBetween(t.from,t.to)) {
      const state=calendar.get(day) ?? {trips:[],left:2-(existing?.get(day) ?? 0)}
      state.trips.push(t)
      calendar.set(day,state)
    }
  }
  return {calendar,chosen}
}

export type CalendarPlan=ReturnType<typeof calendarPlan>

export function assignDay(plan:CalendarPlan,day:string,first?:string,second?:string) {
  const state=plan.calendar.get(day)
  if (!state || Number(!!first)+Number(!!second)>state.left ||
    [first,second].some(id=>id && !state.trips.some(t=>t.id===id))) throw new Error("超出当天可申请的额度或行程范围")
  for (const t of state.trips) {
    const dates=plan.chosen.get(t.id)!
    if (first===t.id && second===t.id) dates[day]=2
    else if (first===t.id || second===t.id) dates[day]=1
    else delete dates[day]
  }
}

export function setRange(plan:CalendarPlan,from:string,to:string,exclude=false) {
  if (!from || !to || from>to) throw new Error("请核对日期范围")
  for (const [day,state] of plan.calendar) {
    const inside=day>=from && day<=to
    if (!inside && exclude) continue
    const owner=inside && !exclude ? state.trips[0].id : undefined
    assignDay(plan,day,state.left ? owner : undefined,state.left===2 ? owner : undefined)
  }
}

export function applyCalendar(lines:readonly LineInput[],example:LineInput,chosen:Map<string,DayUnits>) {
  const match=(row:LineInput)=>row.kind==="allowance" && rateKey(row.name)===rateKey(example.name)
  const result=lines.filter(r=>!match(r))
  const rows=lines.filter(match)
  for (const [tripId,dates] of chosen) {
    if (!units(dates)) continue
    const row=rows.find(r=>r.tripId===tripId) ?? (!example.tripId && !result.some(match) ? example : undefined)
    result.push({...example, note:"",...row,tripId,dates:{...dates},days:""})
  }
  return result
}
