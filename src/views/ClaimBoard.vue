<script setup lang="ts">
import {computed,onMounted,ref} from "vue"
import {money,useLedger} from "@/app/ledger.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {sumLines} from "@/domain/bills/allowance.ts"
import {addFen} from "@/domain/money/money.ts"
import LedgerSelect from "@/components/LedgerSelect.vue"
import Glyph from "@/components/Glyph.vue"

const props=defineProps<{initial:string[]}>()
const emit=defineEmits<{clear:[]}>()
const l=useLedger()
const state=ref("")
const records=computed(()=>l.claims.filter(c=>!state.value || c.state===state.value))
const outstanding=computed(()=>l.claims.filter(c=>c.state==="submitted").reduce((n,c)=>addFen(n,c.requestedFen),0))
onMounted(()=>{
  if (props.initial.length) {
    l.claimEditor={invoiceIds:[...props.initial],tripId:l.tripId}
    emit("clear")
  }
})
</script>
<template>
  <div class="line claim-top">
    <LedgerSelect v-model="state" label="报销进度" placeholder="全部进度" :options="stages"/>
    <button class="primary" @click="l.claimEditor={tripId:l.tripId}"><Glyph name="plus"/>新建报销单</button>
  </div>
  <div class="hint">已提交待到账 {{money(outstanding)}} · 仅实收差补可记为收入，垫付费用不计收入。</div>
  <div v-if="!records.length" class="card empty"><Glyph name="bills"/>暂无报销单，可一并申报差补和垫付款，也可以只报无票费用。</div>
  <div class="work-cards">
    <article v-for="c in records" :key="c.id" class="card stack">
      <header class="line">
        <div class="grow"><h2>{{c.name}}</h2><small>{{ c.invoiceIds.length }} 张发票 · {{c.lines.length}} 项无票费用 {{ c.submittedOn ? '· '+c.submittedOn+' 提交' : '' }} {{ c.paidOn ? '· '+c.paidOn+' 到账' : '' }}</small></div>
        <span class="tag" :class="{paid:c.state==='paid'}">{{stages[c.state]}}</span>
      </header>
      <div class="work-figures">
        <div>申请金额<b>{{money(c.requestedFen)}}</b></div>
        <div>实际到账<b class="income">{{c.state==='paid'?money(c.paidFen):'—'}}</b></div>
      </div>
      <small v-if="l.features.trips && c.tripId">{{l.tripOptions[c.tripId]}}</small>
      <small v-if="sumLines(c.lines).allowance">差补 {{money(sumLines(c.lines).allowance)}}<template v-if="c.state==='paid'"> · 实收 {{money(c.allowancePaidFen)}}{{c.recordIncome?' · 已记收入':''}}</template></small>
      <small v-if="c.note">{{c.note}}</small>
      <div class="line">
        <span v-if="c.state==='paid' && c.requestedFen!==c.paidFen" class="tag">{{c.requestedFen>c.paidFen?'少到账':'多到账'}} {{money(Math.abs(c.requestedFen-c.paidFen))}}</span>
        <button class="link" @click="l.claimEditor={original:c}">查看与更新<Glyph name="right"/></button>
      </div>
    </article>
  </div>
</template>
