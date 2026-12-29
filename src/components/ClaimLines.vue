<script setup lang="ts">
import {computed,ref} from "vue"
import {useLedger,money} from "@/app/ledger.ts"
import {lineInput,lineAmount,parseLine,type LineInput} from "@/domain/bills/allowance.ts"
import {dateSummary,planAllowances,rateKey,units,type Usage} from "@/domain/bills/trip-days.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {formatFen} from "@/domain/money/money.ts"
import {inScope} from "@/domain/bills/claim-period.ts"
import type {AllowanceRate,Bill,ClaimTrip} from "@/domain/model.ts"
import Glyph from "./Glyph.vue"
import LedgerSelect from "./LedgerSelect.vue"

const props=defineProps<{trips:ClaimTrip[],scope:ReadonlyMap<string,ClaimTrip>,claimId:string,usage:Usage,billMap:ReadonlyMap<string,Bill>}>()
const lines=defineModel<LineInput[]>({required:true})
const emit=defineEmits<{create:[],toggle:[Bill,boolean],adjust:[LineInput]}>()
const l=useLedger()
const expanded=ref(false), showOther=ref(false), personal=ref(false), query=ref("")
const checked=computed(()=>new Set(lines.value.filter(r=>r.kind==="expense").map(r=>r.billId)))
const tripOptions=computed(()=>Object.fromEntries(props.trips.map(t=>[t.id,t.name])))
const editable=ref(new Set<LineInput>())
function details(row:LineInput) {
  if (editable.value.has(row)) editable.value.delete(row)
  else editable.value.add(row)
}
const available=computed(()=>l.bills.filter(b=>{
  const linked=l.expenseClaims.get(b.id)
  if (b.type!=="expense" || b.invoiceId || b.needsInvoice || !b.amountFen || b.progress?.state==="paid" || (b.progress?.state==="submitted" && !linked) ||
      linked && linked.id!==props.claimId) return false
  const selected=checked.value.has(b.id)
  if (!selected && !personal.value && !b.progress) return false
  if (!selected && props.scope.size && !showOther.value && !inScope(props.scope,b)) return false
  return [b.date,label(b.categoryId),b.remark,l.tripOptions[b.tripId || ""],money(b.amountFen)].join(" ").includes(query.value.trim())
}))
function label(id:string) { return l.categoryMap.get(id)?.name || "未分类" }
function add(rate?:AllowanceRate) {
  const name=rate?.name || "差旅补贴"
  if (!props.trips.length) {
    lines.value.push({kind:"allowance",name,amount:rate?formatFen(rate.dailyFen):"",days:"1",note:"",billId:""})
    return
  }
  const existing=lines.value.find(r=>r.kind==="allowance" && rateKey(r.name)===rateKey(name))
  if (existing) { emit("adjust",existing); return }
  const next=planAllowances(props.trips,[rate ?? {name,dailyFen:0}],props.usage)
  if (!next.length) {l.notify("该补贴的日期已由其他报销单申请");return}
  for (const row of next) {
    const input=lineInput(row)
    if (!rate) {input.amount="";editable.value.add(input)}
    lines.value.push(input)
  }
}
function bonus() {
  lines.value.push({kind:"bonus",name:"",amount:"",billId:"",note:"",days:"",
    tripId:props.trips.length===1 ? props.trips[0].id : ""})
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
      <label v-if="trips.length && l.features.trips" class="check-line"><input type="checkbox" v-model="showOther">也显示报销区间或行程外的支出</label>
      <label class="check-line"><input type="checkbox" v-model="personal">也显示未标记报销的个人支出</label>
      <input v-model="query" type="search" placeholder="搜索日期、类别、金额或备注">
      <div class="claim-picker">
        <div v-for="b in available" :key="b.id" class="line">
          <label class="grow"><input type="checkbox" :checked="checked.has(b.id)" @change="emit('toggle',b,!checked.has(b.id))">
            <span>{{b.remark || label(b.categoryId)}}<small>{{b.date}} · {{label(b.categoryId)}} · {{l.tripOptions[b.tripId || ''] || '无行程'}} · {{b.progress?stages[b.progress.state]:'个人支出'}}</small></span>
          </label><b>{{money(b.amountFen)}}</b>
        </div>
        <small v-if="!available.length">没有符合条件的无票支出。待补票账单请先补票或取消标记。</small>
      </div>
    </template>
    <button class="drop" @click="emit('create')"><Glyph name="plus"/>新增无票支出</button>
    <div v-for="row in lines.filter(r=>r.kind==='expense')" :key="row.billId" class="line">
      <span class="grow">{{row.name}} · {{billMap.get(row.billId)?.date}}<small>{{[trips.length>1?tripOptions[billMap.get(row.billId)?.tripId || '']:'',row.note].filter(Boolean).join(' · ')}}</small></span>
      <b>{{subtotal(row)}}</b>
      <button class="bare square danger" :aria-label="'移除支出 '+row.name" @click="emit('toggle',billMap.get(row.billId)!,false)"><Glyph name="close"/></button>
    </div>
    <div class="line"><b>差补与其他补贴</b><small>无实际支出</small></div>
    <div v-for="row in lines.filter(r=>r.kind!=='expense')" :key="lines.indexOf(row)" class="cost-row stack">
      <div class="line">
        <div class="grow">
          <b>{{row.name || (row.kind==='allowance'?'差补':'其他补贴')}}</b>
          <small v-if="row.tripId">{{tripOptions[row.tripId]}}</small>
        </div>
        <strong>{{subtotal(row)}}</strong>
        <button v-if="row.dates" class="bare square" :aria-label="'编辑 '+row.name+' '+tripOptions[row.tripId!]" :aria-expanded="editable.has(row)" @click="details(row)"><Glyph name="edit"/></button>
        <button class="bare square danger" :aria-label="'移除费用 '+row.name" @click="lines.splice(lines.indexOf(row),1)"><Glyph name="trash"/></button>
      </div>
      <div v-if="row.dates" class="line schedule-info">
        <div class="grow">
          <b>¥{{row.amount || '待填'}}/天 × {{units(row.dates)/2}} 天</b>
          <small>{{dateSummary(row.dates)}}</small>
          <small v-if="row.note">{{row.note}}</small>
        </div>
        <button class="link" @click="emit('adjust',row)"><Glyph name="calendar"/>调整日期</button>
      </div>
      <template v-if="!row.dates || editable.has(row)">
        <div class="pair">
          <label class="field">费用名称<input v-model="row.name" maxlength="48" :placeholder="row.kind==='allowance'?'例如，伙食补贴':'例如，定额补助'"></label>
          <label class="field">{{row.kind==='bonus'?'金额（元）':'每日标准（元）'}}<input v-model="row.amount" inputmode="decimal" placeholder="0.00"></label>
        </div>
        <template v-if="row.kind==='allowance' && !row.dates">
          <button v-if="trips.length" @click="emit('adjust',row)">为手填的 {{row.days}} 天选择差补日期</button>
          <label v-else class="field">天数（可填半天）<input v-model="row.days" inputmode="decimal" placeholder="0.5"></label>
        </template>
        <div v-if="row.kind==='bonus' && trips.length && l.features.trips" class="field">所属行程
          <LedgerSelect :model-value="row.tripId || ''" @update:model-value="row.tripId=$event" label="补贴所属行程" placeholder="未关联行程" :options="tripOptions"/>
        </div>
        <input v-model="row.note" :aria-label="row.name+'备注'" placeholder="费用备注（选填）">
      </template>
    </div>
    <div class="cost-buttons">
      <button v-for="rate in l.allowance.rates" :key="rate.name" @click="add(rate)"><Glyph name="plus"/>{{rate.name}}</button>
      <button v-if="!l.allowance.rates.length" @click="add()"><Glyph name="plus"/>差补</button>
      <button @click="bonus"><Glyph name="plus"/>定额补贴</button>
    </div>
    <small v-if="trips.length">同名差补每天最多 1 天，已扣除其他单占用的日期。点击日历可调整转场日或排除休假。</small>
    <small v-else>差补可算半天，定额补贴按总额填写。实际垫付请在上方选择或新增账单。</small>
  </div>
</template>
