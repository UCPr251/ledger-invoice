<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { formatFen } from "@/domain/money.ts"
import { placeCategories } from "@/domain/match.ts"
import type { Bill, BillType, Category, CustomIcon } from "@/domain/model.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import BillSheet from "@/ui/BillSheet.vue"
import IconMark from "@/ui/IconMark.vue"

const props = defineProps<{
  repo: LedgerRepository
  mobile: boolean
}>()

const categories = ref<Category[]>([])
const icons = ref<CustomIcon[]>([])
const bills = ref<Bill[]>([])
const error = ref("")
const ready = ref(false)
const sheetOpen = ref(false)
const editing = ref<Bill | null>(null)

const from = ref("")
const to = ref("")
const typeFilter = ref<"" | BillType>("")
const categoryId = ref("")
const invoiceFilter = ref<"" | "yes" | "no">("")

const categoryOptions = computed(() => placeCategories(categories.value))
const categoryNames = computed(() => new Map(categories.value.map((item) => [item.id, item.name])))

onMounted(() => {
  void init()
})

async function init() {
  try {
    const [cats, iconList] = await Promise.all([
      props.repo.loadCategories(),
      props.repo.loadIcons(),
    ])
    categories.value = cats.value
    icons.value = iconList.value
    ready.value = true
    await search()
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

async function search() {
  error.value = ""
  try {
    const query: {
      from?: string
      to?: string
      type?: BillType
      categoryId?: string
      hasInvoice?: boolean
    } = {}
    if (from.value) query.from = from.value
    if (to.value) query.to = to.value
    if (typeFilter.value) query.type = typeFilter.value
    if (categoryId.value) query.categoryId = categoryId.value
    if (invoiceFilter.value === "yes") query.hasInvoice = true
    if (invoiceFilter.value === "no") query.hasInvoice = false
    const loaded = await props.repo.searchBills(query)
    bills.value = loaded.value.slice().sort((left, right) => {
      if (left.date !== right.date) return left.date < right.date ? 1 : -1
      return left.id < right.id ? 1 : -1
    })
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
  void search()
}

</script>

<template>
  <section class="board bill-board">
    <div class="board__scroll">
      <header class="pane__bar">
        <h1>账单</h1>
        <button v-if="!mobile" type="button" class="b3-button" @click="openCreate">记一笔</button>
      </header>
      <form class="filters" @submit.prevent="search">
        <label class="field">
          <span>起</span>
          <input v-model="from" class="b3-text-field" type="date">
        </label>
        <label class="field">
          <span>止</span>
          <input v-model="to" class="b3-text-field" type="date">
        </label>
        <label class="field">
          <span>收支</span>
          <select v-model="typeFilter" class="b3-text-field">
            <option value="">全部</option>
            <option value="expense">支出</option>
            <option value="income">收入</option>
          </select>
        </label>
        <label class="field">
          <span>类别</span>
          <select v-model="categoryId" class="b3-text-field">
            <option value="">全部</option>
            <option v-for="item in categoryOptions" :key="item.category.id" :value="item.category.id">
              {{ "\u3000".repeat(item.depth) }}{{ item.category.name }}
            </option>
          </select>
        </label>
        <label class="field">
          <span>发票</span>
          <select v-model="invoiceFilter" class="b3-text-field">
            <option value="">全部</option>
            <option value="yes">有发票</option>
            <option value="no">无发票</option>
          </select>
        </label>
        <button type="submit" class="b3-button b3-button--outline">筛选</button>
      </form>
      <p v-if="error" class="error">{{ error }}</p>
      <ul v-if="ready" class="bill-list">
        <li v-for="bill in bills" :key="bill.id">
          <button type="button" class="bill-row" @click="openEdit(bill)">
            <span class="bill-row__date">{{ bill.date }}</span>
            <IconMark :icon="categories.find((item) => item.id === bill.categoryId)?.icon ?? ''" :custom-icons="icons" />
            <span class="bill-row__name">
              {{ categoryNames.get(bill.categoryId) ?? "未分类" }}
              <span v-if="bill.remark" class="muted"> · {{ bill.remark }}</span>
            </span>
            <span v-if="bill.invoiceIds.length > 0" class="bill-row__tag">票</span>
            <span class="bill-row__amount" :class="{ 'is-income': bill.type === 'income' }">
              {{ bill.type === "expense" ? "-" : "+" }}{{ formatFen(bill.amountFen) }}
            </span>
          </button>
        </li>
      </ul>
      <p v-if="ready && bills.length === 0" class="muted">没有符合条件的账单</p>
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
