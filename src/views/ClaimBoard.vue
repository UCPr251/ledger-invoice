<script setup lang="ts">
import {computed,ref} from "vue"
import {money,useLedger} from "@/app/ledger.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {periodText} from "@/domain/bills/claim-period.ts"
import {tripLabel,tripSpan} from "@/domain/bills/trip-days.ts"
import {describeCosts} from "@/domain/bills/claim-costs.ts"
import {addFen} from "@/domain/money/money.ts"
import LedgerSelect from "@/components/LedgerSelect.vue"
import InvoiceExportSheet from "@/components/InvoiceExportSheet.vue"
import Glyph from "@/components/Glyph.vue"
import ClaimDetail from "./ClaimDetail.vue"

const l=useLedger()
const state=ref(""), query=ref(""), exportId=ref("")
const selected=computed(()=>l.claimIndex.byId.get(l.claimId))
const exporting=computed(()=>l.claimIndex.byId.get(exportId.value))
const records=computed(()=>{
  const term=query.value.trim().toLowerCase()
  return l.claims.filter(c=>(!state.value || c.state===state.value) &&
    [c.name,c.note,l.features.trips ? c.trips.map(t=>[tripLabel(t),t.note,periodText(t),l.tripOptions[t.id]].join(" ")).join(" ") : ""].join(" ").toLowerCase().includes(term))
})
const outstanding=computed(()=>l.claims.filter(c=>c.state==="submitted").reduce((n,c)=>addFen(n,c.requestedFen),0))
</script>
<template>
  <ClaimDetail v-if="selected" :key="selected.id" :claim="selected" @export="exportId=selected.id"/>
  <template v-else>
    <header class="line page-heading claim-list-title">
      <div><h1>报销单</h1><small v-if="l.claims.length">共 {{l.claims.length}} 单 · 已提交待到账 <b>{{money(outstanding)}}</b></small></div>
      <button class="primary" @click="l.claimEditor={}"><Glyph name="plus"/>新建报销单</button>
    </header>
    <div v-if="l.claims.length" class="claim-filter">
      <label class="search"><Glyph name="search"/><input v-model="query" type="search" aria-label="搜索报销单" :placeholder="l.features.trips?'报销单、行程或备注':'报销单或备注'"></label>
      <LedgerSelect v-model="state" label="筛选报销进度" placeholder="全部进度" :options="stages"/>
    </div>
    <div v-if="!records.length" class="card empty"><Glyph name="claims"/>
      <template v-if="l.claims.length">没有符合条件的报销单<button @click="query=''; state=''">清除筛选</button></template>
      <template v-else>暂无报销单。{{l.features.trips?'可在行程卡片上直接生成，也可单独申请无票费用。':'新建后可选择发票、添加差补和无票费用。'}}</template>
    </div>
    <div v-else class="work-cards claim-list">
      <article v-for="c in records" :key="c.id" class="card">
        <button class="claim-open" @click="l.showClaim(c.id)">
          <span>
            <span class="line"><strong>{{c.name}}</strong><span class="tag" :data-stage="c.state">{{stages[c.state]}}</span></span>
            <small v-if="l.features.trips && c.trips.length===1">{{c.trips[0].period?'本期 ':''}}{{periodText(c.trips[0])}} · {{tripLabel(c.trips[0])}}</small>
            <small v-else-if="l.features.trips && c.trips.length">{{c.trips.length}} 个行程 · 覆盖 {{tripSpan(c.trips).days}} 天 · {{c.trips.map(t=>t.name).join('、')}}</small>
            <small v-if="c.supplementOf?.length" class="trip-route">补报单 · {{c.supplementOf.map(id=>l.claimIndex.byId.get(id)?.name).join('、')}}</small>
            <small>{{c.invoiceIds.length}} 张发票 · {{c.lines.length}} 项无票费用</small>
          </span>
          <span class="claim-values">
            <span>申请金额 <b>{{money(c.requestedFen)}}</b></span>
            <small v-if="c.state==='paid'">{{c.paidOn}} 到账 {{money(c.paidFen)}}
              <b v-if="c.paidFen!==c.requestedFen"> · {{c.paidFen<c.requestedFen?'少':'多'}}到账 {{money(Math.abs(c.requestedFen-c.paidFen))}}</b>
            </small>
            <small v-else-if="c.submittedOn">{{c.submittedOn}} 提交</small>
          </span>
        </button>
        <footer class="line">
          <button v-if="l.features.trips && c.state==='draft' && l.additions.get(c.id)?.count" class="link" @click="l.claimEditor={original:c,review:true}">
            可补入 {{describeCosts(l.additions.get(c.id)!)}}
          </button>
          <button v-else-if="l.features.trips && c.trips.length===1" class="link" @click="l.navigate('trips',false,'all',c.trips[0].id)">查看行程</button>
          <button class="link" @click="l.claimEditor={original:c}"><Glyph name="edit"/>编辑</button>
          <button v-if="c.invoiceIds.length" class="link" @click="exportId=c.id"><Glyph name="export"/>导出发票</button>
          <button class="link" @click="l.showClaim(c.id)">查看统计<Glyph name="right"/></button>
        </footer>
      </article>
    </div>
  </template>
  <InvoiceExportSheet v-if="exporting" :ids="exporting.invoiceIds" :filename="'报销单-'+exporting.name"
    :description="exporting.name+' · 全部 '+exporting.invoiceIds.length+' 张发票'" @close="exportId=''"/>
</template>
