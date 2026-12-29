import {computed,ref} from "vue"
import type {Bill,Claim,ClaimPeriod,ClaimTrip} from "@/domain/model.ts"
import type {InvoiceGroup} from "@/domain/invoices/register.ts"
import {expenseLine,lineInput,type LineInput} from "@/domain/bills/allowance.ts"
import {allowanceUsage,byDeparture,planAllowances} from "@/domain/bills/trip-days.ts"
import {inScope,partialPeriod,periodEnds,periodText,periodTrip,withPeriod} from "@/domain/bills/claim-period.ts"
import {resizeAllowances,type AllowanceHistory} from "@/domain/bills/allowance-calendar.ts"
import {pendingCosts,relatedTrips,type ClaimSelection} from "@/domain/bills/claim-costs.ts"
import {useLedger} from "./ledger.ts"

export interface ClaimEditorOptions {
  original?:Claim
  routes?:ClaimTrip[]
  invoiceIds?:string[]
  supplementOf?:string[]
  review?:boolean
}

export function useClaimDraft(props:ClaimEditorOptions) {
  const l=useLedger(), original=props.original
  const locked=original?.state==="submitted" || original?.state==="paid"
  const draft=ref<Claim>(original ? {...original,trips:[...original.trips],invoiceIds:[...original.invoiceIds]} : {
    id:crypto.randomUUID(),name:"",state:"draft",trips:[],invoiceIds:[],lines:[],
    requestedFen:0,paidFen:0,allowancePaidFen:0,recordIncome:false,paidOn:"",submittedOn:"",note:"",
  })
  const lines=ref<LineInput[]>(original?.lines.map(lineInput) ?? [])
  const ignoredInvoices=ref(new Set(original?.ignored?.invoiceIds))
  const ignoredBills=ref(new Set(original?.ignored?.billIds))
  const selectedIds=computed(()=>new Set(draft.value.invoiceIds))
  const selectedTrips=computed(()=>new Set(draft.value.trips.map(t=>t.id)))
  const selectedBare=computed(()=>new Set(lines.value.filter(r=>r.kind==="expense").map(r=>r.billId)))
  const invoices=computed(()=>new Map(l.groups.map(g=>[g.invoice.id,g])))
  const bills=computed(()=>new Map(l.bills.map(b=>[b.id,b])))
  const until=computed(()=>original ? periodEnds(l.claims,original) : l.claimIndex.until)
  const scope=computed(()=>new Map(draft.value.trips.map(t=>[t.id,t])))
  const usage=computed(()=>original ? allowanceUsage(l.claims,original.id) : l.usage)
  const selected=computed(()=>draft.value.invoiceIds.flatMap(id=>invoices.value.get(id) ?? []))
  const additions=computed(()=>pendingCosts(draft.value.trips,l.pending,{
    invoiceIds:[...draft.value.invoiceIds,...ignoredInvoices.value],
    billIds:[...selectedBare.value,...ignoredBills.value],
  }))
  const parents=computed(()=>{
    const ids=original?.supplementOf ?? props.supplementOf ?? []
    return ids.flatMap(id=>{
      const parent=l.claimIndex.byId.get(id)
      return parent?.trips.some(t=>selectedTrips.value.has(t.id)) ? [parent] : []
    })
  })
  function defaultName() {
    const routes=draft.value.trips
    const label=routes.slice(0,2).map(t=>t.name).join("、")+(routes.length>2?"等"+routes.length+"个行程":"")
    const end=routes.length===1 && partialPeriod(routes[0]) ? " · "+periodText(routes[0]) : ""
    return label ? label.slice(0,64)+(parents.value.length?"差旅费补报":"差旅费")+end : ""
  }
  let suggestedName=defaultName()
  function name() {
    if (draft.value.name && draft.value.name!==suggestedName) return
    draft.value.name=suggestedName=defaultName()
  }
  // 手选整票或其他行程支出只补充行程引用，绝不顺带勾上无关费用或差补。
  function link(rows:readonly Bill[]) {
    const added=relatedTrips(rows,l.tripMap,l.today).filter(t=>!selectedTrips.value.has(t.id))
    if (!added.length) return
    draft.value.trips=[...draft.value.trips,...added].sort(byDeparture)
    name()
    if (l.features.trips) l.notify("已关联 "+added.map(t=>t.name).join("、")+"，仅带入所选费用")
  }
  function invoice(group:InvoiceGroup,on:boolean) {
    const id=group.invoice.id
    if (on) {
      link(group.bills)
      heldInvoices.delete(id)
      if (!selectedIds.value.has(id)) draft.value.invoiceIds.push(id)
      ignoredInvoices.value.delete(id)
    } else {
      draft.value.invoiceIds=draft.value.invoiceIds.filter(i=>i!==id)
      ignoredInvoices.value.add(id)
    }
  }
  function bareLine(b:Bill) {
    return lineInput(expenseLine(b,l.categoryMap.get(b.categoryId)?.name || "未分类"))
  }
  function bare(b:Bill,on:boolean) {
    if (on) {
      link([b])
      heldBare.delete(b.id)
      if (!selectedBare.value.has(b.id)) lines.value.push(bareLine(b))
      ignoredBills.value.delete(b.id)
    } else {
      lines.value=lines.value.filter(r=>r.billId!==b.id)
      ignoredBills.value.add(b.id)
    }
  }
  function append(selection?:ClaimSelection) {
    const costs=additions.value
    const invoiceIds=new Set(selection?.invoiceIds), billIds=new Set(selection?.billIds)
    for (const g of costs.invoices) {
      if (!selection || invoiceIds.has(g.invoice.id)) draft.value.invoiceIds.push(g.invoice.id)
      else ignoredInvoices.value.add(g.invoice.id)
    }
    for (const b of costs.expenses) {
      if (!selection || billIds.has(b.id)) lines.value.push(bareLine(b))
      else ignoredBills.value.add(b.id)
    }
  }

  const seeded=new Set<string>()
  const heldInvoices=new Set<string>()
  const heldBare=new Map<string,LineInput>()
  const schedules=new Map<string,AllowanceHistory>()
  let automatic:string|undefined
  function signature() {
    return JSON.stringify(lines.value.filter(r=>r.kind==="allowance"))
  }
  // 原单占用的费用不在 pending 中。临时缩小再放宽区间时也要能还原，手动取消的除外。
  function syncCosts(changed:Set<string>) {
    const current=scope.value
    const outside=(b:Bill)=>!!b.tripId && (!current.has(b.tripId) || changed.has(b.tripId) && !inScope(current,b))
    const receipts=new Set(draft.value.invoiceIds)
    for (const g of selected.value) if (g.bills.some(outside)) {
      heldInvoices.add(g.invoice.id)
      receipts.delete(g.invoice.id)
    }
    for (const key of heldInvoices) {
      const g=invoices.value.get(key)
      if (g && !ignoredInvoices.value.has(key) && g.bills.every(b=>inScope(current,b))) {
        receipts.add(key)
        heldInvoices.delete(key)
      }
    }
    const rows=lines.value.filter(r=>{
      if (r.kind!=="expense") return !r.tripId || current.has(r.tripId)
      const b=bills.value.get(r.billId)
      if (!b || !outside(b)) return true
      heldBare.set(b.id,r)
      return false
    })
    for (const [key,r] of heldBare) {
      const b=bills.value.get(key)
      if (b && !ignoredBills.value.has(key) && inScope(current,b)) {
        rows.push(r)
        heldBare.delete(key)
      }
    }
    const pending=pendingCosts(draft.value.trips,l.pending,{
      invoiceIds:[...receipts,...ignoredInvoices.value],
      billIds:[...rows.map(r=>r.billId),...ignoredBills.value],
    })
    for (const g of pending.invoices) if (g.bills.some(b=>changed.has(b.tripId || ""))) receipts.add(g.invoice.id)
    for (const b of pending.expenses) if (changed.has(b.tripId || "")) rows.push(bareLine(b))
    draft.value.invoiceIds=[...receipts]
    lines.value=rows
  }

  // 未调整过的预填行按最终区间顺序分配转场日。用户调过的草稿只补新增行程、日期的空余额度。
  function changeTrips(routes:ClaimTrip[],initial=false) {
    const sorted=[...routes].sort(byDeparture)
    const previous=scope.value
    const added=new Set(sorted.filter(t=>!previous.has(t.id)).map(t=>t.id))
    const rebuild=automatic!==undefined && automatic===signature()
    draft.value.trips=sorted
    name()
    if (initial && props.invoiceIds) {
      draft.value.invoiceIds=[...props.invoiceIds]
      return
    }
    for (const id of previous.keys()) if (!scope.value.has(id)) {
      seeded.delete(id)
      schedules.delete(id)
    }
    const changed=new Set(added)
    for (const t of sorted) {
      const before=previous.get(t.id)
      if (!before) {
        if (t.period && !parents.value.length) seeded.add(t.id)
        continue
      }
      const oldRange=periodTrip(before), nextRange=periodTrip(t)
      if (oldRange.from===nextRange.from && oldRange.to===nextRange.to) continue
      // 选票入口只更新已选差补的日期范围，不能顺带选中新费用。
      if (t.period) changed.add(t.id)
      if (!rebuild) {
        const history=schedules.get(t.id) ?? new Map()
        lines.value=resizeAllowances(lines.value,before,t,usage.value,history)
        schedules.set(t.id,history)
      }
    }
    syncCosts(changed)
    if (rebuild) lines.value=lines.value.filter(r=>r.kind!=="allowance")
    const fresh=sorted.filter(t=>seeded.has(t.id) && (rebuild || added.has(t.id)))
    const rates=l.allowance.rates.filter(rate=>!lines.value.some(r=>r.kind==="allowance" && !r.tripId && r.name.trim()===rate.name))
    const extra=planAllowances(fresh,rates,usage.value,lines.value)
    lines.value.push(...extra.map(lineInput))
    automatic=rebuild || initial ? signature() : undefined
  }
  if (!original) changeTrips(props.routes ?? [],true)

  function changePeriod(id:string,range:ClaimPeriod) {
    if (locked || !scope.value.get(id)?.period) return
    changeTrips(draft.value.trips.map(t=>t.id===id ? withPeriod(t,range) : t))
  }

  // 日历明确确认延长截止日时，只扩大本期范围，保留现有费用和各段标准。
  function extendForAllowance(id:string,to:string) {
    const trip=scope.value.get(id)
    if (locked || !trip?.period || trip.to || to<=trip.period.to) return
    const extended=withPeriod(trip,{from:trip.period.from,to})
    draft.value.trips=draft.value.trips.map(t=>t.id===id ? extended : t)
    automatic=undefined
    name()
  }

  function metadata(result:Claim) {
    delete result.ignored
    if (result.state==="draft") {
      // 新建时只勾了部分费用，其余费用不能在第一次打开时被误报为刚到的新票。
      const remaining=!original ? additions.value : undefined
      const invoiceIds=[...ignoredInvoices.value,...remaining?.invoices.map(g=>g.invoice.id) ?? []]
      const billIds=[...ignoredBills.value,...remaining?.expenses.map(b=>b.id) ?? []]
      if (invoiceIds.length || billIds.length) result.ignored={invoiceIds,billIds}
    }
    if (parents.value.length) result.supplementOf=parents.value.map(p=>p.id)
    else delete result.supplementOf
    return result
  }
  return {draft,lines,selected,selectedIds,selectedTrips,selectedBare,bills,additions,parents,usage,locked,
    invoice,bare,append,changeTrips,changePeriod,extendForAllowance,scope,until,metadata}
}
