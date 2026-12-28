import type { Finance } from "./accounting.ts"
import type { Bill } from "../model.ts"
import { addFen } from "../money/money.ts"
import type { BillSummary } from "./query.ts"

export type BillOrder = "" | "oldest" | "large" | "small"

export function sortBills(bills: readonly Bill[], order: BillOrder) {
  return [...bills].sort((a,b) => {
    const byDate = a.date.localeCompare(b.date)
    if (order === "oldest") return byDate
    if (order === "large") return b.amountFen - a.amountFen || -byDate
    if (order === "small") return a.amountFen - b.amountFen || -byDate
    return -byDate
  })
}

const dayMs = 86400000
const epoch = (date:string) => Date.parse(date + "T00:00:00Z") / dayMs
const iso = (n:number) => new Date(n * dayMs).toISOString().slice(0,10)
const year = (date:string) => Number(date.slice(0,4))
const month = (date:string) => year(date)*12 + Number(date.slice(5,7)) - 1
const monthLabel = (n:number) => Math.floor(n/12) + "-" + String(n%12+1).padStart(2,"0")

/** 防止跨月同一天被合并。短区间保留空白日，长区间限制柱数。 */
export function periodSeries(days: BillSummary["byDate"], from: string, to: string) {
  const start = from || days[0]?.date
  const end = to || days.at(-1)?.date
  if (!start || !end || start > end) return {unit:"日", data:[]}
  const length = epoch(end) - epoch(start) + 1
  const monthly = month(end) - month(start) < 24
  const unit = length <= 31 ? "日" : length <= 100 ? "周" : monthly ? "月" : "年"
  const scale = unit === "年" ? year : unit === "月" ? month : epoch
  const step = unit === "年" ? Math.ceil((year(end)-year(start)+1)/24) : unit === "周" ? 7 : 1
  const first = scale(start)
  const bucket = (date:string) => Math.floor((scale(date)-first)/step)
  const data = Array.from({length:bucket(end)+1}, (_,i) => {
    const n = first+i*step
    const last = Math.min(n+step-1,scale(end))
    const format = unit === "年" ? String : unit === "月" ? monthLabel : iso
    const label = format(n)
    const boundary = (x:number) => unit === "年" ? x+"-01-01" : unit === "月" ? monthLabel(x)+"-01" : iso(x)
    return {
      from:i===0 && from ? start : boundary(n),
      to: last===scale(end) && to ? end : iso(epoch(boundary(last+1))-1),
      label, title: n === last ? label : label + " 至 " + format(last),
      expenseFen:0, incomeFen:0,
    }
  })
  for (const day of days) {
    if (day.date < start || day.date > end) continue
    const group = data[bucket(day.date)]
    group.expenseFen = addFen(group.expenseFen,day.expenseFen)
    group.incomeFen = addFen(group.incomeFen,day.incomeFen)
  }
  return {unit: unit === "周" ? "7 天" : step > 1 ? step + " 年" : unit, data}
}

/** 每日汇总只决定时间轴。明细已按统计口径处理，分类后每个分段之和须等于对应柱高。 */
export function stackedSeries(days:BillSummary["byDate"],from:string,to:string,rows:readonly Bill[],finance:Finance,personal:boolean) {
  const series=periodSeries(days,from,to)
  const data=series.data.map(d=>({...d,expense:[0,0,0],income:[0,0,0]}))
  for (const b of rows) {
    const point=data.find(d=>b.date>=d.from && b.date<=d.to)
    if (!point) continue
    if (b.type==="income") {
      const index=b.refundOf ? 2 : b.claimId || b.categoryId==="allowance" ? 1 : 0
      point.income[index]=addFen(point.income[index],b.amountFen)
    } else {
      const paid=personal ? 0 : finance.recovered.get(b.id) ?? 0
      const state=finance.progress.get(b.id)?.state
      const index=state && state!=="paid" ? 1 : 0
      point.expense[index]=addFen(point.expense[index],b.amountFen-paid)
      point.expense[2]=addFen(point.expense[2],paid)
    }
  }
  return {unit:series.unit,data}
}
