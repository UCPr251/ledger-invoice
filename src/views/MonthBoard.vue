<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { currentMonthKey, monthRange } from "@/domain/bills/dates.ts"
import { formatFen } from "@/domain/money/money.ts"
import type { Bill, Category, CustomIcon, Settings } from "@/domain/model.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import BillSheet from "@/components/BillSheet.vue"
import BudgetProgressChart from "@/components/charts/BudgetProgressChart.vue"
import CategoryPieChart from "@/components/charts/CategoryPieChart.vue"
import DailyLinesChart from "@/components/charts/DailyLinesChart.vue"
import IconMark from "@/components/IconMark.vue"
import { MoneyError, parseYuanToFen } from "@/domain/money/money.ts"

const props = defineProps<{
  repo: LedgerRepository
  mobile: boolean
}>()

const categories = ref<Category[]>([])
const icons = ref<CustomIcon[]>([])
const settings = ref<Settings>({ budgetFen: null })
const recentBills = ref<Bill[]>([])
const expenseFen = ref(0)
const incomeFen = ref(0)
const selfExpense = ref(new Map<string, number>())
const byDate = ref(new Map<string, { expenseFen: number, incomeFen: number }>())
const trendMonth = ref(currentMonthKey())
const error = ref("")
const ready = ref(false)
const sheetOpen = ref(false)
const editing = ref<Bill | null>(null)
const budgetDraft = ref("")
const budgetError = ref("")
const showBudgetForm = ref(false)

const month = computed(() => currentMonthKey())
const categoryNames = computed(() => new Map(categories.value.map((item) => [item.id, item.name])))
const budgetFen = computed(() => settings.value.budgetFen)
const remainingFen = computed(() => {
  if (budgetFen.value === null) return null
  return Math.max(0, budgetFen.value - expenseFen.value)
})
const overFen = computed(() => {
  if (budgetFen.value === null) return 0
  if (expenseFen.value <= budgetFen.value) return 0
  return expenseFen.value - budgetFen.value
})

onMounted(() => {
  void reload()
})

async function reload() {
  error.value = ""
  try {
    const range = monthRange(month.value)
    const [cats, iconsLoaded, settingsLoaded, summary, bills] = await Promise.all([
      props.repo.loadCategories(),
      props.repo.loadIcons(),
      props.repo.loadSettings(),
      props.repo.summarize({ from: range.from, to: range.to }),
      props.repo.searchBills({ from: range.from, to: range.to }),
    ])
    categories.value = cats.value
    icons.value = iconsLoaded.value
    settings.value = settingsLoaded.value
    expenseFen.value = summary.value.expenseFen
    incomeFen.value = summary.value.incomeFen
    const self = new Map<string, number>()
    for (const item of summary.value.byCategory) self.set(item.categoryId, item.expenseFen)
    selfExpense.value = self
    const dates = new Map<string, { expenseFen: number, incomeFen: number }>()
    for (const item of summary.value.byDate) {
      dates.set(item.date, { expenseFen: item.expenseFen, incomeFen: item.incomeFen })
    }
    byDate.value = dates
    recentBills.value = bills.value
      .slice()
      .sort((left, right) => {
        if (left.date !== right.date) return left.date < right.date ? 1 : -1
        return left.id < right.id ? 1 : -1
      })
      .slice(0, 12)
    trendMonth.value = month.value
    ready.value = true
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

async function reloadTrend() {
  try {
    const range = monthRange(trendMonth.value)
    const summary = await props.repo.summarize({ from: range.from, to: range.to })
    const dates = new Map<string, { expenseFen: number, incomeFen: number }>()
    for (const item of summary.value.byDate) {
      dates.set(item.date, { expenseFen: item.expenseFen, incomeFen: item.incomeFen })
    }
    byDate.value = dates
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

function openCreate() {
  editing.value = null
  sheetOpen.value = true
}

function openEdit(bill: Bill) {
  editing.value = bill
  sheetOpen.value = true
}

function onSaved() {
  void reload()
}

function openBudget() {
  budgetError.value = ""
  budgetDraft.value = budgetFen.value === null ? "" : formatFen(budgetFen.value)
  showBudgetForm.value = true
}

async function saveBudget() {
  budgetError.value = ""
  let fen: number | null = null
  const raw = budgetDraft.value.trim()
  if (raw) {
    try {
      fen = parseYuanToFen(raw)
    } catch (caught) {
      budgetError.value = caught instanceof MoneyError ? caught.message : "金额格式非法"
      return
    }
  } else {
    budgetError.value = "请填写预算金额"
    return
  }
  try {
    await props.repo.saveSettings({ budgetFen: fen })
    settings.value = { budgetFen: fen }
    showBudgetForm.value = false
  } catch (caught) {
    budgetError.value = caught instanceof Error ? caught.message : String(caught)
  }
}

</script>

<template>
  <section class="board month-board">
    <div class="board__scroll">
      <h1>本月</h1>
      <p v-if="error" class="error">{{ error }}</p>
      <template v-if="ready">
        <dl class="stat-grid">
          <div><dt>支出</dt><dd>{{ formatFen(expenseFen) }} 元</dd></div>
          <div><dt>收入</dt><dd>{{ formatFen(incomeFen) }} 元</dd></div>
          <div v-if="budgetFen !== null">
            <dt>预算剩余</dt>
            <dd>{{ formatFen(remainingFen ?? 0) }} 元</dd>
          </div>
          <div v-if="overFen > 0" class="is-over">
            <dt>超支</dt>
            <dd>{{ formatFen(overFen) }} 元</dd>
          </div>
        </dl>
        <p v-if="!showBudgetForm" class="budget-cta">
          <button type="button" class="b3-button b3-button--outline" @click="openBudget">
            {{ budgetFen === null ? "设置每月预算" : "修改每月预算" }}
          </button>
        </p>
        <div v-if="showBudgetForm" class="budget-form">
          <label class="field">
            <span>每月预算（元）</span>
            <input v-model="budgetDraft" class="b3-text-field" type="text" inputmode="decimal">
          </label>
          <p v-if="budgetError" class="error">{{ budgetError }}</p>
          <div class="inline-actions">
            <button type="button" class="b3-button b3-button--outline" @click="showBudgetForm = false">取消</button>
            <button type="button" class="b3-button" @click="saveBudget">保存预算</button>
          </div>
        </div>
        <BudgetProgressChart :expense-fen="expenseFen" :budget-fen="budgetFen" />
        <CategoryPieChart :categories="categories" :self-expense="selfExpense" />
        <DailyLinesChart v-model:month-key="trendMonth" :by-date="byDate" @update:month-key="reloadTrend" />
        <h2>最近账单</h2>
        <ul class="bill-list">
          <li v-for="bill in recentBills" :key="bill.id">
            <button type="button" class="bill-row" @click="openEdit(bill)">
              <span class="bill-row__date">{{ bill.date }}</span>
              <IconMark :icon="categories.find((item) => item.id === bill.categoryId)?.icon ?? ''" :custom-icons="icons" />
              <span class="bill-row__name">{{ categoryNames.get(bill.categoryId) ?? "未分类" }}</span>
              <span class="bill-row__amount" :class="{ 'is-income': bill.type === 'income' }">
                {{ bill.type === "expense" ? "-" : "+" }}{{ formatFen(bill.amountFen) }}
              </span>
            </button>
          </li>
        </ul>
        <p v-if="recentBills.length === 0" class="muted">本月还没有账单</p>
      </template>
      <p v-if="!mobile" class="desktop-cta">
        <button type="button" class="b3-button" @click="openCreate">记一笔</button>
      </p>
    </div>
    <div v-if="mobile" class="thumb">
      <button type="button" class="b3-button" @click="openCreate">记一笔</button>
    </div>
    <BillSheet
      :open="sheetOpen"
      :bill="editing"
      :categories="categories"
      :icons="icons"
      :repo="repo"
      @close="sheetOpen = false"
      @saved="onSaved"
      @deleted="onSaved"
    />
  </section>
</template>
