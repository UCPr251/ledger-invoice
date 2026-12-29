import {periodTrip} from "./claim-period.ts"
import {validDate} from "./dates.ts"
import type {ClaimTrip,DayUnits,Trip} from "../model.ts"
import {byDeparture,datesBetween,occupiedDates,rateKey,remainingDates,units,type Usage} from "./trip-days.ts"
import type {LineInput} from "./allowance.ts"

/** 只编辑当前明细的副本。其余同名明细和其他报销单分别占用当天的额度。 */
export function calendarPlan(trips:readonly ClaimTrip[],lines:readonly LineInput[],row:LineInput,used:Usage) {
  const taken=occupiedDates(row.name,lines.filter(r=>r.key!==row.key))
  const existing=used.get(rateKey(row.name))
  const calendar=new Map<string,{trips:Trip[],left:number,other:number,reserved:number}>()
  const chosen=new Map<string,DayUnits>()
  const routes=trips.map(periodTrip).sort(byDeparture)
  const own=routes.find(t=>t.id===row.tripId)
  if (row.tripId && !own) throw new Error("差补所属行程已移除，请重新选择")
  for (const t of routes) {
    chosen.set(t.id,t.id===row.tripId ? {...row.dates} : {})
    const from=own && own.from>t.from ? own.from : t.from
    const to=own && own.to<t.to ? own.to : t.to
    for (const day of datesBetween(from,to)) {
      const other=taken.get(day) ?? 0, reserved=existing?.get(day) ?? 0
      const state=calendar.get(day) ?? {trips:[],left:Math.max(0,2-other-reserved),other,reserved}
      state.trips.push(t)
      calendar.set(day,state)
    }
  }
  if (!calendar.size) throw new Error("尚未到出发日，没有可选的差补日期")
  const plan={calendar,chosen,tripId:row.tripId}
  if (!own) {
    for (const [day,state] of calendar) if (state.left) chosen.get(state.trips[0].id)![day]=state.left===2?2:1
  }
  return plan
}

export type CalendarPlan=ReturnType<typeof calendarPlan>
export interface CalendarExtension {id:string,name:string,to:string,until:(end:string)=>CalendarPlan}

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
  if (!validDate(from) || !validDate(to) || from>to) throw new Error("请核对日期范围")
  if (!exclude && ![...plan.calendar].some(([day,state])=>day>=from && day<=to && state.left)) {
    throw new Error("这段时间没有可用的差补日期，请核对报销区间和已计日期")
  }
  for (const [day,state] of plan.calendar) {
    const inside=day>=from && day<=to
    if (!inside && exclude) continue
    const owner=inside && !exclude ? plan.tripId ?? state.trips[0].id : undefined
    assignDay(plan,day,state.left ? owner : undefined,state.left===2 ? owner : undefined)
  }
}

/** 新增只追加。编辑只替换选中的一行，转场日明确分给另一程的份额保留对方的标准。 */
export function applyCalendar(lines:readonly LineInput[],row:LineInput,chosen:ReadonlyMap<string,DayUnits>) {
  const result=[...lines]
  const index=result.findIndex(r=>r.key===row.key)
  const own=row.tripId ? chosen.get(row.tripId) : undefined
  if (index>=0) {
    if (own && units(own)) result[index]={...row,dates:{...own}}
    else result.splice(index,1)
  }
  let insertAt=index>=0 && !row.tripId ? index : result.length
  for (const [tripId,dates] of chosen) {
    if (tripId===row.tripId || !units(dates)) continue
    if (row.tripId) {
      const peers=result.filter(r=>r.kind==="allowance" && r.tripId===tripId && rateKey(r.name)===rateKey(row.name))
      if (peers.length===1) {
        const peer=peers[0], merged={...peer.dates}
        for (const [day,count] of Object.entries(dates)) {
          const sum=(merged[day] ?? 0)+count
          if (sum!==1 && sum!==2) throw new Error(day+" 的差补合计不能超过一天")
          merged[day]=sum
        }
        result[result.indexOf(peer)]={...peer,dates:merged}
        continue
      }
    }
    result.splice(insertAt++,0,{...row,key:Symbol(),tripId,dates:{...dates},days:""})
  }
  return result
}

/** 只在草稿中记住缩小区间时暂时移出的每段差补，包括半天和排除日。 */
export type AllowanceHistory=Map<symbol,{days:Map<string,number>,index:number,hidden?:LineInput}>

export function resizeAllowances(lines:readonly LineInput[],old:ClaimTrip,next:ClaimTrip,used:Usage,history:AllowanceHistory=new Map()) {
  const previous=periodTrip(old), current=periodTrip(next)
  const rows=[...lines]
  const own=(r:LineInput)=>r.kind==="allowance" && r.dates && r.tripId===next.id
  const visible=new Set(rows.filter(own).map(r=>r.key))
  for (const [key,state] of history) if (!visible.has(key)) {
    if (state.hidden) rows.splice(state.index,0,state.hidden)
    else history.delete(key)
  }

  const groups=new Map<string,LineInput[]>()
  for (const [index,row] of rows.entries()) {
    if (!own(row)) continue
    const key=rateKey(row.name)
    const group=groups.get(key) ?? []
    group.push(row)
    groups.set(key,group)
    const days=history.get(row.key)?.days ?? new Map<string,number>()
    for (const day of datesBetween(previous.from,previous.to)) days.set(day,row.dates![day] ?? 0)
    history.set(row.key,{days,index})
  }

  const others=rows.filter(r=>!own(r))
  for (const [name,group] of groups) {
    const available=remainingDates(current,name,used,others)
    const segments=group.map(row=>{
      const state=history.get(row.key)!
      const active=[...state.days].filter(([,n])=>n).map(([day])=>day).sort()
      return {row,state,first:active[0],last:active.at(-1),dates:{} as DayUnits}
    })
    // 全新日期向前沿用最早一段，向后沿用最后一段。曾经调整过的日期严格恢复各自的份额。
    const first=segments.reduce((a,b)=>b.first<a.first ? b : a)
    const last=segments.reduce((a,b)=>(b.last ?? "")>(a.last ?? "") ? b : a)
    for (const [day,left] of Object.entries(available)) {
      if (next.period && !segments.some(s=>s.state.days.has(day))) {
        const edge=day<previous.from ? first : last
        edge.dates[day]=left
        continue
      }
      let free:number=left
      for (const s of segments) {
        const count=Math.min(s.state.days.get(day) ?? 0,free)
        if (count===1 || count===2) s.dates[day]=count
        free-=count
      }
    }
    for (const {row,state,dates} of segments) {
      const updated={...row,dates}
      rows[state.index]=updated
      if (!Object.keys(dates).length) state.hidden=updated
    }
  }
  return rows.filter(row=>!row.dates || Object.keys(row.dates).length)
}
