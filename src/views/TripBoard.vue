<script setup lang="ts">
import {computed,ref,shallowRef,watch} from "vue"
import {message,money,useLedger} from "@/app/ledger.ts"
import {metricFen} from "@/domain/bills/accounting.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {nextDate,validDate} from "@/domain/bills/dates.ts"
import {addFen} from "@/domain/money/money.ts"
import {sumLines} from "@/domain/bills/allowance.ts"
import {byDeparture,planAllowances,tripDays,tripLabel,tripRoute,tripSpan} from "@/domain/bills/trip-days.ts"
import {nextPeriod,periodText} from "@/domain/bills/claim-period.ts"
import {pendingCosts,planClaimTrips} from "@/domain/bills/claim-costs.ts"
import type {Claim,Trip} from "@/domain/model.ts"
import BasisSwitch from "@/components/BasisSwitch.vue"
import Sheet from "@/components/Sheet.vue"
import DateField from "@/components/DateField.vue"
import Glyph from "@/components/Glyph.vue"

const l=useLedger()
const draft=ref<Trip & {to:string}>(), original=shallowRef<Trip>()
const ending=ref(false), deleting=ref(false)
const error=ref(""), busy=ref(false)
const cutoff=computed(()=>original.value && l.claimIndex.until.get(original.value.id))
const dateIssue=computed(()=>{
  const trip=draft.value
  if (!trip || deleting.value) return ""
  if (!validDate(trip.from)) return "请填写出发日"
  if (trip.to && (!validDate(trip.to) || trip.to<trip.from)) return "返回日不能早于出发日"
  if (ending.value && (!trip.to || trip.to>l.today)) return "请选择截至今天的实际返回日"
  return ""
})
const search=ref("")
const merging=ref(false), checked=ref<string[]>([])
const selected=computed(()=>{
  const ids=new Set(checked.value)
  return l.trips.filter(t=>ids.has(t.id)).sort(byDeparture)
})
function preview(trips:Trip[]) {
  const {routes,fresh,supplementOf}=planClaimTrips(trips,l.claimIndex,l.today)
  const costs=pendingCosts(routes,l.pending)
  const allowance=sumLines(planAllowances(fresh,l.allowance.rates,l.usage)).allowance
  return {...tripSpan(routes),costs,allowance,total:addFen(costs.amountFen,allowance),supplement:!!supplementOf.length}
}
const summary=computed(()=>preview(selected.value))
const previews=computed(()=>Object.fromEntries(l.trips.map(t=>{
  const claims=l.claimIndex.byTrip.get(t.id) ?? []
  const until=l.claimIndex.until.get(t.id)
  const next=nextPeriod(t,until,l.today)
  const resume=!next && ongoing(t) && until && until<"9999-12-31" ? nextDate(until) : ""
  const amounts={draft:0,submitted:0,paid:0,returned:0}
  const periods=new Map<string,string>()
  let editable:Claim|undefined
  for (const c of claims) {
    const share=l.contributions.get(c.id)?.get(t.id)
    if (!share) continue
    amounts[c.state]=addFen(amounts[c.state],c.state==="paid"?share.paidFen:share.requestedFen)
    if (!share.trip?.period) continue
    periods.set(c.id,periodText(share.trip))
    if (!next && share.trip.period.to===until && !c.supplementOf?.length && (c.state==="draft" || c.state==="returned")) editable=c
  }
  return [t.id,{...preview([t]),claims,amounts,periods,until,next,resume,editable}]
})))
watch(() => l.claiming, enabled => {
  if (!enabled && merging.value) toggleMerge()
})
function toggleMerge() {
  checked.value=[]
  merging.value=!merging.value
}
function merge() {
  l.claimTrips(selected.value)
  toggleMerge()
}
const totals=computed(()=>{
  const stats=new Map(l.trips.map(t=>[t.id,{trip:t,count:0,expense:0,income:0,missing:0,files:new Set<string>()}]))
  for (const b of l.visibleBills) {
    const row=stats.get(b.tripId || "")
    if (!row) continue
    row.count++
    row[b.type] = addFen(row[b.type], metricFen(b, l.finance.recovered, l.basis))
    if (b.invoiceId) row.files.add(b.invoiceId)
    else if (b.needsInvoice) row.missing++
  }
  return [...stats.values()].sort((a,b)=>Number(ongoing(b.trip))-Number(ongoing(a.trip)) || b.trip.from.localeCompare(a.trip.from))
})
function ongoing(t:Trip) { return !t.to && t.from<=l.today }
function upcoming(t:Trip) { return !t.to && t.from>l.today }
const rows=computed(()=>totals.value.filter(r=>(!l.tripId || r.trip.id===l.tripId) && [tripLabel(r.trip),r.trip.note,r.trip.from,r.trip.to,ongoing(r.trip)?"进行中":upcoming(r.trip)?"待出发":""].join(" ").toLowerCase().includes(search.value.trim().toLowerCase())))
function edit(trip?:Trip,finish=false) {
  error.value=""
  deleting.value=false
  ending.value=finish
  original.value=trip
  draft.value=trip ? {...trip,to:finish?l.today:trip.to ?? ""} :
    {id:crypto.randomUUID(),name:"",from:l.today,to:"",origin:"",destination:"",note:""}
}
async function save() {
  if (busy.value || !draft.value || dateIssue.value) return
  busy.value=true
  try {
    const t=draft.value
    await l.repo.changeTrip(deleting.value ? null : {...t,name:t.name.trim(),origin:t.origin?.trim(),destination:t.destination?.trim(),note:t.note.trim()},original.value)
    draft.value=undefined
    await l.refreshLocal()
    l.notify(deleting.value ? "已删除行程" : ending.value ? "已结束行程 · "+tripDays(t)+" 天" : "已保存行程")
  } catch(e) { error.value=message(e) }
  finally {busy.value=false}
}
</script>
<template>
  <header class="line page-heading"><h1>出差行程</h1><BasisSwitch/></header>
  <div v-if="l.trips.length" class="line trip-toolbar">
    <button v-if="l.tripId" class="link" @click="l.tripId=''; search=''"><Glyph name="left"/>全部行程</button>
    <label v-else class="search"><Glyph name="search"/><input v-model="search" type="search" placeholder="搜索行程" title="按名称、路线、项目或日期搜索" aria-label="搜索行程"></label>
    <div class="actions">
      <button v-if="l.claiming && l.trips.length>1 && !l.tripId" :aria-pressed="merging" @click="toggleMerge">
        <Glyph :name="merging?'close':'claims'"/>{{merging?'取消多选':'合并报销'}}
      </button>
      <button v-if="!merging" class="primary" @click="edit()"><Glyph name="plus"/>新建行程</button>
    </div>
  </div>
  <div v-if="merging" class="trip-batch">
    <div class="grow">
      <b>已选 {{selected.length}} 个行程 · {{summary.days}} 天</b>
      <small v-if="selected.length">重叠 {{summary.overlap}} 天 · 间隔 {{summary.gaps}} 天 · 预计 {{money(summary.total)}}（含差补 {{money(summary.allowance)}}）</small>
      <small v-else>选择需要一起报销的行程，下一步可逐项核对。</small>
      <small v-if="summary.costs.outside.length">另有 {{summary.costs.outside.length}} 张跨范围发票，需手选。</small>
    </div>
    <button class="primary" :disabled="selected.length<2" @click="merge">合并报销 · {{selected.length}}</button>
  </div>
  <div v-if="!rows.length" class="card empty">
    <Glyph name="trips"/>
    <template v-if="l.trips.length">没有符合条件的行程<button @click="search=''; l.tripId=''">清除筛选</button></template>
    <template v-else>创建行程后，记账时即可归集同一次出差的费用。<button class="primary" @click="edit()">新建行程</button></template>
  </div>
  <div v-else class="work-cards">
    <article v-for="r in rows" :key="r.trip.id" class="card stack trip-card" :class="{chosen:merging && checked.includes(r.trip.id)}">
      <header class="line">
        <label class="grow line">
          <input v-if="merging" v-model="checked" type="checkbox" :disabled="upcoming(r.trip)" :aria-label="'选择行程 '+r.trip.name" :value="r.trip.id">
          <span class="grow">
            <span class="trip-title">
              <strong>{{ r.trip.name }}</strong>
              <span v-if="!r.trip.to" class="tag" :class="{positive:ongoing(r.trip)}"><Glyph name="clock"/>{{ongoing(r.trip)?'进行中':'待出发'}}</span>
            </span>
            <span v-if="tripRoute(r.trip)" class="trip-route">{{tripRoute(r.trip)}}</span>
            <small v-if="upcoming(r.trip)">{{r.trip.from}} 出发 · 返回日未定</small>
            <small v-else>{{r.trip.from}} 至 {{r.trip.to || '今天'}} · {{tripDays(r.trip,l.today)}} 天</small>
          </span>
        </label>
        <button v-if="!merging && ongoing(r.trip)" class="link trip-end" @click="edit(r.trip,true)">结束行程</button>
        <button v-if="!merging" class="bare square" :aria-label="'编辑'+r.trip.name" @click="edit(r.trip)"><Glyph name="edit"/></button>
      </header>
      <small v-if="r.trip.note">{{ r.trip.note }}</small>
      <div class="work-figures">
        <div>{{l.basis==='personal'?'个人支出':'支出'}}<b>{{ money(r.expense) }}</b></div><div>{{l.basis==='personal'?'个人收入':'收入'}}<b class="income">{{ money(r.income) }}</b></div>
        <template v-if="l.claiming && !upcoming(r.trip) && (previews[r.trip.id].total || !previews[r.trip.id].claims.length)">
          <div>待申请差补<b>{{money(previews[r.trip.id].allowance)}}</b></div>
          <div>预计报销含差补<b>{{money(previews[r.trip.id].total)}}</b></div>
        </template>
      </div>
      <div v-if="l.claiming && !merging" class="trip-claims">
        <div v-if="previews[r.trip.id].claims.length" class="trip-progress">
          <span>待提交 {{money(previews[r.trip.id].amounts.draft)}}</span>
          <span>已提交 {{money(previews[r.trip.id].amounts.submitted)}}</span>
          <span v-if="previews[r.trip.id].amounts.returned" class="returned">已退回 {{money(previews[r.trip.id].amounts.returned)}}</span>
          <span>已到账 {{money(previews[r.trip.id].amounts.paid)}}</span>
        </div>
        <small v-if="previews[r.trip.id].claims.length">关联报销单 · {{previews[r.trip.id].claims.length}} 单 · 仅列本行程金额</small>
        <button v-for="c in previews[r.trip.id].claims" :key="c.id" class="link trip-claim" @click="l.showClaim(c.id)">
          <Glyph name="claims"/><span>{{c.name}}</span>
          <b>{{money(l.contributions.get(c.id)?.get(r.trip.id)?.[c.state==='paid'?'paidFen':'requestedFen'] ?? 0)}}</b>
          <span class="tag" :data-stage="c.state">{{stages[c.state]}}</span><Glyph name="right"/>
          <small v-if="previews[r.trip.id].periods.has(c.id)">{{previews[r.trip.id].periods.get(c.id)}}</small>
        </button>
        <template v-for="c in previews[r.trip.id].claims" :key="'topup-'+c.id">
          <button v-if="c.state==='draft' && l.additions.get(c.id)?.count" class="link" @click="l.claimEditor={original:c,review:true}">
            查看「{{c.name}}」可补入的 {{l.additions.get(c.id)?.count}} 项费用<Glyph name="right"/>
          </button>
          <button v-else-if="!c.supplementOf?.length && (c.state==='submitted' || c.state==='paid') && (previews[r.trip.id].next || previews[r.trip.id].editable) && l.additions.get(c.id)?.count"
            class="link" @click="l.claimTrips(c.trips,c)">补报「{{c.name}}」的 {{l.additions.get(c.id)?.count}} 项费用<Glyph name="right"/></button>
        </template>
        <small v-if="previews[r.trip.id].costs.outside.length">另有 {{previews[r.trip.id].costs.outside.length}} 张跨期或跨行程发票，需手动核对整票。</small>
        <small v-if="previews[r.trip.id].until" class="trip-cursor">
          已建至 {{previews[r.trip.id].until}}<template v-if="previews[r.trip.id].next"> · 下期从 {{previews[r.trip.id].next?.from}} 起</template>
          <template v-else-if="previews[r.trip.id].resume"> · {{previews[r.trip.id].resume}} 起可续报</template>
        </small>
        <small v-if="upcoming(r.trip)">出发当天起可按实际天数报销。</small>
        <button v-else-if="previews[r.trip.id].editable" @click="l.claimEditor={original:previews[r.trip.id].editable}">
          <Glyph name="edit"/>{{previews[r.trip.id].editable?.state==='returned'?'修改退回单':'编辑本期草稿'}}
        </button>
        <button v-else @click="l.claimTrips([r.trip])"><Glyph name="plus"/>{{previews[r.trip.id].supplement?'生成补报单':previews[r.trip.id].until && previews[r.trip.id].next?'继续报销':'生成报销单'}}</button>
      </div>
      <div v-if="!merging" class="line work-links">
        <button class="link" @click="l.navigate('bills',false,'all',r.trip.id)">账单 {{ r.count }} 笔<Glyph name="right"/></button>
        <button v-if="l.features.invoices" class="link" @click="l.showTripInvoices(r.trip.id)">发票 {{ r.files.size }} 张<span> · 导出</span></button>
        <button v-if="l.matching && r.missing" class="tag" :aria-label="r.trip.name+' 待补票 '+r.missing+' 笔'"
          @click="l.showTripInvoices(r.trip.id, true)">待补票 {{ r.missing }}</button>
        <button @click="l.edit()">记一笔</button>
      </div>
    </article>
  </div>
  <Sheet v-if="draft" :title="ending?'结束行程':deleting?'删除行程':original?'编辑行程':'新建行程'" :busy="busy" @close="draft=undefined">
    <p v-if="deleting">确定删除「{{draft.name}}」？仍有关联账单或报销单时无法删除。</p>
    <template v-else-if="ending">
      <div class="trip-finish">
        <b>{{tripLabel(draft)}}</b>
        <small>{{draft.from}} 出发<template v-if="!dateIssue"> · 共 {{tripDays(draft)}} 天</template></small>
      </div>
      <label class="field">实际返回日<DateField v-model="draft.to" :min="draft.from" :max="l.today" label="实际返回日"/></label>
      <small>确认后按实际返回日计算差补，仍可继续报销和补票。</small>
    </template>
    <template v-else>
      <label class="field">行程名称<input v-model="draft.name" autofocus placeholder="例如，重庆项目验收" maxlength="64"></label>
      <div class="pair">
        <label class="field">出发地<input v-model="draft.origin" placeholder="选填，如重庆" maxlength="64"></label>
        <label class="field">目的地<input v-model="draft.destination" placeholder="选填，如玉溪" maxlength="64"></label>
      </div>
      <div class="pair"><label class="field">出发日<DateField v-model="draft.from" label="出发日"/></label>
        <label class="field">返回日（选填）<DateField v-model="draft.to" :min="draft.from" label="返回日"/></label></div>
      <div class="trip-dates-note">
        <small>{{draft.to?'清空返回日可恢复为进行中。':'返回日留空表示行程进行中，报销默认算到当天。'}}</small>
        <button v-if="draft.to" class="link" @click="draft.to=''">清空返回日</button>
        <button v-else-if="draft.from && draft.from<=l.today" class="link" @click="draft.to=l.today">今天返回</button>
      </div>
      <label class="field">项目或备注<input v-model="draft.note" placeholder="选填"></label>
      <small v-if="original && l.claimIndex.byTrip.has(original.id)">已保存的报销单保留原行程快照。调整日期后，草稿可在编辑时更新。</small>
      <small v-else>账单关联行程后，可按行程管理账单、发票和报销单。</small>
    </template>
    <small v-if="!deleting && !dateIssue && draft.to && cutoff && draft.to<cutoff" class="warn">已建报销单截至 {{cutoff}}，晚于本次返回日。保存后原单不会自动变更，请核对多出的费用和差补。</small>
    <template #footer>
      <p v-if="dateIssue" class="error" role="alert">{{dateIssue}}</p>
      <p v-else-if="error" class="error">{{ error }}</p>
      <button v-if="original && !deleting && !ending" class="bare danger" :disabled="busy" @click="deleting=true">删除</button>
      <button :disabled="busy" @click="deleting?deleting=false:draft=undefined">取消</button>
      <button class="primary" :disabled="busy || !!dateIssue || !draft.name.trim()" @click="save">{{ ending?'确认结束':deleting?'确认删除':'保存行程' }}</button>
    </template>
  </Sheet>
</template>
