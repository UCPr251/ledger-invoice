<script setup lang="ts">
import {computed,ref,shallowRef} from "vue"
import {message,money,useLedger} from "@/app/ledger.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {localToday} from "@/domain/bills/dates.ts"
import {addFen} from "@/domain/money/money.ts"
import {tripDefaults,tripDays,sumLines} from "@/domain/bills/allowance.ts"
import {expenseTotal} from "@/domain/bills/accounting.ts"
import {sumGroups} from "@/domain/invoices/register.ts"
import type {Trip} from "@/domain/model.ts"
import Sheet from "@/components/Sheet.vue"
import DateField from "@/components/DateField.vue"
import Glyph from "@/components/Glyph.vue"

const l=useLedger()
const draft=ref<Trip>(), original=shallowRef<Trip>()
const error=ref(""), busy=ref(false), deleting=ref(false)
const search=ref("")
const previews=computed(()=>{
  return Object.fromEntries(l.trips.map(t=>{
    const {invoices,lines}=tripDefaults(t,l.allowance,l.claimIndex.byTrip,l.pendingInvoices)
    const allowance=sumLines(lines).allowance
    const claims=l.claimIndex.byTrip.get(t.id) ?? []
    return [t.id,{allowance,total:addFen(addFen(sumGroups(invoices),allowance),expenseTotal(l.pendingBare.get(t.id) ?? [])),claims}]
  }))
})
const totals=computed(()=>{
  const stats=new Map(l.trips.map(t=>[t.id,{trip:t,count:0,expense:0,income:0,missing:0,files:new Set<string>()}]))
  for (const b of l.visibleBills) {
    const row=stats.get(b.tripId || "")
    if (!row) continue
    row.count++
    row[b.type]=addFen(row[b.type],b.amountFen-(l.basis==="personal" ? l.finance.recovered.get(b.id) ?? 0 : 0))
    if (b.invoiceId) row.files.add(b.invoiceId)
    else if (b.needsInvoice) row.missing++
  }
  return [...stats.values()].sort((a,b)=>b.trip.from.localeCompare(a.trip.from))
})
const rows=computed(()=>totals.value.filter(r=>(!l.tripId || r.trip.id===l.tripId) && (r.trip.name+" "+r.trip.note).includes(search.value.trim())))
function edit(trip?:Trip) {
  error.value=""
  deleting.value=false
  original.value=trip
  draft.value=trip ? {...trip} : {id:crypto.randomUUID(),name:"",from:localToday(),to:localToday(),note:""}
}
async function save() {
  if (busy.value || !draft.value) return
  busy.value=true
  try {
    const t=draft.value
    await l.repo.changeTrip(deleting.value ? null : {...t,name:t.name.trim(),note:t.note.trim()},original.value)
    draft.value=undefined
    await l.refreshLocal()
    l.notify(deleting.value ? "已删除行程" : "已保存行程")
  } catch(e) { error.value=message(e) }
  finally {busy.value=false}
}
</script>
<template>
  <div class="line"><h1>出差行程</h1><button class="primary" @click="edit()"><Glyph name="plus"/>新建行程</button></div>
  <button v-if="l.tripId" class="link" @click="l.tripId='';search=''"><Glyph name="left"/>全部行程</button>
  <label v-else-if="l.trips.length" class="search route-search"><Glyph name="search"/><input v-model="search" type="search" placeholder="搜索行程或项目" aria-label="搜索行程"></label>
  <div v-if="!rows.length" class="card empty"><Glyph name="trips"/>{{ search ? '没有符合条件的行程' : '创建行程后，记账或批量挂票时可把费用归入同一次出差。' }}</div>
  <div class="work-cards">
    <article v-for="r in rows" :key="r.trip.id" class="card stack">
      <header class="line"><div class="grow"><h2>{{ r.trip.name }}</h2><small>{{ r.trip.from }} 至 {{ r.trip.to }} · {{tripDays(r.trip)}} 天</small></div>
        <button class="bare square" :aria-label="'编辑'+r.trip.name" @click="edit(r.trip)"><Glyph name="edit"/></button>
      </header>
      <small v-if="r.trip.note">{{ r.trip.note }}</small>
      <div class="work-figures">
        <div>{{l.basis==='personal'?'个人支出':'支出'}}<b>{{ money(r.expense) }}</b></div><div>收入<b class="income">{{ money(r.income) }}</b></div>
        <template v-if="l.claiming && (previews[r.trip.id].total || !previews[r.trip.id].claims.length)">
          <div>待申请差补<b>{{money(previews[r.trip.id].allowance)}}</b></div>
          <div>预计报销含差补<b>{{money(previews[r.trip.id].total)}}</b></div>
        </template>
      </div>
      <div v-if="l.claiming" class="trip-claims">
        <small v-if="previews[r.trip.id].claims.length">关联报销单 · {{previews[r.trip.id].claims.length}} 单</small>
        <button v-for="c in previews[r.trip.id].claims" :key="c.id" class="link" @click="l.showClaim(c.id)">
          <Glyph name="claims"/><span>{{c.name}}</span><b>{{money(c.state==='paid'?c.paidFen:c.requestedFen)}}</b>
          <span class="tag" :class="{paid:c.state==='paid'}">{{stages[c.state]}}</span> <Glyph name="right"/>
        </button>
        <button @click="l.claimEditor={tripId:r.trip.id}"><Glyph name="plus"/>生成报销单</button>
      </div>
      <div class="line work-links">
        <button class="link" @click="l.navigate('bills',false,'all',r.trip.id)">账单 {{ r.count }} 笔<Glyph name="right"/></button>
        <button v-if="l.features.invoices" class="link" @click="l.navigate('invoices',false,'all',r.trip.id)">发票 {{ r.files.size }} 张 · 导出</button>
        <span v-if="l.matching && r.missing" class="tag">待补票 {{ r.missing }}</span>
        <button @click="l.navigate('bills',false,'all',r.trip.id); l.edit()">记一笔</button>
      </div>
    </article>
  </div>
  <Sheet v-if="draft" :title="deleting?'删除行程':original?'编辑行程':'新建行程'" :busy="busy" @close="draft=undefined">
    <p v-if="deleting">确定删除「{{draft.name}}」？仍有关联账单或报销单时无法删除。</p>
    <template v-else>
      <label class="field">行程名称<input v-model="draft.name" autofocus placeholder="例如，重庆项目验收" maxlength="64"></label>
      <div class="pair"><label class="field">出发日<DateField v-model="draft.from" label="出发日"/></label>
        <label class="field">返回日<DateField v-model="draft.to" label="返回日"/></label></div>
      <label class="field">项目或备注<input v-model="draft.note" placeholder="选填"></label>
      <small>账单关联行程后，可按行程管理账单、发票和报销单。</small>
    </template>
    <template #footer>
      <p v-if="error" class="error">{{ error }}</p>
      <button v-if="original && !deleting" class="bare danger" :disabled="busy" @click="deleting=true">删除</button>
      <button :disabled="busy" @click="deleting?deleting=false:draft=undefined">取消</button>
      <button class="primary" :disabled="busy || !draft.name.trim()" @click="save">{{ deleting?'确认删除':'保存行程' }}</button>
    </template>
  </Sheet>
</template>
