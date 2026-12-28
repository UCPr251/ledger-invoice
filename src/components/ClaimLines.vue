<script setup lang="ts">
import {computed,ref} from "vue"
import {useLedger,money} from "@/app/ledger.ts"
import {expenseLine,lineInput,lineAmount,parseLine,type LineInput} from "@/domain/bills/allowance.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {formatFen} from "@/domain/money/money.ts"
import type {AllowanceRate,Bill} from "@/domain/model.ts"
import Glyph from "./Glyph.vue"

const props=defineProps<{tripId:string,days:number,claimId:string}>()
const lines=defineModel<LineInput[]>({required:true})
const emit=defineEmits<{create:[]}>()
const l=useLedger()
const expanded=ref(false), showOther=ref(false), personal=ref(false), query=ref("")
const checked=computed(()=>new Set(lines.value.filter(r=>r.kind==="expense").map(r=>r.billId)))
const billMap=computed(()=>new Map(l.bills.map(b=>[b.id,b])))
const available=computed(()=>l.bills.filter(b=>{
  const linked=l.expenseClaims.get(b.id)
  if (b.type!=="expense" || b.invoiceId || b.needsInvoice || !b.amountFen || b.progress?.state==="paid" ||
      linked && linked.id!==props.claimId) return false
  const selected=checked.value.has(b.id)
  if (!selected && !personal.value && !b.progress) return false
  if (!selected && props.tripId && !showOther.value && b.tripId!==props.tripId) return false
  return [b.date,label(b.categoryId),b.remark,l.tripOptions[b.tripId || ""],money(b.amountFen)].join(" ").includes(query.value.trim())
}))
function label(id:string) { return l.categoryMap.get(id)?.name || "未分类" }
function toggle(b:Bill) {
  const at=lines.value.findIndex(r=>r.billId===b.id)
  if (at>=0) lines.value.splice(at,1)
  else lines.value.push(lineInput(expenseLine(b,label(b.categoryId))))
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
    <div class="line"><b>无票支出 · 已选 {{checked.size}} 笔</b>
      <button class="link" :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起':'选择账单'}}<Glyph name="down"/></button>
    </div>
    <template v-if="expanded">
      <label v-if="tripId" class="check-line"><input type="checkbox" v-model="showOther">也显示行程外的支出</label>
      <label class="check-line"><input type="checkbox" v-model="personal">也显示未标记报销的个人支出</label>
      <input v-model="query" type="search" placeholder="搜索日期、类别、金额或备注">
      <div class="claim-picker">
        <div v-for="b in available" :key="b.id" class="line">
          <label class="grow"><input type="checkbox" :checked="checked.has(b.id)" @change="toggle(b)">
            <span>{{b.remark || label(b.categoryId)}}<small>{{b.date}} · {{label(b.categoryId)}} · {{l.tripOptions[b.tripId || ''] || '无行程'}} · {{b.progress?stages[b.progress.state]:'个人支出'}}</small></span>
          </label><b>{{money(b.amountFen)}}</b>
        </div>
        <small v-if="!available.length">没有符合条件的无票支出。待补票账单请先补票或取消标记。</small>
      </div>
    </template>
    <button class="drop" @click="emit('create')"><Glyph name="plus"/>新增无票支出</button>
    <div v-for="row in lines.filter(r=>r.kind==='expense')" :key="row.billId" class="line">
      <span class="grow">{{row.name}} · {{billMap.get(row.billId)?.date}}<small v-if="row.note"> {{row.note}}</small></span>
      <b>{{subtotal(row)}}</b>
      <button class="bare square danger" :aria-label="'移除支出 '+row.name" @click="lines.splice(lines.indexOf(row),1)"><Glyph name="close"/></button>
    </div>
    <div class="line"><b>差补与其他补贴</b><small>无实际支出</small></div>
    <div v-for="row in lines.filter(r=>r.kind!=='expense')" :key="lines.indexOf(row)" class="cost-row stack">
      <div class="line">
        <b>{{row.kind==='allowance'?'差补':'其他补贴'}}</b>
        <strong class="grow">{{subtotal(row)}}</strong>
        <button class="bare square danger" :aria-label="'移除费用 '+row.name" @click="lines.splice(lines.indexOf(row),1)"><Glyph name="trash"/></button>
      </div>
      <div :class="row.kind==='bonus'?'pair':'field'">
        <label class="field">费用名称<input v-model="row.name" maxlength="48" :placeholder="row.kind==='allowance'?'例如，伙食补贴':'例如，定额补助'"></label>
        <label v-if="row.kind==='bonus'" class="field">金额（元）<input v-model="row.amount" inputmode="decimal" placeholder="0.00"></label>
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
      <button @click="lines.push({kind:'bonus',name:'',amount:'',billId:'',note:'',days:''})"><Glyph name="plus"/>定额补贴</button>
    </div>
    <small>差补可算半天，定额补贴按总额填写。实际垫付请在上方选择或新增账单。</small>
  </div>
</template>
