<script setup lang="ts">
import { computed, ref, watch } from "vue"
import {matchesStatus} from "@/domain/invoices/register.ts"
import {stages} from "@/domain/bills/workflow.ts"
import BasisSwitch from "@/components/BasisSwitch.vue"
import { money, useLedger } from "@/app/ledger.ts"
import { searchBills, summarize } from "@/domain/bills/query.ts"
import { sortBills, type BillOrder } from "@/domain/bills/period.ts"
import RangeBars from "@/components/charts/RangeBars.vue"
import CategoryPieChart from "@/components/charts/CategoryPieChart.vue"
import LedgerSelect from "@/components/LedgerSelect.vue"
import type { BillType } from "@/domain/model.ts"
import BillRows from "@/components/BillRows.vue"
import RangeFilter from "@/components/RangeFilter.vue"
import Glyph from "@/components/Glyph.vue"

const l = useLedger()
const text = ref(""), category = ref(""), type = ref<BillType | "">(""), attachment = ref("")
const exact = ref(false)
const filtered = computed(() => {
  const state = l.features.invoices ? attachment.value : ""
  let rows = searchBills(l.visibleBills, l.categories, l.features.invoices ? l.invoices : [], {
    ...l.period, text: text.value, categoryId: exact.value ? "" : category.value, type: type.value || undefined,
    hasInvoice: state ? !["none","missing"].includes(state) : undefined,
  })
  if (exact.value) rows = rows.filter(b => b.categoryId === category.value)
  if (l.tripId) rows = rows.filter(b=>b.tripId===l.tripId)
  if (state==="missing") rows=rows.filter(b=>b.needsInvoice)
  if (l.features.invoices && l.status!=="all") rows=rows.filter(b=>b.type==="expense" &&
    matchesStatus(l.finance.progress.get(b.id)?.state,l.status))
  return rows
})
const measured=computed(()=>l.measure(filtered.value))
const summary = computed(() => summarize(measured.value, l.categories, [], {}))
const limit = ref(80)
const order = ref<BillOrder>("")
const charts = ref(true)
const net = computed(() => summary.value.incomeFen - summary.value.expenseFen)
const amountOrder = computed(() => ["large","small"].includes(order.value))
const sorted = computed(() => order.value ? sortBills(filtered.value,order.value) : filtered.value)
const visible = computed(() => sorted.value.slice(0,limit.value))
watch(sorted, () => { limit.value = 80 })
const groups = computed(() => {
  const byDay = new Map<string, typeof filtered.value>()
  for (const bill of visible.value) {
    const rows = byDay.get(bill.date) ?? []
    rows.push(bill)
    byDay.set(bill.date,rows)
  }
  return Array.from(byDay)
})
function slice(id:string,kind:BillType) {
  category.value = id
  exact.value = true
  type.value = kind
}
function reset() {
  exact.value = false
  text.value = category.value = attachment.value = ""
  type.value = ""
  l.status = "all"
  l.tripId = ""
  l.period = {from:"", to:""}
}
</script>
<template>
  <div class="line"><h1>账单</h1><BasisSwitch/><button class="bare" @click="reset"><Glyph name="refresh"/>重置筛选</button></div>
  <section class="card stack">
    <RangeFilter/>
    <div class="filters">
      <label class="search"><Glyph name="search"/><input v-model="text" type="search" aria-label="搜索账单" :placeholder="l.features.invoices ? '备注、类别、发票号码或文件名' : '备注、类别'"></label>
      <LedgerSelect v-model="type" label="收支类型" placeholder="全部收支" :options="{expense:'支出',income:'收入'}"/>
      <LedgerSelect v-model="category" :placeholder="exact && !category ? '未分类' : '全部类别'" @update:model-value="exact = false" label="筛选类别"/>
      <LedgerSelect v-if="l.features.invoices" v-model="attachment" label="发票状态" placeholder="全部票据" :options="{yes:'有发票',none:'无发票',...(l.matching ? {missing:'待补票'} : {})}"/>
    </div>
    <div v-if="l.features.trips || l.features.invoices" class="pair">
      <LedgerSelect v-if="l.features.trips" v-model="l.tripId" label="筛选行程" placeholder="全部行程" :options="l.tripOptions"/>
      <LedgerSelect v-if="l.features.invoices" :model-value="l.status==='all'?'':l.status" label="筛选报销进度" placeholder="全部进度" :options="{outstanding:'全部未到账',...stages,none:'不报销'}" @update:model-value="l.status=($event || 'all') as typeof l.status"/>
    </div>
    <div v-if="exact"><button class="tag paid" @click="category = ''; exact = false">仅此类别 · {{ l.categoryMap.get(category)?.name || '未分类' }} ×</button></div>
    <div class="summary" aria-live="polite"><span>{{ filtered.length }} 笔</span>
      <span>支出 <b>{{ money(summary.expenseFen) }}</b></span><span>收入 <b class="income">{{ money(summary.incomeFen) }}</b></span>
      <span>结余 <b>{{ net < 0 ? '−' : '' }}{{ money(Math.abs(net)) }}</b></span>
      <button v-if="filtered.length" class="link chart-toggle" :aria-expanded="charts" @click="charts = !charts">{{ charts ? '收起图表' : '展开图表' }}<Glyph name="down"/></button>
    </div>
  </section>
  <div v-if="filtered.length && charts" class="overview range-charts">
    <RangeBars :days="summary.byDate" :bills="measured" :period="l.period"/>
    <CategoryPieChart interactive @filter="slice" :items="summary.byCategory" :total="summary.expenseFen" :income="summary.incomeFen"/>
  </div>
  <section v-if="filtered.length" class="card records">
    <header class="line list-order">
      <div class="list-title">
        <h2>账单明细</h2>
        <small v-if="l.features.invoices">{{ l.basis==='personal' ? '明细保留原金额，统计只计自付部分' : '报销回款按到账日计入收入' }}</small>
      </div>
      <LedgerSelect v-model="order" label="账单排序" placeholder="日期从新到旧"
        :options="{oldest:'日期从旧到新',large:'金额从大到小',small:'金额从小到大'}"/>
    </header>
    <BillRows v-if="amountOrder" :bills="visible" full-date/>
    <template v-else v-for="[date, rows] in groups" :key="date">
      <div class="day">{{ date }} · {{ '周' + '日一二三四五六'[new Date(date+'T00:00:00').getDay()] }}</div>
      <BillRows :bills="rows || []"/>
    </template>
    <button v-if="filtered.length > limit" class="more" @click="limit += 80">加载更多</button>
  </section>
  <div v-else class="card empty"><Glyph name="bills"/>{{ l.bills.length ? '没有符合条件的账单' : '还没有账单' }}
    <button v-if="l.bills.length" @click="reset">清除筛选</button><button v-else @click="l.edit()">记第一笔</button>
  </div>
</template>
