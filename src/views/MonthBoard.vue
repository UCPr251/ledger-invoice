<script setup lang="ts">
import { computed, ref } from "vue"
import { monthRange } from "@/domain/bills/dates.ts"
import { summarize } from "@/domain/bills/query.ts"
import {stages} from "@/domain/bills/workflow.ts"
import {expenseTotal} from "@/domain/bills/accounting.ts"
import BasisSwitch from "@/components/BasisSwitch.vue"
import { formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import { message, money, useLedger } from "@/app/ledger.ts"
import TripArt from "@/components/TripArt.vue"
import Glyph from "@/components/Glyph.vue"
import Sheet from "@/components/Sheet.vue"
import BillRows from "@/components/BillRows.vue"
import RangeBars from "@/components/charts/RangeBars.vue"
import CategoryPieChart from "@/components/charts/CategoryPieChart.vue"

const l = useLedger()
const editing = ref(false), saving = ref(false), draft = ref(""), error = ref("")
const currentMonth = computed(() => l.today.slice(0,7))
const tipOpen = ref(false)
const basisTip = computed(() => l.basis === "cash" ? "回款计入到账月" : "回款抵扣原支出")
const period = computed(() => monthRange(l.month))
const original = computed(() => l.bills.filter(b => b.date.startsWith(l.month)))
const bills = computed(() => l.basis === "cash" ? l.visibleBills.filter(b => b.date.startsWith(l.month)) : original.value)
const personal = computed(() => l.measure(original.value,"personal"))
const measured = computed(() => l.basis === "cash" ? bills.value : personal.value)
const summary = computed(() => summarize(measured.value, l.categories, [], {}))
const budgetUsed=computed(()=>expenseTotal(personal.value.filter(b=>b.type==="expense")))
const balance = computed(() => (l.budget ?? 0) - budgetUsed.value)
const percent = computed(() => l.budget ? Math.round(budgetUsed.value / l.budget * 100) : 0)
const net=computed(()=>summary.value.incomeFen-summary.value.expenseFen)
const counts=computed(()=>Object.entries(stages).map(([key,label])=>{
  const state=key as keyof typeof stages
  const rows=original.value.filter(b=>l.finance.progress.get(b.id)?.state===state)
  return {state,label,count:rows.length,total:expenseTotal(rows)}
}))
const outstanding=computed(()=>expenseTotal(l.bills.filter(b=>{
  const p=l.finance.progress.get(b.id)
  return p && p.state!=="paid"
})))
const received=computed(()=>expenseTotal(l.finance.refunds.filter(b=>b.date.startsWith(l.month))))
function move(offset: number) {
  const [y, m] = l.month.split("-").map(Number)
  const date = new Date(y, m - 1 + offset, 1)
  if (date.getFullYear() < 1000 || date.getFullYear() > 9999) return
  l.month = date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2, "0")
}
function openBudget() {
  draft.value = l.budget == null ? "" : formatFen(l.budget)
  error.value = ""
  editing.value = true
}
async function save(clear = false) {
  if (saving.value) return
  saving.value = true
  try {
    const budgetFen = clear ? null : parseYuanToFen(draft.value)
    if (budgetFen === 0) throw new Error("预算需大于 0 元")
    await l.repo.saveSettings({budgetFen})
    l.budget = budgetFen
    editing.value = false
    l.notify(clear ? "已清除预算" : "已更新每月预算")
  } catch (e) { error.value = message(e) }
  finally { saving.value = false }
}
</script>

<template>
  <div class="month-tools line" :class="{'with-basis': l.features.invoices}">
    <div class="actions">
      <button class="square" aria-label="上个月" @click="move(-1)"><Glyph name="left"/></button>
      <h1>
        <span class="month-full">{{ l.month.slice(0,4) }} 年 {{ Number(l.month.slice(5)) }} 月</span>
        <span class="month-short">{{ l.month.replace('-', '.') }}</span>
      </h1>
      <button class="square" aria-label="下个月" @click="move(1)"><Glyph name="right"/></button>
      <button v-if="l.month !== currentMonth" class="bare month-now" aria-label="回本月" @click="l.month = currentMonth">
        <span class="month-full">回本月</span><span class="month-short">今</span>
      </button>
    </div>
    <div v-if="l.features.invoices" class="line basis-header">
      <BasisSwitch/>
      <button class="bare square tip-toggle" :aria-label="'统计说明，'+basisTip" :aria-expanded="tipOpen"
        @click="tipOpen = !tipOpen" @blur="tipOpen = false" @keydown.esc="tipOpen = false"><Glyph name="info"/></button>
      <small :class="{open:tipOpen}">{{ basisTip }}</small>
    </div>
  </div>
  <div class="overview">
    <section class="hero" :class="{wide:!l.features.invoices}">
      <TripArt/>
      <div class="totals">
        <div><span>月支出</span><strong>{{ money(summary.expenseFen) }}</strong></div>
        <div><span>月收入</span><b>{{ money(summary.incomeFen) }}</b></div>
      </div>
      <div class="month-net">月结余 {{net<0?'−':''}}{{money(Math.abs(net))}}</div>
      <button class="budget" :title="l.budget == null ? '设置每月预算' : '修改每月预算'" @click="openBudget">
        <span class="line"><span>每月预算 {{ l.budget === null ? '未设置' : money(l.budget) }}</span>
          <span v-if="l.budget !== null" :class="{ over: balance < 0 }">{{ balance < 0 ? '已超支' : '剩余' }} {{ money(Math.abs(balance)) }}</span>
          <span v-else>设置预算 ›</span>
        </span>
        <span class="track" role="meter" aria-label="预算使用比例" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.min(100, percent)" :aria-valuetext="percent+'%'">
          <i :style="{width: Math.min(100,percent)+'%'}" :class="{ over: balance < 0 }"/>
        </span>
        <small v-if="l.budget">个人支出 {{money(budgetUsed)}} · 已使用 {{ percent }}%</small>
      </button>
    </section>
    <section v-if="l.features.invoices" class="card claims">
      <header class="line"><h2>本月垫付</h2><button class="link" @click="l.navigate('invoices',true)">全部发票<Glyph name="right"/></button></header>
      <div class="claim-counts">
        <button v-for="g in counts" :key="g.state" :data-stage="g.state" @click="l.navigate('bills',true,g.state)">
          <span><i class="dot"/>{{g.label}} · {{g.count}} 笔</span>
          <strong>{{money(g.total)}}</strong>
        </button>
      </div>
      <div class="recovery-totals"><span>当月回款 <b>{{money(received)}}</b></span><button class="link" @click="l.navigate('bills',false,'outstanding')">全部未到账 <b>{{money(outstanding)}}</b><Glyph name="right"/></button></div>
    </section>
    <RangeBars :days="summary.byDate" :period="period" :bills="measured"/>
    <CategoryPieChart :items="summary.byCategory" :total="summary.expenseFen"/>
    <section class="card recent">
      <header class="line"><h2>最近账单</h2><button class="link" @click="l.navigate('bills',true)">全部账单<Glyph name="right"/></button></header>
      <BillRows :bills="bills.slice(0,6)" dated/>
      <div v-if="!bills.length" class="empty"><Glyph name="bills"/>这个月还没有账单<button @click="l.edit()">记第一笔</button></div>
    </section>
  </div>
  <Sheet v-if="editing" title="每月支出预算" :busy="saving" @close="editing = false">
    <label class="field">预算金额（元）<input v-model="draft" autofocus inputmode="decimal" placeholder="0.00" @keydown.enter="save()"></label>
    <small>每月使用同一个预算。按个人支出计算，到账后扣减原支出月份的已收回金额。</small>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template #footer>
      <button v-if="l.budget != null" class="danger" :disabled="saving" @click="save(true)">清除预算</button>
      <button class="primary" :disabled="saving" @click="save()">保存预算</button>
    </template>
  </Sheet>
</template>
