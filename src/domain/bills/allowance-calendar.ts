import {periodTrip} from "./claim-period.ts"
import type {ClaimTrip,DayUnits,Trip} from "../model.ts"
import {byDeparture,datesBetween,rateKey,remainingDates,units,type Usage} from "./trip-days.ts"
import type {LineInput} from "./allowance.ts"

/** 日历修改在副本中进行，确认后才替换同名补贴，不改其他类型或原始标准。 */
export function calendarPlan(trips:readonly ClaimTrip[],lines:readonly LineInput[],name:string,used:Usage) {
  const key=rateKey(name)
  const rows=lines.filter(r=>r.kind==="allowance" && rateKey(r.name)===key)
  const calendar=new Map<string,{trips:Trip[],left:number}>()
  const chosen=new Map<string,DayUnits>()
  const existing=used.get(key)
  for (const t of trips.map(periodTrip).sort(byDeparture)) {
    const own=rows.filter(r=>r.tripId===t.id)
    if (own.length>1) throw new Error(t.name+" 有多条同名差补，请先区分名称或合并")
    chosen.set(t.id,{...own[0]?.dates})
    for (const day of datesBetween(t.from,t.to)) {
      const state=calendar.get(day) ?? {trips:[],left:2-(existing?.get(day) ?? 0)}
      state.trips.push(t)
      calendar.set(day,state)
    }
  }
  if (!calendar.size) throw new Error("尚未到出发日，没有可选的差补日期")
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

/** 仅在本次编辑内记住移出区间的半天、休假和暂时整行移出的差补。 */
export type AllowanceHistory=Map<string,{days:Map<string,number>,hidden?:LineInput}>

export function resizeAllowances(lines:readonly LineInput[],old:ClaimTrip,next:ClaimTrip,used:Usage,history:AllowanceHistory=new Map()) {
  const previous=periodTrip(old), current=periodTrip(next)
  const rows=[...lines]
  const own=(r:LineInput)=>r.kind==="allowance" && r.dates && r.tripId===next.id
  const names=new Set(rows.filter(own).map(r=>rateKey(r.name)))
  for (const [key,state] of history) if (!names.has(key)) {
    if (state.hidden) rows.push(state.hidden)
    else history.delete(key) // 用户已主动移除或更名
  }
  for (const [i,line] of rows.entries()) {
    if (!own(line)) continue
    const key=rateKey(line.name)
    const days=history.get(key)?.days ?? new Map<string,number>()
    for (const day of datesBetween(previous.from,previous.to)) days.set(day,line.dates![day] ?? 0)
    const dates:DayUnits={}
    const available=remainingDates(current,line.name,used,rows.filter(r=>r!==line))
    for (const [day,left] of Object.entries(available)) {
      const count=Math.min(days.get(day) ?? (next.period ? 2 : 0),left)
      if (count===1 || count===2) dates[day]=count
    }
    rows[i]={...line,dates}
    history.set(key,{days,hidden:Object.keys(dates).length?undefined:rows[i]})
  }
  return rows.filter(row=>!row.dates || Object.keys(row.dates).length)
}
