<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { formatFen } from "@/domain/money/money.ts"
import { placeCategories } from "@/domain/categories/match.ts"
import type { Bill, BillType, Category, CustomIcon } from "@/domain/model.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import BillSheet from "@/components/BillSheet.vue"
import BillSplitSheet from "@/components/BillSplitSheet.vue"
import IconMark from "@/components/IconMark.vue"
import { dropPendingInvoice, importInvoiceFile, type ImportInvoiceResult } from "@/services/invoice-flow.ts"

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
const splitOpen = ref(false)
const editing = ref<Bill | null>(null)
const importSeed = ref<ImportInvoiceResult | null>(null)
const rules = ref<Awaited<ReturnType<LedgerRepository["loadRules"]>>["value"]>([])
const fileInput = ref<HTMLInputElement | null>(null)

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
    const [cats, iconList, ruleList] = await Promise.all([
      props.repo.loadCategories(),
      props.repo.loadIcons(),
      props.repo.loadRules(),
    ])
    categories.value = cats.value
    icons.value = iconList.value
    rules.value = ruleList.value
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
  abandonImport()
  sheetOpen.value = true
}

function openInvoiceImport() {
  fileInput.value?.click()
}

async function onInvoiceFile(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ""
  if (!file) return
  error.value = ""
  abandonImport()
  try {
    importSeed.value = await importInvoiceFile(props.repo, file, categories.value, rules.value)
    editing.value = null
    sheetOpen.value = true
    await search()
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

function abandonImport() {
  const id = importSeed.value?.invoice.id
  if (id) dropPendingInvoice(id)
  importSeed.value = null
}

function closeSheet() {
  sheetOpen.value = false
  if (splitOpen.value) return
  abandonImport()
}

function closeSplit() {
  splitOpen.value = false
  abandonImport()
}

function openSplit() {
  sheetOpen.value = false
  splitOpen.value = true
}

async function openBillById(id: string) {
  error.value = ""
  try {
    const loaded = await props.repo.loadBills()
    const found = loaded.value.find((item) => item.id === id)
    if (!found) {
      error.value = `未找到账单：${id}`
      return
    }
    editing.value = found
    abandonImport()
    sheetOpen.value = true
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

function openEdit(bill: Bill) {
  editing.value = bill
  abandonImport()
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
        <button v-if="!mobile" type="button" class="b3-button b3-button--outline" @click="openInvoiceImport">挂票记账</button>
        <button v-if="!mobile" type="button" class="b3-button" @click="openCreate">记一笔</button>
      </header>
      <input ref="fileInput" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" hidden @change="onInvoiceFile">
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
      <button type="button" class="b3-button b3-button--outline" @click="openInvoiceImport">挂票记账</button>
      <button type="button" class="b3-button" @click="openCreate">记一笔</button>
    </div>
    <BillSheet
      :open="sheetOpen"
      :bill="editing"
      :categories="categories"
      :icons="icons"
      :repo="repo"
      :prefill="importSeed?.prefill ?? null"
      :duplicate-bills="importSeed?.duplicateBills ?? []"
      :duplicate-in-library="importSeed?.duplicateInLibrary ?? false"
      :can-split="!!importSeed && importSeed.splitLines.length > 1"
      :pending-invoice="importSeed?.invoice ?? null"
      @close="closeSheet"
      @saved="onSaved"
      @deleted="onSaved"
      @split="openSplit"
      @open-bill="openBillById"
    />
    <BillSplitSheet
      :open="splitOpen"
      :lines="importSeed?.splitLines ?? []"
      :invoice-id="importSeed?.invoice.id ?? ''"
      :pending-invoice="importSeed?.invoice ?? null"
      :categories="categories"
      :repo="repo"
      :sum-warning="importSeed?.splitSumWarning ?? ''"
      @close="closeSplit"
      @saved="onSaved"
    />
  </section>
</template>
