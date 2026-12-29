import {computed,ref} from "vue"
import type {Bill,Claim,Trip} from "@/domain/model.ts"
import type {InvoiceGroup} from "@/domain/invoices/register.ts"
import {expenseLine,lineInput,type LineInput} from "@/domain/bills/allowance.ts"
import {allowanceUsage,byDeparture,planAllowances} from "@/domain/bills/trip-days.ts"
import {pendingCosts,relatedTrips,sourceClaims,type ClaimSelection} from "@/domain/bills/claim-costs.ts"
import {useLedger} from "./ledger.ts"

export interface ClaimEditorOptions {
  original?:Claim
  tripIds?:string[]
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
  const usage=computed(()=>original ? allowanceUsage(l.claims,original.id) : l.usage)
  const selected=computed(()=>draft.value.invoiceIds.flatMap(id=>invoices.value.get(id) ?? []))
  const additions=computed(()=>pendingCosts(draft.value.trips,l.pending,{
    invoiceIds:[...draft.value.invoiceIds,...ignoredInvoices.value],
    billIds:[...selectedBare.value,...ignoredBills.value],
  }))
  const parents=computed(()=>{
    const ids=original ? original.supplementOf ?? [] : props.supplementOf?.length ? props.supplementOf
      : props.invoiceIds ? [] : sourceClaims(draft.value.trips,l.claimIndex.byTrip)
    return ids.flatMap(id=>{
      const parent=l.claimIndex.byId.get(id)
      return parent?.trips.some(t=>selectedTrips.value.has(t.id)) ? [parent] : []
    })
  })
  let suggestedName=""
  function name() {
    const d=draft.value, scope=d.trips
    if (d.name && d.name!==suggestedName) return
    const label=scope.slice(0,2).map(t=>t.name).join("、")+(scope.length>2?"等"+scope.length+"个行程":"")
    suggestedName=label ? label.slice(0,88)+(parents.value.length?"差旅费补报":"差旅费") : ""
    d.name=suggestedName
  }
  // 手选整票或其他行程支出只补充行程引用，绝不顺带勾上无关费用或差补。
  function link(rows:readonly Bill[]) {
    const added=relatedTrips(rows,l.tripMap).filter(t=>!selectedTrips.value.has(t.id))
    if (!added.length) return
    draft.value.trips=[...draft.value.trips,...added].sort(byDeparture)
    name()
    if (l.features.trips) l.notify("已关联 "+added.map(t=>t.name).join("、")+"，仅带入所选费用")
  }
  function invoice(group:InvoiceGroup,on:boolean) {
    const id=group.invoice.id
    if (on) {
      link(group.bills)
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
  let automatic:string|undefined
  function signature() {
    return JSON.stringify(lines.value.filter(r=>r.kind==="allowance"))
  }
  // 未调整过的预填行按最终行程顺序分配转场日。手调过的草稿只补新增行程的空余日期。
  function changeTrips(routes:Trip[],initial=false) {
    const sorted=[...routes].sort(byDeparture)
    const ids=new Set(sorted.map(t=>t.id))
    const added=new Set(sorted.filter(t=>!selectedTrips.value.has(t.id)).map(t=>t.id))
    const rebuild=automatic!==undefined && automatic===signature()
    const dropped=(id?:string)=>!!id && !ids.has(id)
    const droppedReceipts=new Set(selected.value.filter(g=>g.bills.some(b=>dropped(b.tripId))).map(g=>g.invoice.id))
    draft.value.invoiceIds=draft.value.invoiceIds.filter(id=>!droppedReceipts.has(id))
    lines.value=lines.value.filter(r=>!dropped(r.kind==="expense"?bills.value.get(r.billId)?.tripId:r.tripId))
    const current=new Map(sorted.map(t=>[t.id,t]))
    lines.value=lines.value.filter(row=>{
      const t=current.get(row.tripId ?? "")
      if (!t || !row.dates) return true
      for (const day of Object.keys(row.dates)) if (day<t.from || day>t.to) delete row.dates[day]
      return Object.keys(row.dates).length>0
    })
    draft.value.trips=sorted
    name()
    if (initial && props.invoiceIds) {
      draft.value.invoiceIds=[...props.invoiceIds]
      return
    }
    for (const id of seeded) if (!ids.has(id)) seeded.delete(id)
    for (const id of added) if (!parents.value.some(c=>c.trips.some(r=>r.id===id))) seeded.add(id)
    if (rebuild) lines.value=lines.value.filter(r=>r.kind!=="allowance")
    const fresh=sorted.filter(t=>seeded.has(t.id) && (rebuild || added.has(t.id)))
    const rates=l.allowance.rates.filter(rate=>!lines.value.some(r=>r.kind==="allowance" && !r.tripId && r.name.trim()===rate.name))
    const extra=planAllowances(fresh,rates,usage.value,lines.value)
    lines.value.push(...extra.map(lineInput))
    automatic=rebuild || initial ? signature() : undefined
    const costs=additions.value
    for (const g of costs.invoices) if (g.bills.some(b=>added.has(b.tripId || ""))) draft.value.invoiceIds.push(g.invoice.id)
    for (const b of costs.expenses) if (added.has(b.tripId || "")) lines.value.push(bareLine(b))
  }
  if (!original) changeTrips((props.tripIds ?? []).flatMap(id=>l.tripMap.get(id) ?? []),true)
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
    invoice,bare,append,changeTrips,metadata}
}
