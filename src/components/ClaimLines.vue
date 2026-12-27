<script setup lang="ts">
import {computed} from "vue"
import {useLedger,money} from "@/app/ledger.ts"
import {lineAmount,parseLine,type LineInput} from "@/domain/bills/allowance.ts"
import {formatFen} from "@/domain/money/money.ts"
import type {AllowanceRate} from "@/domain/model.ts"
import LedgerSelect from "./LedgerSelect.vue"
import Glyph from "./Glyph.vue"

const props=defineProps<{tripId:string,days:number,claimId:string}>()
const lines=defineModel<LineInput[]>({required:true})
const l=useLedger()
const available=computed(()=>l.bills.filter(b=>{
  const linked=l.expenseClaims.get(b.id)
  return b.type==="expense" && !b.invoiceId && !b.needsInvoice && b.amountFen>0 &&
    (!linked || linked.id===props.claimId) && !lines.value.some(r=>r.billId===b.id) &&
    (!props.tripId || !b.tripId || b.tripId===props.tripId)
}))
function label(id:string) { return l.categoryMap.get(id)?.name || "未分类" }
const options=computed(()=>Object.fromEntries(available.value.map(b=>[b.id,
  [b.date,label(b.categoryId),money(b.amountFen),b.remark].filter(Boolean).join(" · ")])))
function link(id:string) {
  const b=available.value.find(b=>b.id===id)
  if (!b) return
  lines.value.push({kind:"expense",name:label(b.categoryId),amount:formatFen(b.amountFen),days:"",note:b.remark,billId:id})
}
function add(rate?:AllowanceRate) {
  lines.value.push({kind:"allowance",name:rate?.name || "差旅补贴",amount:rate?formatFen(rate.dailyFen):"",days:String(props.days),note:"",billId:""})
}
function subtotal(row:LineInput) {
  try { return money(lineAmount(parseLine(row))) } catch {return "待填写"}
}
</script>
<template>
  <div class="cost-items stack">
    <div class="line"><b>无票费用</b><small>{{ lines.length }} 项</small></div>
    <div v-for="(row,i) in lines" :key="i" class="cost-row stack">
      <div class="line">
        <b>{{row.kind==='allowance'?'差补':row.billId?'已记支出 · '+l.bills.find(b=>b.id===row.billId)?.date:'其他垫付'}}</b>
        <strong class="grow">{{subtotal(row)}}</strong>
        <button class="bare square danger" :aria-label="'移除费用 '+row.name" @click="lines.splice(i,1)"><Glyph name="trash"/></button>
      </div>
      <div :class="row.kind==='expense'?'pair':'field'">
        <label class="field">费用名称<input v-model="row.name" maxlength="48" :placeholder="row.kind==='allowance'?'例如，伙食补贴':'例如，停车费'"></label>
        <label v-if="row.kind==='expense'" class="field">金额（元）<input v-model="row.amount" :readonly="!!row.billId" inputmode="decimal" placeholder="0.00"></label>
      </div>
      <div v-if="row.kind==='allowance'" class="pair">
        <label class="field">每日标准（元）<input v-model="row.amount" inputmode="decimal" placeholder="0.00"></label>
        <label class="field">天数（可填半天）<input v-model="row.days" inputmode="decimal" placeholder="0.5"></label>
      </div>
      <input v-model="row.note" :aria-label="row.name+'备注'" placeholder="费用备注（选填）">
    </div>
    <div class="cost-buttons">
      <button v-for="rate in l.allowance.rates" :key="rate.name" @click="add(rate)"><Glyph name="plus"/>{{rate.name}}</button>
      <button v-if="!l.allowance.rates.length" @click="add()"><Glyph name="plus"/>差补</button>
      <button @click="lines.push({kind:'expense',name:'',amount:'',billId:'',note:'',days:''})"><Glyph name="plus"/>其他费用</button>
    </div>
    <LedgerSelect v-if="available.length" model-value="" label="关联无票支出" placeholder="关联已记的无票支出" :options="options" @update:model-value="link"/>
    <small>差补按半天计算。其他费用只计入报销单，已记账的支出直接关联即可。待补票账单请先补票或取消标记。</small>
  </div>
</template>
