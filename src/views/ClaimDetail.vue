<script setup lang="ts">
import {computed,ref} from "vue"
import {money,useLedger} from "@/app/ledger.ts"
import type {Claim} from "@/domain/model.ts"
import type {InvoiceIndexRow} from "@/storage/normalize.ts"
import {breakdown,claimReport,claimText,lineFormula} from "@/domain/bills/claim-report.ts"
import {lineAmount,tripDays} from "@/domain/bills/allowance.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {uppercaseYuan} from "@/domain/money/uppercase.ts"
import Glyph from "@/components/Glyph.vue"
import IconMark from "@/components/IconMark.vue"
import InvoicePreview from "@/components/InvoicePreview.vue"
import Sheet from "@/components/Sheet.vue"

const props=defineProps<{claim:Claim,readOnly?:boolean}>()
defineEmits<{export:[]}>()
const l=useLedger()
const report=computed(()=>claimReport(props.claim,l.claimBills.byClaim.get(props.claim.id) ?? [],l.categoryMap))
const tripOpen=ref(false)
const trip=computed(()=>l.features.trips ? l.tripMap.get(props.claim.tripId) : undefined)
const duplicate=computed(()=>props.claim.recordIncome && props.claim.tripId
  ? l.claimBills.allowances.get(props.claim.tripId)?.find(b=>!b.claimId && b.amountFen===props.claim.allowancePaidFen)
  : undefined)
const preview=ref<InvoiceIndexRow>()
const byFile=ref(false), copyFallback=ref("")
const delta=computed(()=>props.claim.requestedFen-report.value.totalFen)
const difference=computed(()=>props.claim.paidFen-props.claim.requestedFen)
async function copy() {
  const text=claimText(props.claim,report.value,trip.value)
  try {
    await navigator.clipboard.writeText(text)
    l.notify("已复制填报汇总和按日明细")
  } catch { copyFallback.value=text }
}
</script>
<template>
  <div v-if="!readOnly" class="line claim-tools">
    <button class="link" @click="l.navigate('claims')"><Glyph name="left"/>全部报销单</button>
    <div class="actions">
      <button @click="l.claimEditor={original:claim}"><Glyph name="edit"/>编辑</button>
      <button v-if="claim.invoiceIds.length" class="primary" @click="$emit('export')"><Glyph name="export"/>导出发票</button>
    </div>
  </div>
  <article class="claim-detail">
    <header class="claim-hero">
      <div class="claim-identity">
        <div class="line"><h1>{{claim.name}}</h1><span>{{stages[claim.state]}}</span></div>
        <div v-if="trip" class="claim-dates">
          <button class="link trip-jump" @click="readOnly?tripOpen=true:l.navigate('trips',false,'all',trip.id)"><Glyph name="trips"/>{{trip.name}}<Glyph name="right"/></button>
          <span><Glyph name="calendar"/>{{trip.from}} 至 {{trip.to}} · {{tripDays(trip)}} 天</span>
          <span v-if="trip.note">{{trip.note}}</span>
        </div>
        <div class="requested">申请金额 <strong>{{money(claim.requestedFen)}}</strong></div>
        <div class="uppercase">{{uppercaseYuan(claim.requestedFen)}}</div>
      </div>
      <div class="claim-parts">
        <div><span>发票 · {{claim.invoiceIds.length}} 张</span><strong>{{money(report.invoiceFen)}}</strong></div>
        <div><span>补贴</span><strong>{{money(report.allowanceFen)}}</strong></div>
        <div><span>无票支出</span><strong>{{money(report.expenseFen)}}</strong></div>
      </div>
      <div v-if="claim.submittedOn || claim.note" class="claim-settled">
        <span v-if="claim.submittedOn">{{claim.submittedOn}} 提交</span>
        <template v-if="claim.state==='paid'">
          <span>{{claim.paidOn}} 到账 <b>{{money(claim.paidFen)}}</b></span>
          <span v-if="difference">{{difference>0?'多':'少'}}到账 {{money(Math.abs(difference))}}</span>
          <span v-if="report.invoiceFen || report.expenseFen">已收回垫款 {{money(claim.paidFen-claim.allowancePaidFen)}}</span>
          <span v-if="report.allowanceFen">实收补贴 {{money(claim.allowancePaidFen)}}{{claim.recordIncome?' · 已记收入':''}}</span>
        </template>
        <p v-if="claim.note">{{claim.note}}</p>
      </div>
    </header>

    <div v-if="duplicate && !readOnly" class="warn claim-duplicate">
      <span>同一行程在 {{duplicate.date}} 还有一笔手记差补 {{money(duplicate.amountFen)}}，与本单自动收入金额相同。如为同一笔，可编辑报销单，取消勾选「本次将实收补贴记为收入」。</span>
      <button @click="l.claimEditor={original:claim}">核对差补</button>
    </div>
    <section class="card claim-summary">
      <header class="line">
        <h2>填报汇总</h2>
        <button class="link" :disabled="report.incomplete" @click="copy"><Glyph name="copy"/>复制填报数据</button>
      </header>
      <div v-for="group in report.groups" :key="group.id" class="report-row">
        <IconMark :icon="group.icon" :custom-icons="l.icons"/>
        <div class="grow"><b>{{group.name}}</b><small v-if="breakdown(group)">{{breakdown(group)}}</small></div>
        <strong>{{money(group.amountFen)}}</strong>
      </div>
      <div v-for="(row,i) in report.extras" :key="i" class="report-row">
        <IconMark :icon="row.kind==='allowance'?'income':'other'" :custom-icons="l.icons"/>
        <div class="grow"><b>{{row.name}}</b><small>{{lineFormula(row)}}</small><small v-if="row.note">{{row.note}}</small></div>
        <strong>{{money(lineAmount(row))}}</strong>
      </div>
      <div class="line report-total"><b>费用合计</b><strong>{{money(report.totalFen)}}</strong></div>
      <p v-if="report.incomplete" class="warn">部分发票缺少关联账单，请先检查同步状态再填报。</p>
      <p v-else-if="delta" class="warn">申请金额比费用合计{{delta>0?'多':'少'}} {{money(Math.abs(delta))}}，请核对。</p>
      <small v-if="!claim.invoiceIds.length">本单仅含无票费用，无发票原件可导出。</small>
    </section>

    <section v-if="report.daily.length || claim.invoiceIds.length" class="card claim-breakdown">
      <header class="line">
        <h2>账单明细</h2>
        <div v-if="claim.invoiceIds.length" class="switches">
          <button :aria-pressed="!byFile" @click="byFile=false">按日期</button>
          <button :aria-pressed="byFile" @click="byFile=true">按发票</button>
        </div>
      </header>
      <template v-if="!byFile">
        <div v-for="day in report.daily" :key="day.date" class="claim-day">
          <div class="line day-total"><b>{{day.date}}</b><span>{{money(day.amountFen)}}</span></div>
          <div v-for="item in day.items" :key="item.bill.id" class="day-item">
            <div class="grow">
              <b>{{item.name}}</b>
              <small v-if="claim.state==='paid'">回款 {{money(l.finance.recovered.get(item.bill.id) ?? 0)}} · 自付 {{money(item.bill.amountFen-(l.finance.recovered.get(item.bill.id) ?? 0))}}</small>
              <small v-if="item.note">{{item.note}}</small>
            </div>
            <strong>{{money(item.bill.amountFen)}}</strong>
            <button v-if="item.receipt" class="link" :aria-label="'预览发票 '+item.receipt" @click="preview=l.invoiceMap.get(item.bill.invoiceId)">
              <Glyph name="file"/>#{{item.receipt}}
            </button>
            <small v-else>无票</small>
          </div>
        </div>
      </template>
      <template v-else>
        <button v-for="([id,row]) in report.receipts" :key="id" class="claim-file" @click="preview=l.invoiceMap.get(id)">
          <span>#{{row.number}}</span>
          <span class="grow">{{l.invoiceMap.get(id)?.fileName}}<small>{{row.count}} 笔 · {{stages[claim.state]}}</small></span>
          <strong>{{money(row.amountFen)}}</strong><Glyph name="right"/>
        </button>
      </template>
    </section>
  </article>
  <InvoicePreview v-if="preview" :file="preview" @close="preview=undefined"/>
  <Sheet v-if="tripOpen && trip" title="关联行程" @close="tripOpen=false">
    <h2>{{trip.name}}</h2><p>{{trip.from}} 至 {{trip.to}} · {{tripDays(trip)}} 天</p>
    <p v-if="trip.note">{{trip.note}}</p>
    <small>关联报销单</small>
    <div v-for="c in l.claimIndex.byTrip.get(trip.id)" :key="c.id" class="line">{{c.name}}<b>{{stages[c.state]}}</b></div>
  </Sheet>
  <Sheet v-if="copyFallback" title="复制填报数据" @close="copyFallback=''">
    <small>当前环境无法直接复制，请选中下方文本后复制。</small>
    <textarea :value="copyFallback" readonly rows="12" aria-label="填报数据" @focus="($event.target as HTMLTextAreaElement).select()"/>
  </Sheet>
</template>
