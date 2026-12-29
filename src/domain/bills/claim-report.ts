import {periodText,periodTrip,tripDates} from "./claim-period.ts"
import type {Bill,Category,Claim,ClaimTrip} from "../model.ts"
import {addFen,formatFen} from "../money/money.ts"
import {uppercaseYuan} from "../money/uppercase.ts"
import {allowanceShares,lineAmount,sumLines} from "./allowance.ts"
import {byDeparture,dateSummary,halfDays,tripDays,tripRoute,tripSpan} from "./trip-days.ts"
import {distribute} from "../money/distribute.ts"

interface Section {
  id:string
  name:string
  icon:string
  amountFen:number
  entries:Map<string,number>
}
interface Item {
  bill:Bill
  name:string
  note:string
  receipt:number
}
interface Day {
  date:string
  amountFen:number
  items:Item[]
}

const priority=["intercity","local","hotel","car","travel","meal"]

// 分类树允许用户改名、添加子类。优先取最近的差旅分类，其他科目保留原分类。
function sectionOf(id:string,categories:ReadonlyMap<string,Category>) {
  const leaf=categories.get(id)
  let current=leaf
  const seen=new Set<string>()
  while (current && !seen.has(current.id)) {
    if (priority.includes(current.id)) return current
    seen.add(current.id)
    current=current.parentId ? categories.get(current.parentId) : undefined
  }
  return leaf
}

export interface TripTotal {
  id:string
  trip?:ClaimTrip
  invoiceFen:number
  expenseFen:number
  allowanceFen:number
  totalFen:number
  requestedFen:number
  paidFen:number
  bills:Bill[]
}

/** 一张票只归档一次，逐笔归集实际发生的支出。申请金额的调整按费用分摊，到账用实际回款分配。 */
export function tripTotals(claim:Claim,bills:readonly Bill[],recovered:ReadonlyMap<string,number>) {
  const groups=new Map<string,TripTotal>()
  function group(id="",trip?:ClaimTrip) {
    let current=groups.get(id)
    if (!current) {
      current={id,trip,invoiceFen:0,expenseFen:0,allowanceFen:0,totalFen:0,requestedFen:0,paidFen:0,bills:[]}
      groups.set(id,current)
    }
    return current
  }
  for (const t of [...claim.trips].sort(byDeparture)) group(t.id,t)
  const invoices=new Set(claim.invoiceIds)
  const expenses=new Set(claim.lines.flatMap(row=>row.kind==="expense"?[row.billId]:[]))
  for (const b of bills) {
    if (!invoices.has(b.invoiceId) && !expenses.has(b.id)) continue
    const row=group(b.tripId)
    const key=b.invoiceId?"invoiceFen":"expenseFen"
    row[key]=addFen(row[key],b.amountFen)
    row.paidFen=addFen(row.paidFen,recovered.get(b.id) ?? 0)
    row.bills.push(b)
  }
  for (const line of claim.lines) if (line.kind!=="expense") {
    const row=group(line.tripId)
    row.allowanceFen=addFen(row.allowanceFen,lineAmount(line))
  }
  for (const share of allowanceShares(claim)) {
    const row=group(share.id)
    row.paidFen=addFen(row.paidFen,share.amountFen)
  }
  const weights=[...groups.values()].map(row=>{
    row.totalFen=addFen(addFen(row.invoiceFen,row.expenseFen),row.allowanceFen)
    return {id:row.id,amountFen:row.totalFen}
  })
  if (weights.some(w=>w.amountFen)) {
    for (const r of distribute(weights,claim.requestedFen)) group(r.id).requestedFen=r.amountFen
  }
  return groups
}

/** 只统计本单所引用的整张票及无票项目，独立于行程、月份和发票页筛选。 */
export function claimReport(claim:Claim,bills:readonly Bill[],categories:ReadonlyMap<string,Category>) {
  const receipts=new Map(claim.invoiceIds.map((id,i)=>[id,{number:i+1,amountFen:0,count:0}]))
  const linked=new Map(claim.lines.flatMap(row=>row.kind==="expense" ? [[row.billId,row] as const] : []))
  const sections=new Map<string,Section>()
  const days=new Map<string,Day>()
  const lines=sumLines(claim.lines)
  let invoiceFen=0
  for (const bill of bills) {
    const receipt=receipts.get(bill.invoiceId)
    const expense=linked.get(bill.id)
    if (!receipt && !expense) continue
    if (receipt) {
      invoiceFen=addFen(invoiceFen,bill.amountFen)
      receipt.amountFen=addFen(receipt.amountFen,bill.amountFen)
      receipt.count++
    }
    const category=sectionOf(bill.categoryId,categories)
    const id=category?.id || ""
    const name=categories.get(bill.categoryId)?.name || expense?.name || "未分类"
    const section=sections.get(id) ?? {id,name:category?.name || "未分类",icon:category?.icon || "other",amountFen:0,entries:new Map<string,number>()}
    section.amountFen=addFen(section.amountFen,bill.amountFen)
    section.entries.set(name,addFen(section.entries.get(name) ?? 0,bill.amountFen))
    sections.set(id,section)
    const day=days.get(bill.date) ?? {date:bill.date,amountFen:0,items:[] as Item[]}
    day.amountFen=addFen(day.amountFen,bill.amountFen)
    day.items.push({bill,name,note:expense?.note || bill.remark,receipt:receipt?.number ?? 0})
    days.set(bill.date,day)
  }
  const rank=(s:Section)=>priority.includes(s.id) ? priority.indexOf(s.id) : priority.length
  const groups=[...sections.values()].sort((a,b)=>rank(a)-rank(b) || b.amountFen-a.amountFen)
  const daily=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date))
  const extras=claim.lines.filter(line=>line.kind!=="expense")
  const totalFen=addFen(invoiceFen,lines.total)
  const incomplete=[...receipts.values()].some(row=>!row.count)
  return {groups,daily,receipts,extras,invoiceFen,allowanceFen:lines.allowance,expenseFen:lines.expense,totalFen,incomplete}
}

export function lineFormula(row:Claim["lines"][number]) {
  return row.kind==="allowance" ? formatFen(row.dailyFen)+" 元/天 × "+halfDays(row)/2+" 天" : "一次性补贴"
}

/** 复制为制表符分列的纯文本，便于粘贴到报销表。 */
export function claimText(claim:Claim,report:ReturnType<typeof claimReport>,totals:ReadonlyMap<string,TripTotal>) {
  const rows:string[][]=[[claim.name]]
  const label=(id?:string)=>totals.get(id || "")?.trip?.name || "未关联行程"
  if (claim.trips.length) {
    const span=tripSpan(claim.trips)
    rows.push([claim.trips.length+" 个行程","覆盖 "+span.days+" 天","重叠 "+span.overlap+" 天","间隔 "+span.gaps+" 天"])
    rows.push(["行程","路线","本次报销区间","本期天数","完整行程","有票支出","无票支出","补贴","费用小计","申请分摊",...(claim.state==="paid"?["实际到账"]:[]),"项目或备注"])
    for (const row of totals.values()) {
      const t=row.trip
      rows.push([label(row.id),t?tripRoute(t):"",t?periodText(t):"",t?tripDays(periodTrip(t))+" 天":"",t?tripDates(t):"",
        ...[row.invoiceFen,row.expenseFen,row.allowanceFen,row.totalFen,row.requestedFen].map(formatFen),
        ...(claim.state==="paid"?[formatFen(row.paidFen)]:[]),t?.note || ""])
    }
    rows.push([])
  }
  rows.push(["发票",report.receipts.size+" 张",formatFen(report.invoiceFen)],["费用项目","金额（元）","说明"])
  for (const group of report.groups) {
    rows.push([group.name,formatFen(group.amountFen),breakdown(group)])
  }
  for (const row of report.extras) rows.push([row.name,formatFen(lineAmount(row)),lineFormula(row),
    row.tripId?label(row.tripId):"",row.kind==="allowance" && row.dates ? dateSummary(row.dates) : "",row.note])
  rows.push(["费用合计",formatFen(report.totalFen)],["申请金额",formatFen(claim.requestedFen),uppercaseYuan(claim.requestedFen)])
  if (claim.note) rows.push(["备注",claim.note])
  if (report.daily.length) rows.push([],["账单日期","类别","金额（元）","路线或备注","对应发票","行程"])
  for (const day of report.daily) for (const item of day.items) {
    rows.push([day.date,item.name,formatFen(item.bill.amountFen),item.note,item.receipt ? "#"+item.receipt : "无票",label(item.bill.tripId)])
  }
  return rows.map(row=>row.map(value=>value.replace(/[\t\r\n]+/g," ").replace(/^([=+@-])/,"'$1")).join("\t")).join("\n")
}

export function breakdown(group:Section) {
  if (group.entries.size===1 && group.entries.has(group.name)) return ""
  return [...group.entries].map(([name,amount])=>name+" "+formatFen(amount)).join(" · ")
}
