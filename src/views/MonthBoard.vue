<script setup lang="ts">
import { computed, ref } from "vue"
import { currentMonthKey, monthRange } from "@/domain/bills/dates.ts"
import { summarize } from "@/domain/bills/query.ts"
import { invoiceGroups, sumGroups } from "@/domain/invoices/register.ts"
import { formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import { message, money, useLedger } from "@/app/ledger.ts"
import TripArt from "@/components/TripArt.vue"
import Glyph from "@/components/Glyph.vue"
import Sheet from "@/components/Sheet.vue"
import BillRows from "@/components/BillRows.vue"
import DailyLinesChart from "@/components/charts/DailyLinesChart.vue"
import CategoryPieChart from "@/components/charts/CategoryPieChart.vue"

const l = useLedger()
const editing = ref(false), saving = ref(false), draft = ref(""), error = ref("")
const period = computed(() => monthRange(l.month))
const bills = computed(() => l.bills.filter(b => b.date.startsWith(l.month)))
const summary = computed(() => summarize(bills.value, l.categories, [], {}))
const groups = computed(() => invoiceGroups(bills.value, l.invoices, period.value))
const pending = computed(() => groups.value.filter(g => !g.invoice.reimbursed))
const paid = computed(() => groups.value.filter(g => g.invoice.reimbursed))
const balance = computed(() => (l.budget ?? 0) - summary.value.expenseFen)
const percent = computed(() => l.budget ? Math.round(summary.value.expenseFen / l.budget * 100) : 0)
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
  <div class="month-tools line">
    <div class="actions">
      <button class="square" aria-label="上个月" @click="move(-1)"><Glyph name="left"/></button>
      <h1>{{ l.month.slice(0,4) }} 年 {{ Number(l.month.slice(5)) }} 月</h1>
      <button class="square" aria-label="下个月" @click="move(1)"><Glyph name="right"/></button>
      <button v-if="l.month !== currentMonthKey()" class="bare" @click="l.month = currentMonthKey()">回本月</button>
    </div>
    <button class="bare" @click="openBudget"><Glyph name="edit"/>{{ l.budget == null ? '设置预算' : '修改预算' }}</button>
  </div>
  <div class="overview">
    <section class="hero" :class="{wide:!l.features.invoices}">
      <TripArt/>
      <div class="totals">
        <div><span>月支出</span><strong>{{ money(summary.expenseFen) }}</strong></div>
        <div><span>月收入</span><b>{{ money(summary.incomeFen) }}</b></div>
      </div>
      <button class="budget" @click="openBudget">
        <span class="line"><span>每月预算 {{ l.budget === null ? '未设置' : money(l.budget) }}</span>
          <span v-if="l.budget !== null" :class="{ over: balance < 0 }">{{ balance < 0 ? '已超支' : '剩余' }} {{ money(Math.abs(balance)) }}</span>
          <span v-else>设置预算 ›</span>
        </span>
        <span class="track" role="meter" aria-label="预算使用比例" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.min(100, percent)" :aria-valuetext="percent+'%'">
          <i :style="{width: Math.min(100,percent)+'%'}" :class="{ over: balance < 0 }"/>
        </span>
        <small v-if="l.budget">已使用 {{ percent }}%</small>
      </button>
    </section>
    <section v-if="l.features.invoices" class="card claims">
      <header class="line"><h2>发票报销</h2><button class="link" @click="l.navigate('invoices', true)">全部发票<Glyph name="right"/></button></header>
      <div class="claim-counts">
        <button v-for="(group, idx) in [pending,paid]" :key="idx" @click="l.navigate('invoices',true,idx ? 'paid' : 'pending')">
          <span><i class="dot"/>{{ idx ? '已报销' : '待报销' }} · {{ group.length }} 张</span>
          <strong>{{ money(sumGroups(group)) }}</strong>
        </button>
      </div>
      <div class="track"><i :style="{width: (groups.length ? paid.length / groups.length * 100 : 0) + '%'}"/></div>
      <small>{{ groups.length ? '本月已报销 ' + paid.length + ' / ' + groups.length + ' 张' : '本月还没有挂票账单' }}</small>
    </section>
    <DailyLinesChart :days="summary.byDate" :end="Number(period.to.slice(-2))"/>
    <CategoryPieChart :items="summary.byCategory" :total="summary.expenseFen"/>
    <section class="card recent">
      <header class="line"><h2>最近账单</h2><button class="link" @click="l.navigate('bills',true)">全部账单<Glyph name="right"/></button></header>
      <BillRows :bills="bills.slice(0,6)" dated/>
      <div v-if="!bills.length" class="empty"><Glyph name="bills"/>这个月还没有账单<button @click="l.edit()">记第一笔</button></div>
    </section>
  </div>
  <Sheet v-if="editing" title="每月支出预算" :busy="saving" @close="editing = false">
    <label class="field">预算金额（元）<input v-model="draft" autofocus inputmode="decimal" placeholder="0.00" @keydown.enter="save()"></label>
    <small>每个月使用同一个预算，只计算支出。</small>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template #footer>
      <button v-if="l.budget != null" class="danger" :disabled="saving" @click="save(true)">清除预算</button>
      <button class="primary" :disabled="saving" @click="save()">保存预算</button>
    </template>
  </Sheet>
</template>
