<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { placeCategories } from "@/domain/categories/match.ts"
import { MoneyError, formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import type { Bill, BillType, Category, CustomIcon, InvoiceMeta } from "@/domain/model.ts"
import { localToday } from "@/domain/bills/dates.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import { storePendingInvoice, type InvoicePrefill } from "@/services/invoice-flow.ts"

const props = defineProps<{
  open: boolean
  bill: Bill | null
  categories: readonly Category[]
  icons: readonly CustomIcon[]
  repo: LedgerRepository
  prefill?: InvoicePrefill | null
  duplicateBills?: readonly Bill[]
  duplicateInLibrary?: boolean
  canSplit?: boolean
  pendingInvoice?: InvoiceMeta | null
}>()

const emit = defineEmits<{
  close: []
  saved: []
  deleted: []
  split: []
  openBill: [billId: string]
}>()

const type = ref<BillType>("expense")
const amountYuan = ref("")
const date = ref(localToday())
const categoryId = ref("")
const remark = ref("")
const invoiceIds = ref<string[]>([])
const error = ref("")
const busy = ref(false)
const categoryTouched = ref(false)

const categoryOptions = computed(() => placeCategories(props.categories))

watch(
  () => [props.open, props.bill, props.prefill] as const,
  ([open, bill, prefill]) => {
    if (!open) return
    error.value = ""
    categoryTouched.value = false
    if (bill) {
      type.value = bill.type
      amountYuan.value = formatFen(bill.amountFen)
      date.value = bill.date
      categoryId.value = bill.categoryId
      remark.value = bill.remark
      invoiceIds.value = [...bill.invoiceIds]
      return
    }
    type.value = "expense"
    if (prefill) {
      amountYuan.value = prefill.amountYuan
      date.value = prefill.date || localToday()
      categoryId.value = prefill.categoryId
      remark.value = prefill.remark
      invoiceIds.value = prefill.invoiceId ? [prefill.invoiceId] : []
      categoryTouched.value = prefill.categorySource === "manual"
      return
    }
    amountYuan.value = ""
    date.value = localToday()
    categoryId.value = ""
    remark.value = ""
    invoiceIds.value = []
  },
  { immediate: true },
)

function onCategoryChange() {
  categoryTouched.value = true
}

async function save() {
  error.value = ""
  let amountFen = 0
  try {
    amountFen = parseYuanToFen(amountYuan.value)
  } catch (caught) {
    error.value = caught instanceof MoneyError ? caught.message : "金额格式非法"
    return
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date.value)) {
    error.value = "日期必须是 YYYY-MM-DD"
    return
  }
  const base = props.bill
  const next: Bill = {
    id: base?.id ?? crypto.randomUUID(),
    type: type.value,
    date: date.value,
    amountFen,
    categoryId: categoryId.value,
    remark: remark.value.trim(),
    invoiceIds: [...invoiceIds.value],
    categorySource: base
      ? (categoryTouched.value || base.categoryId !== categoryId.value ? "manual" : base.categorySource)
      : (categoryTouched.value ? "manual" : (props.prefill?.categorySource ?? "manual")),
  }
  busy.value = true
  try {
    if (props.pendingInvoice && invoiceIds.value.includes(props.pendingInvoice.id)) {
      await storePendingInvoice(props.repo, props.pendingInvoice)
    }
    await props.repo.saveBill(next)
    emit("saved")
    emit("close")
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    busy.value = false
  }
}

async function remove() {
  const base = props.bill
  if (!base) return
  if (!confirm("确定删除这笔账单？")) return
  busy.value = true
  error.value = ""
  try {
    await props.repo.deleteBill(base.id, base.date)
    emit("deleted")
    emit("close")
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    busy.value = false
  }
}

</script>

<template>
  <div v-if="open" class="overlay" @click.self="emit('close')">
    <aside class="bill-sheet" role="dialog" aria-modal="true" :aria-label="bill ? '编辑账单' : '记一笔'">
      <header class="bill-sheet__head">
        <h2>{{ bill ? "编辑账单" : "记一笔" }}</h2>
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
        <label class="field">
          <span>金额（元）</span>
          <input v-model="amountYuan" class="b3-text-field" type="text" inputmode="decimal" autocomplete="off">
        </label>
        <label class="field">
          <span>日期</span>
          <input v-model="date" class="b3-text-field" type="date">
        </label>
        <label class="field">
          <span>类别</span>
          <select v-model="categoryId" class="b3-text-field" @change="onCategoryChange">
            <option value="">不选类别</option>
            <option v-for="item in categoryOptions" :key="item.category.id" :value="item.category.id">
              {{ "\u3000".repeat(item.depth) }}{{ item.category.name }}
            </option>
          </select>
        </label>
        <label class="field">
          <span>备注</span>
          <input v-model="remark" class="b3-text-field" type="text" autocomplete="off">
        </label>
        <div v-if="invoiceIds.length > 0" class="field">
          <span>已挂发票</span>
          <ul class="invoice-ids">
            <li v-for="id in invoiceIds" :key="id">{{ id }}</li>
          </ul>
        </div>
        <p v-if="duplicateInLibrary && (!duplicateBills || duplicateBills.length === 0)" class="warn">
          该发票文件已在库中，仍可保存
        </p>
        <div v-if="duplicateBills && duplicateBills.length > 0" class="dup-note">
          <p class="warn">该发票已入账，仍可保存</p>
          <ul class="dup-list">
            <li v-for="item in duplicateBills" :key="item.id">
              <button type="button" class="linkish" @click="emit('openBill', item.id)">
                {{ item.date }} · {{ formatFen(item.amountFen) }} 元
              </button>
            </li>
          </ul>
        </div>
        <p v-if="error" class="error">{{ error }}</p>
      </div>
      <footer class="bill-sheet__foot">
        <button
          v-if="canSplit && !bill"
          type="button"
          class="b3-button b3-button--outline"
          :disabled="busy"
          @click="emit('split')"
        >按明细拆开</button>
        <button type="button" class="b3-button b3-button--outline" :disabled="busy" @click="emit('close')">取消</button>
        <button type="button" class="b3-button b3-button--text error" :disabled="busy || !bill" @click="remove">删除</button>
        <button type="button" class="b3-button" :disabled="busy" @click="save">保存</button>
      </footer>
    </aside>
  </div>
</template>
