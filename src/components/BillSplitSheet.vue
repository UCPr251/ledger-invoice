<script setup lang="ts">
import { ref, watch } from "vue"
import { MoneyError, addFen, formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import type { Bill, BillType, Category, InvoiceMeta } from "@/domain/model.ts"
import { localToday } from "@/domain/bills/dates.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import { placeCategories } from "@/domain/categories/match.ts"
import { storePendingInvoice, type SplitDraftLine } from "@/services/invoice-flow.ts"

const props = defineProps<{
  open: boolean
  lines: SplitDraftLine[]
  invoiceId: string
  pendingInvoice?: InvoiceMeta | null
  categories: readonly Category[]
  repo: LedgerRepository
  sumWarning: string
}>()

const emit = defineEmits<{
  close: []
  saved: []
}>()

const type = ref<BillType>("expense")
const drafts = ref<SplitDraftLine[]>([])
const error = ref("")
const busy = ref(false)

const categoryOptions = placeCategories(props.categories)

watch(
  () => [props.open, props.lines] as const,
  ([open, lines]) => {
    if (!open) return
    error.value = ""
    drafts.value = lines.map((item) => ({ ...item }))
    type.value = "expense"
  },
  { immediate: true },
)

async function saveAll() {
  error.value = ""
  const built: Bill[] = []
  try {
    for (const line of drafts.value) {
      const amountFen = parseYuanToFen(line.amountYuan)
      const date = line.date || localToday()
      built.push({
        id: crypto.randomUUID(),
        type: type.value,
        date,
        amountFen,
        categoryId: line.categoryId,
        remark: line.remark.trim(),
        invoiceIds: props.invoiceId ? [props.invoiceId] : [],
        categorySource: line.categorySource,
      })
    }
  } catch (caught) {
    error.value = caught instanceof MoneyError ? caught.message : "金额格式非法"
    return
  }
  let check = 0
  try {
    for (const bill of built) check = addFen(check, bill.amountFen)
  } catch (caught) {
    error.value = caught instanceof MoneyError ? caught.message : "金额非法"
    return
  }
  busy.value = true
  try {
    if (props.pendingInvoice && props.invoiceId === props.pendingInvoice.id) {
      await storePendingInvoice(props.repo, props.pendingInvoice)
    }
    for (const bill of built) await props.repo.saveBill(bill)
    emit("saved")
    emit("close")
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    busy.value = false
  }
}

function addRow() {
  drafts.value.push({
    date: localToday(),
    amountYuan: "",
    categoryId: "",
    categorySource: "manual",
    remark: "",
  })
}

</script>

<template>
  <div v-if="open" class="overlay" @click.self="emit('close')">
    <aside class="bill-sheet bill-sheet--wide" role="dialog" aria-modal="true" aria-label="按明细记账">
      <header class="bill-sheet__head">
        <h2>按明细记账</h2>
        <button type="button" class="nav__item" @click="emit('close')">关闭</button>
      </header>
      <div class="bill-sheet__body">
        <label class="field">
          <span>收支</span>
          <select v-model="type" class="b3-text-field">
            <option value="expense">支出</option>
            <option value="income">收入</option>
          </select>
        </label>
        <p v-if="sumWarning" class="warn">{{ sumWarning }}</p>
        <ul class="split-list">
          <li v-for="(line, index) in drafts" :key="index" class="split-row">
            <input v-model="line.date" class="b3-text-field" type="date" aria-label="日期">
            <input v-model="line.amountYuan" class="b3-text-field" type="text" inputmode="decimal" aria-label="金额">
            <select v-model="line.categoryId" class="b3-text-field" aria-label="类别">
              <option value="">不选类别</option>
              <option v-for="item in categoryOptions" :key="item.category.id" :value="item.category.id">
                {{ "\u3000".repeat(item.depth) }}{{ item.category.name }}
              </option>
            </select>
            <input v-model="line.remark" class="b3-text-field" type="text" aria-label="备注">
          </li>
        </ul>
        <button type="button" class="b3-button b3-button--outline" @click="addRow">加一行</button>
        <p v-if="error" class="error">{{ error }}</p>
      </div>
      <footer class="bill-sheet__foot">
        <button type="button" class="b3-button b3-button--outline" :disabled="busy" @click="emit('close')">取消</button>
        <button type="button" class="b3-button" :disabled="busy" @click="saveAll">全部保存</button>
      </footer>
    </aside>
  </div>
</template>
