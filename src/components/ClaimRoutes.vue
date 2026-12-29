<script setup lang="ts">
import {computed,ref} from "vue"
import {money,useLedger} from "@/app/ledger.ts"
import {inScope,periodText,tripDates} from "@/domain/bills/claim-period.ts"
import type {Bill,ClaimPeriod,ClaimTrip} from "@/domain/model.ts"
import type {InvoiceGroup} from "@/domain/invoices/register.ts"
import type {InvoiceIndexRow} from "@/storage/normalize.ts"
import {addFen} from "@/domain/money/money.ts"
import {lineAmount,parseLine,type LineInput} from "@/domain/bills/allowance.ts"
import {tripLabel,units} from "@/domain/bills/trip-days.ts"
import ClaimPeriodFields from "./ClaimPeriodFields.vue"
import Glyph from "./Glyph.vue"

const props=defineProps<{
  trips:ClaimTrip[],scope:ReadonlyMap<string,ClaimTrip>,until:ReadonlyMap<string,string>,supplement:boolean,
  lines:LineInput[],options:InvoiceGroup[],selectedIds:Set<string>,selectedBare:Set<string>,locked:boolean,claimId:string
}>()
const emit=defineEmits<{invoice:[InvoiceGroup,boolean],bare:[Bill,boolean],preview:[InvoiceIndexRow],period:[string,ClaimPeriod],error:[string,string]}>()
const l=useLedger()
const open=ref(new Set<string>())
function toggle(id:string) {
  if (open.value.has(id)) open.value.delete(id)
  else open.value.add(id)
}
interface Expense {bill:Bill,receipt?:InvoiceGroup,on:boolean,blocked:boolean}

const reviews=computed(()=>{
  const result=new Map(props.trips.map(trip=>[trip.id,{
    trip,dates:routeDates(trip),change:changedReturn(trip),
    expenses:[] as Expense[],extras:[] as LineInput[],amount:0,missing:0,incomplete:false,
  }]))
  if (!result.size) return result
  const receipts=new Map(props.options.map(g=>[g.invoice.id,g]))
  const outside=new Set(props.options.filter(g=>g.bills.some(b=>!inScope(props.scope,b))).map(g=>g.invoice.id))
  for (const b of l.bills) {
    const row=result.get(b.tripId || "")
    if (!row || b.type!=="expense") continue
    const on=b.invoiceId ? props.selectedIds.has(b.invoiceId) : props.selectedBare.has(b.id)
    if (!on && !inScope(props.scope,b)) continue
    if (b.needsInvoice) {row.missing++; continue}
    const receipt=receipts.get(b.invoiceId)
    const owner=l.expenseClaims.get(b.id)
    const bareAvailable=owner ? owner.id===props.claimId : b.progress?.state==="draft"
    if (!on && (props.locked || (b.invoiceId ? !receipt : !bareAvailable))) continue
    row.expenses.push({bill:b,receipt,on,blocked:!on && outside.has(b.invoiceId)})
    if (on) row.amount=addFen(row.amount,b.amountFen)
  }
  for (const line of props.lines) {
    const row=result.get(line.tripId || "")
    if (!row || line.kind==="expense") continue
    row.extras.push(line)
    try { row.amount=addFen(row.amount,lineAmount(parseLine(line))) }
    catch { row.incomplete=true }
  }
  return result
})
function routeDates(trip:ClaimTrip) {
  if (trip.to || props.locked || props.supplement || l.tripMap.get(trip.id)?.to) return tripDates(trip)
  return trip.from+" 出发 · 进行中"
}
function changedReturn(trip:ClaimTrip) {
  const live=l.tripMap.get(trip.id)
  if (props.locked || !live || (live.to || "")===(trip.to || "")) return ""
  return live.to ? "行程返回日已改为 "+live.to : "行程已改为进行中"
}
function subtotal(line:LineInput) {
  try {return money(lineAmount(parseLine(line)))} catch {return "待填写"}
}
</script>
<template>
  <div v-for="row in reviews.values()" :key="row.trip.id" class="route-review">
    <button class="scope-trip" :aria-expanded="open.has(row.trip.id)" @click="toggle(row.trip.id)">
      <span class="grow">
        <b>{{tripLabel(row.trip)}}</b>
        <small>{{row.dates}}{{row.missing?' · 待补票 '+row.missing+' 笔':''}}</small>
        <small v-if="row.trip.period && (locked || supplement || trips.length>1)">本期 {{periodText(row.trip)}}</small>
      </span>
      <strong>{{row.incomplete?'待核对':money(row.amount)}}</strong>
      <Glyph name="down"/>
    </button>
    <small v-if="row.change" class="warn">{{row.change}}，本单仍保留原日期。可在「调整行程」勾选「更新已修改的行程信息」。</small>
    <ClaimPeriodFields v-if="row.trip.period && !locked && !supplement" v-show="trips.length===1 || open.has(row.trip.id)"
      :trip="row.trip" :until="until.get(row.trip.id)" :multiple="trips.length>1"
      @apply="(id,p)=>emit('period',id,p)" @error="(id,error)=>emit('error',id,error)"/>
    <div v-if="open.has(row.trip.id)" class="route-expenses">
      <div v-for="{bill,receipt,on,blocked} in row.expenses" :key="bill.id" class="line">
        <label class="grow">
          <input v-if="!locked" type="checkbox" :disabled="blocked" :checked="on" :aria-label="'计入 '+(bill.remark || bill.date)"
            @change="receipt?emit('invoice',receipt,!on):emit('bare',bill,!on)">
          <span>{{bill.remark || l.categoryMap.get(bill.categoryId)?.name || '未分类'}}
            <small>{{bill.date}} · {{!inScope(scope,bill)?'区间外 · ':''}}{{blocked?'跨范围整票，请在发票区核对':receipt && receipt.bills.length>1?'整票联动 · '+money(receipt.amountFen):receipt?'有票':'无票'}}</small>
          </span>
        </label>
        <b :class="{omitted:!on}">{{money(bill.amountFen)}}</b>
        <button v-if="receipt" class="bare square" :aria-label="'预览 '+receipt.invoice.fileName" @click="emit('preview',receipt.invoice)"><Glyph name="file"/></button>
      </div>
      <div v-for="(line,i) in row.extras" :key="i" class="line">
        <span class="grow">{{line.name}}<small v-if="line.dates">{{units(line.dates)/2}} 天 × ¥{{line.amount}}/天</small></span>
        <b>{{subtotal(line)}}</b>
      </div>
      <small v-if="!row.expenses.length && !row.extras.length">本次没有已选费用。</small>
    </div>
  </div>
</template>
