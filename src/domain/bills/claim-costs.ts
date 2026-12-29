import {inScope,nextClaimTrip,snapshotTrip} from "./claim-period.ts"
import type {Bill,Claim,ClaimTrip,Trip} from "../model.ts"
import type {InvoiceGroup} from "../invoices/register.ts"
import {addFen} from "../money/money.ts"

export interface PendingCosts {
  invoices:ReadonlyMap<string,InvoiceGroup[]>
  expenses:ReadonlyMap<string,Bill[]>
}

export interface ClaimSelection {
  invoiceIds:readonly string[]
  billIds:readonly string[]
}

export function invoiceTrips(group:InvoiceGroup) {
  return [...new Set(group.bills.map(b=>b.tripId || ""))]
}

/** 仅预选完整落在本次行程内的发票。跨范围的整票保留供手选，不能自动带入其他行程的支出。 */
export function pendingCosts(trips:readonly ClaimTrip[],pending:PendingCosts,skip?:ClaimSelection) {
  const scope=new Map(trips.map(t=>[t.id,t]))
  const seen=new Set(skip?.invoiceIds)
  const omitted=new Set(skip?.billIds)
  const invoices:InvoiceGroup[]=[], outside:InvoiceGroup[]=[], expenses:Bill[]=[]
  let amountFen=0
  for (const id of scope.keys()) {
    for (const group of pending.invoices.get(id) ?? []) {
      if (seen.has(group.invoice.id)) continue
      seen.add(group.invoice.id)
      if (!group.bills.some(b=>inScope(scope,b))) continue
      if (!group.bills.every(b=>inScope(scope,b))) {
        outside.push(group)
        continue
      }
      invoices.push(group)
      amountFen=addFen(amountFen,group.amountFen)
    }
    for (const bill of pending.expenses.get(id) ?? []) {
      if (omitted.has(bill.id) || !inScope(scope,bill)) continue
      expenses.push(bill)
      amountFen=addFen(amountFen,bill.amountFen)
    }
  }
  return {invoices,expenses,outside,amountFen,count:invoices.length+expenses.length}
}

export type Costs=ReturnType<typeof pendingCosts>

export function claimAdditions(claim:Claim,pending:PendingCosts) {
  return pendingCosts(claim.trips,pending,{
    invoiceIds:[...claim.invoiceIds,...claim.ignored?.invoiceIds ?? []],
    billIds:[...claim.lines.flatMap(r=>r.kind==="expense"?[r.billId]:[]),...claim.ignored?.billIds ?? []],
  })
}

/** 发票入口只带入勾选的整张票，行程从全部关联账单推断。 */
export function relatedTrips(rows:readonly Bill[],trips:ReadonlyMap<string,Trip>,today?:string) {
  const selected=new Map<string,ClaimTrip>()
  for (const bill of rows) {
    const trip=trips.get(bill.tripId ?? "")
    if (trip && !selected.has(trip.id)) selected.set(trip.id,snapshotTrip(trip,today))
  }
  return [...selected.values()]
}

export function describeCosts(costs:Costs) {
  return [costs.invoices.length ? costs.invoices.length+" 张发票" : "",
    costs.expenses.length ? costs.expenses.length+" 笔无票支出" : ""].filter(Boolean).join("、")
}

/** 从原单发起补报，仅预选有待申请费用的行程。无候选时保留原范围，便于补登支出。 */
export function supplementTrips(trips:readonly ClaimTrip[],pending:PendingCosts) {
  const costs=pendingCosts(trips,pending)
  const ids=new Set([...costs.expenses,...costs.invoices.flatMap(g=>g.bills)].map(b=>b.tripId))
  return ids.size ? trips.filter(t=>ids.has(t.id)) : [...trips]
}

/** 有下一期时按各自行程续报，只有已报到行程末尾才默认进入补报。 */
export function planClaimTrips(trips:readonly Trip[],index:{until:ReadonlyMap<string,string>,byTrip:ReadonlyMap<string,Claim[]>},today?:string) {
  const routes=trips.map(t=>nextClaimTrip(t,index.until,today))
  const fresh=routes.filter(t=>t.period)
  const supplementOf=fresh.length ? [] : sourceClaims(trips,index.byTrip)
  return {routes,fresh,supplementOf}
}

/** 补报始终指回最初的原单，避免多次补报形成链条。 */
export function sourceClaims(trips:readonly Trip[],byTrip:ReadonlyMap<string,Claim[]>) {
  const ids=new Set<string>()
  for (const t of trips) {
    for (const claim of byTrip.get(t.id) ?? []) {
      if (!claim.supplementOf?.length && (claim.state==="submitted" || claim.state==="paid")) ids.add(claim.id)
    }
  }
  return [...ids]
}
