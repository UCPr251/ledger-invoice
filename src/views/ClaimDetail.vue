<script setup lang="ts">
import {computed,ref} from "vue"
import {money,useLedger} from "@/app/ledger.ts"
import type {Claim,Trip} from "@/domain/model.ts"
import type {InvoiceIndexRow} from "@/storage/normalize.ts"
import {breakdown,claimReport,claimText,lineFormula} from "@/domain/bills/claim-report.ts"
import {lineAmount} from "@/domain/bills/allowance.ts"
import {nextPeriod,partialPeriod,periodText,periodTrip,tripDates} from "@/domain/bills/claim-period.ts"
import {dateSummary,tripDays,tripRoute,tripSpan} from "@/domain/bills/trip-days.ts"
import {describeCosts} from "@/domain/bills/claim-costs.ts"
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
const tripOpen=ref<Trip>()
const trips=computed(()=>l.features.trips ? props.claim.trips : [])
const trip=computed(()=>trips.value.length===1?trips.value[0]:undefined)
const span=computed(()=>tripSpan(trips.value))
const following=computed(()=>trips.value.flatMap(t=>{
  const current=l.tripMap.get(t.id)
  const until=l.claimIndex.until.get(t.id)
  if (!current || !t.period || !until || until!==t.period.to || props.claim.supplementOf?.length) return []
  const next=nextPeriod(current,until,l.today)
  return next ? [{trip:current,next}] : []
}))
const contributions=computed(()=>l.contributions.get(props.claim.id)!)
const selected=ref("")
const additions=computed(()=>l.additions.get(props.claim.id))
const supplements=computed(()=>l.claimIndex.supplements.get(props.claim.id) ?? [])
const duplicate=computed(()=>props.claim.recordIncome ? props.claim.trips.flatMap(t=>{
  const entries=l.claimBills.allowances.get(t.id) ?? []
  const auto=entries.find(b=>b.claimId===props.claim.id)
  return entries.filter(b=>!b.claimId && b.amountFen===auto?.amountFen)
})[0] : undefined)
function openTrip(t:Trip) {
  if (props.readOnly) tripOpen.value=t
  else l.navigate("trips",false,"all",t.id)
}
const preview=ref<InvoiceIndexRow>()
const byFile=ref(false), copyFallback=ref("")
const delta=computed(()=>props.claim.requestedFen-report.value.totalFen)
const difference=computed(()=>props.claim.paidFen-props.claim.requestedFen)
async function copy() {
  const text=claimText(props.claim,report.value,contributions.value)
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
          <button class="link trip-jump" @click="openTrip(trip)"><Glyph name="trips"/>{{trip.name}}<Glyph name="right"/></button>
          <span><Glyph name="calendar"/>{{trip.period?'本期 ':''}}{{periodText(trip)}} · {{tripDays(periodTrip(trip))}} 天</span>
          <span v-if="!trip.to">{{tripDates(trip)}}</span>
          <span v-else-if="partialPeriod(trip)">完整行程 {{tripDates(trip)}} · {{tripDays(trip)}} 天</span>
          <span v-if="tripRoute(trip)">{{tripRoute(trip)}}</span>
          <span v-if="trip.note">{{trip.note}}</span>
        </div>
        <div v-else-if="trips.length" class="claim-dates">
          <span><Glyph name="trips"/>{{trips.length}} 个行程 · 覆盖 {{span.days}} 天</span>
          <span>{{trips.map(t=>t.name).join('、')}}</span>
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

    <div v-if="!readOnly && following.length" class="claim-topup">
      <span class="grow">
        <b>{{following.length===1?'下期从 '+following[0].next.from+' 开始':following.length+' 个行程可继续报销'}}</b>
        <small>{{following.length===1?following[0].trip.name+' · 至 '+following[0].next.to:'各行程从本期截止日的次日接续'}}，可调整起止日期。</small>
      </span>
      <button @click="l.claimTrips(following.map(r=>r.trip))"><Glyph name="calendar"/>继续报销</button>
    </div>
    <div v-if="!readOnly && trips.length && (claim.state==='submitted' || claim.state==='paid' || claim.state==='draft' && additions?.count)" class="claim-topup">
      <span class="grow">
        <b v-if="additions?.count">{{claim.state==='draft'?'新增':'可补报'}} {{describeCosts(additions)}} · {{money(additions.amountFen)}}</b>
        <b v-else>有迟到的发票或漏报费用？</b>
        <small>{{claim.state==='draft'?'确认并保存后才会计入本单。':'原单已固定，可以单独补报。'}}</small>
      </span>
      <button v-if="claim.state==='draft'" class="primary" @click="l.claimEditor={original:claim,review:true}">查看新增费用</button>
      <button v-else @click="l.claimTrips(trips,claim)"><Glyph name="plus"/>生成补报单</button>
    </div>
    <div v-if="claim.supplementOf?.length || supplements.length" class="claim-family">
      <button v-for="id in claim.supplementOf" :key="id" class="link" @click="l.showClaim(id)"><Glyph name="link"/>原单 · {{l.claimIndex.byId.get(id)?.name}}<Glyph name="right"/></button>
      <button v-for="c in supplements" :key="c.id" class="link" @click="l.showClaim(c.id)"><Glyph name="link"/>补报 · {{c.name}} · {{stages[c.state]}}<Glyph name="right"/></button>
    </div>
    <section v-if="trips.length && (contributions.size>1 || trips.length>1)" class="card claim-routes">
      <header class="line"><h2>分行程统计</h2><small>重叠 {{span.overlap}} 天 · 间隔 {{span.gaps}} 天</small></header>
      <div v-for="row in contributions.values()" :key="row.id" class="route-share">
        <div class="route-info">
          <button v-if="row.trip" class="link" @click="openTrip(row.trip)">{{row.trip.name}}<Glyph name="right"/></button>
          <b v-else>未关联行程</b>
          <template v-if="row.trip">
            <small v-if="tripRoute(row.trip)" class="trip-route">{{tripRoute(row.trip)}}</small>
            <small>{{row.trip.period?'本期 ':''}}{{periodText(row.trip)}} · {{tripDays(periodTrip(row.trip))}} 天</small>
            <small v-if="!row.trip.to">{{tripDates(row.trip)}}</small>
            <small v-else-if="partialPeriod(row.trip)">完整行程 {{tripDates(row.trip)}}</small>
            <small v-if="row.trip.note">{{row.trip.note}}</small>
          </template>
        </div>
        <div class="route-amounts">
          <span>有票支出<b>{{money(row.invoiceFen)}}</b></span>
          <span>无票支出<b>{{money(row.expenseFen)}}</b></span>
          <span>补贴<b>{{money(row.allowanceFen)}}</b></span>
          <span>费用小计<b>{{money(row.totalFen)}}</b></span>
        </div>
        <div class="route-meta">
          <small v-if="delta">申请分摊 {{money(row.requestedFen)}}</small>
          <small v-if="claim.state==='paid'">已到账 {{money(row.paidFen)}}</small>
          <button v-if="row.bills.length" class="link" :aria-expanded="selected==='trip/'+row.id" @click="selected=selected==='trip/'+row.id?'':'trip/'+row.id">
            {{selected==='trip/'+row.id?'收起':row.bills.length+' 笔支出'}}<Glyph name="down"/>
          </button>
        </div>
        <div v-if="selected==='trip/'+row.id" class="route-bills">
          <div v-for="bill in row.bills" :key="bill.id" class="line">
            <span class="grow">{{bill.date}} · {{l.categoryMap.get(bill.categoryId)?.name || '未分类'}}<small v-if="bill.remark">{{bill.remark}}</small></span>
            <span>{{money(bill.amountFen)}}</span>
            <button v-if="bill.invoiceId" class="link" @click="preview=l.invoiceMap.get(bill.invoiceId)">#{{report.receipts.get(bill.invoiceId)?.number}}</button>
            <small v-else>无票</small>
          </div>
        </div>
      </div>
      <small>同一张发票按各笔账单归入行程，原件只导出一次。{{delta?'申请差额按费用占比分摊。':''}}{{claim.state==='paid'?'实收补贴按各行程补贴占比分摊。':''}}</small>
    </section>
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
        <div class="grow"><b>{{row.name}}</b>
          <small v-if="trips.length && row.tripId">{{contributions.get(row.tripId)?.trip?.name}}</small>
          <small>{{lineFormula(row)}}</small>
          <small v-if="row.kind==='allowance' && row.dates">{{dateSummary(row.dates)}}</small>
          <small v-if="row.note">{{row.note}}</small></div>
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
              <small v-if="trips.length>1">{{contributions.get(item.bill.tripId || '')?.trip?.name || '未关联行程'}}</small>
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
  <Sheet v-if="tripOpen" title="关联行程" @close="tripOpen=undefined">
    <h2>{{tripOpen.name}}</h2>
    <p v-if="tripRoute(tripOpen)">{{tripRoute(tripOpen)}}</p>
    <p>{{tripDates(tripOpen)}}<template v-if="tripOpen.to"> · {{tripDays(tripOpen)}} 天</template></p>
    <p v-if="tripOpen.note">{{tripOpen.note}}</p>
    <small>关联报销单</small>
    <div v-for="c in l.claimIndex.byTrip.get(tripOpen.id)" :key="c.id" class="line">{{c.name}}<b>{{stages[c.state]}}</b></div>
  </Sheet>
  <Sheet v-if="copyFallback" title="复制填报数据" @close="copyFallback=''">
    <small>当前环境无法直接复制，请选中下方文本后复制。</small>
    <textarea :value="copyFallback" readonly rows="12" aria-label="填报数据" @focus="($event.target as HTMLTextAreaElement).select()"/>
  </Sheet>
</template>
