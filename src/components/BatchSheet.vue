<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue"
import { message, money, useLedger } from "@/app/ledger.ts"
import { readInvoice, type InvoicePrefill } from "@/services/invoice-flow.ts"
import { InvoiceMatches } from "@/domain/invoices/duplicates.ts"
import type { BillType, InvoiceMeta } from "@/domain/model.ts"
import type { InvoiceIndexRow } from "@/storage/normalize.ts"
import type { BatchEntry } from "@/storage/repository.ts"
import { addFen, parseYuanToFen } from "@/domain/money/money.ts"
import DateField from "./DateField.vue"
import LedgerSelect from "./LedgerSelect.vue"
import Sheet from "./Sheet.vue"
import InvoicePreview from "./InvoicePreview.vue"
import Glyph from "./Glyph.vue"

interface Group { first: number, previous?: InvoiceIndexRow, reimbursed: boolean }
interface Draft {
  source: File
  invoice: InvoiceMeta
  info: InvoicePrefill
  group: Group
  index: number
  duplicate: boolean
  checked: boolean
  type: BillType
  amount: string
  date: string
  category: string
  remark: string
}

const props = defineProps<{ files: File[] }>()
const l = useLedger()
const rows = ref<Draft[]>([])
const failures = ref<string[]>([])
const progress = ref(0)
const reading = computed(() => progress.value < props.files.length)
const error = ref("")
const busy = ref(false)
const preview = shallowRef<Draft>()
const selected = computed(() => rows.value.filter(row => row.checked))
const repeats = computed(() => rows.value.filter(row => row.duplicate).length)
const warned = computed(() => selected.value.filter(row => row.duplicate).length)
const summary = computed(() => {
  const totals = {income:0, expense:0}
  for (const row of selected.value) {
    try {
      totals[row.type] = addFen(totals[row.type],parseYuanToFen(row.amount))
    } catch (e) { return {problem:"第 " + row.index + " 项 · " + message(e),totals} }
    if (!row.date) return {problem:"请填写第 " + row.index + " 项的日期",totals}
    if (row.category && !l.categoryMap.has(row.category)) return {problem:"请重新选择第 " + row.index + " 项的类别",totals}
  }
  return {problem:"",totals}
})
let closed = false
onBeforeUnmount(() => { closed = true })
onMounted(async () => {
  const matches = new InvoiceMatches<Group>()
  for (const previous of l.invoices) matches.add(previous, {first:0,previous,reimbursed:previous.reimbursed})
  const {categories,rules,invoiceDate} = l
  for (const source of props.files) {
    const index = progress.value + 1
    try {
      const {invoice,prefill:info} = await readInvoice(source,categories,rules,true,invoiceDate)
      if (closed) return
      const existing = matches.find(invoice)
      const group = existing ?? {first:index,reimbursed:false}
      matches.add(invoice,group)
      rows.value.push({
        index, source, invoice, info, group, type:"expense", duplicate:!!existing,
        checked:!existing && !info.multiple, date:info.date, amount:info.amountYuan,
        category:info.categoryId, remark:info.remark,
      })
    } catch (e) {
      failures.value.push("第 " + index + " 项 " + source.name + " · " + message(e))
    }
    if (closed) return
    progress.value++
  }
})
function choose(fresh: boolean) {
  for (const row of rows.value) row.checked = fresh && !row.duplicate && !row.info.multiple
}
async function save() {
  if (busy.value || reading.value || !selected.value.length || summary.value.problem) return
  busy.value = true
  error.value = ""
  try {
    if (l.error) throw new Error(l.error)
    const entries: BatchEntry[] = selected.value.map(row => ({
      source:row.source, invoice:row.invoice, previous:row.group.previous, reimbursed:row.group.reimbursed,
      bill: {
        id:crypto.randomUUID(), type:row.type, date:row.date, amountFen:parseYuanToFen(row.amount),
        categoryId:row.category, categorySource:row.category === row.info.categoryId ? row.info.categorySource : "manual",
        remark:row.remark.trim(), invoiceIds:[row.invoice.id],
      },
    }))
    await l.repo.saveInvoiceBatch(entries)
    await l.saved("已保存 " + entries.length + " 笔到「" + l.bookName + "」",entries.map(item => item.bill.date).sort().reverse())
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <Sheet v-show="!preview" class="import-review" title="批量挂票记账" :busy="busy" prevent-escape @close="l.close">
    <div class="review-toolbar line">
      <div class="grow">
        <strong>{{ l.bookName }}</strong>
        <small role="status">{{ reading ? '正在识别 ' + progress + ' / ' + files.length : '共 ' + files.length + ' 份 · 重复 ' + repeats + ' 份' }}</small>
      </div>
      <button class="link" :disabled="busy || reading" @click="choose(true)">只选新票</button>
      <button class="link" :disabled="busy || reading" @click="choose(false)">清空选择</button>
    </div>
    <div v-for="failure in failures" :key="failure" class="error">{{ failure }}</div>
    <article v-for="row in rows" :key="row.index" class="review-row" :class="{skip: !row.checked}" :inert="busy">
      <div class="review-head line">
        <label class="line grow">
          <input v-model="row.checked" type="checkbox" :aria-label="'选择第 '+row.index+' 份发票'">
          <b>{{ row.index }}.</b><span :title="row.source.name">{{ row.source.name }}</span>
        </label>
        <span v-if="row.duplicate" class="tag">{{ row.group.previous ? '已入账' : '同第 '+row.group.first+' 份' }}</span>
        <button class="link" @click="preview = row"><Glyph name="file"/>预览</button>
      </div>
      <div class="review-fields">
        <label class="field">金额（元）<input v-model="row.amount" inputmode="decimal" placeholder="请填含税金额" aria-label="金额（元）"></label>
        <label class="field">账单日<DateField v-model="row.date" label="账单日"/></label>
        <div class="field">类别<LedgerSelect v-model="row.category" label="类别" placeholder="未分类"/></div>
        <div class="switches" role="group" aria-label="报销状态">
          <button :aria-pressed="!row.group.reimbursed" @click="row.group.reimbursed=false">待报销</button>
          <button :aria-pressed="row.group.reimbursed" @click="row.group.reimbursed=true">已报销</button>
        </div>
        <div class="switches" role="group" aria-label="收支类型">
          <button :aria-pressed="row.type==='expense'" @click="row.type='expense'">支出</button>
          <button :aria-pressed="row.type==='income'" @click="row.type='income'">收入</button>
        </div>
        <input v-model="row.remark" class="review-note" placeholder="备注" aria-label="备注">
      </div>
      <small v-if="row.info.multiple" class="review-tip">含多张发票，建议分别导入单张原件。手动勾选将按一笔保存。</small>
      <small v-else-if="!row.info.amountYuan || !row.info.date" class="review-tip">未识别完整，请对照原件填写日期和含税金额。</small>
      <small v-else-if="row.info.activity && row.info.issueDate && row.info.activity.date !== row.info.issueDate">
        {{ row.info.activity.label }} {{ row.info.activity.date }} · 开票日 {{ row.info.issueDate }}
      </small>
    </article>
    <template #footer>
      <p v-if="error || l.error" class="error" role="alert">{{ error || l.error }}</p>
      <p v-if="warned" class="warn">已选 {{ warned }} 份重复票，将新增账单并共用原件和报销状态。</p>
      <div class="review-total grow" aria-live="polite">
        <span v-if="summary.problem" class="review-tip">{{ summary.problem }}</span>
        <template v-else>
          <span>支出 <b>{{ money(summary.totals.expense) }}</b></span>
          <span v-if="summary.totals.income" class="income">收入 <b>{{ money(summary.totals.income) }}</b></span>
        </template>
      </div>
      <button :disabled="busy" @click="l.close">取消</button>
      <button class="primary" :disabled="busy || reading || !selected.length || !!summary.problem || !!l.error" @click="save">
        {{ busy ? '保存中…' : '确认保存 ' + selected.length + ' 笔' }}
      </button>
    </template>
  </Sheet>
  <InvoicePreview v-if="preview" :file="preview.invoice" :source="preview.source" @close="preview = undefined"/>
</template>
