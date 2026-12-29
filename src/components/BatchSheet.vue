<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue"
import { message, money, useLedger } from "@/app/ledger.ts"
import { readInvoice, type InvoicePrefill } from "@/services/invoice-flow.ts"
import { InvoiceMatches } from "@/domain/invoices/duplicates.ts"
import ProgressFields from "./ProgressFields.vue"
import {draftProgress} from "@/domain/bills/workflow.ts"
import { reviewBatch } from "@/app/invoice-review.ts"
import DuplicateConfirm from "./DuplicateConfirm.vue"
import InvoiceWarning from "./InvoiceWarning.vue"
import { uniqueTripForDate } from "@/domain/bills/trip-days.ts"
import type { Bill, BillType, InvoiceMeta, Progress, Trip } from "@/domain/model.ts"
import type { InvoiceIndexRow } from "@/storage/normalize.ts"
import type { BatchEntry } from "@/storage/repository.ts"
import { addFen, parseYuanToFen } from "@/domain/money/money.ts"
import DateField from "./DateField.vue"
import TripField from "./TripField.vue"
import LedgerSelect from "./LedgerSelect.vue"
import Sheet from "./Sheet.vue"
import InvoicePreview from "./InvoicePreview.vue"
import Glyph from "./Glyph.vue"

interface Group { first: number, previous?: InvoiceIndexRow, progress: Progress|null }
interface Draft {
  source: File
  invoice: InvoiceMeta
  info: InvoicePrefill
  group: Group
  target?:Bill
  index: number
  duplicate: boolean
  checked: boolean
  type: BillType
  amount: string
  date: string
  tripId: string
  category: string
  remark: string
}

const props = defineProps<{ files: File[] }>()
const l = useLedger()
const rows = ref<Draft[]>([])
const failures = ref<string[]>([])
const reviews = computed(() => reviewBatch(rows.value, l.reviewIndex, {
  matching:l.matching, similar:l.features.similar,
}))
function advice(row: Draft) { return reviews.value.get(row.index)! }
function matchedBy(row: Draft) {
  const previous = row.group.previous
  if (previous) return row.invoice.contentHash === previous.contentHash ? "file" : "number"
}
function blocked(row: Draft) {
  const previous = row.group.previous
  return !!previous && (previous.progress?.state === "paid" || l.claimMap.has(previous.id))
}
const progress = ref(0)
const reading = computed(() => progress.value < props.files.length)
const error = ref("")
const busy = ref(false)
const preview = shallowRef<Draft>()
const selected = computed(() => rows.value.filter(row => row.checked))
const newBills = computed(() => selected.value.filter(row => !row.target))
const commonTrip = computed(() => {
  const first = newBills.value[0]?.tripId
  return newBills.value.every(row => row.tripId === first) ? first : undefined
})
const tripPlaceholder = computed(() => {
  if (commonTrip.value !== undefined) return "不关联行程"
  const missing = newBills.value.filter(row => !row.tripId).length
  return missing ? `已关联 ${newBills.value.length - missing} 笔 · ${missing} 笔未关联` : "已分别选择行程"
})
const suggestions = computed(() => {
  const matches: {row: Draft, trip: Trip}[] = []
  for (const row of newBills.value) {
    if (row.tripId) continue
    const trip = uniqueTripForDate(l.trips, row.date, l.today)
    if (trip) matches.push({row, trip})
  }
  return matches
})
const suggestedName = computed(() => {
  const first = suggestions.value[0]?.trip
  return first && suggestions.value.every(({trip}) => trip.id === first.id) ? first.name : ""
})
function fillMatches() {
  for (const {row, trip} of suggestions.value) row.tripId = trip.id
}
function assignTrip(tripId: string) {
  for (const row of newBills.value) row.tripId = tripId
}
const repeats = computed(() => rows.value.filter(row => row.duplicate).length)
const linkCount = computed(()=>selected.value.filter(row=>row.target).length)
const warned = computed(() => selected.value.filter(row => advice(row).needsConfirmation))
const confirming = ref(false)
const toolbar = ref<HTMLElement>()
const filter = ref<"all" | "repeat" | "similar">("all")
const editing = ref<number>()
function isSimilar(row: Draft) {
  const check = advice(row)
  return !!(check.similar.length || check.similarTo || check.similarLinked || check.similarRepeat)
}
const similarRows = computed(() => rows.value.filter(isSimilar))
// 金额暂时清空或日期尚未填完时，保留正在编辑的卡片和输入焦点。
const shown = computed(() => filter.value === "repeat" ? rows.value.filter(row => row.duplicate)
  : filter.value === "similar" ? rows.value.filter(row => row.index === editing.value || isSimilar(row)) : rows.value)
function show(key: typeof filter.value) {
  editing.value = undefined
  filter.value = key
  toolbar.value?.parentElement?.scrollTo(0,0)
}
function skipRepeated() {
  for (const row of warned.value) row.checked = false
  confirming.value = false
  show("all")
}
const summary = computed(() => {
  const totals = {income:0, expense:0}
  const linked=new Set<string>()
  for (const row of selected.value) {
    if (blocked(row)) return {problem:"第 "+row.index+" 项已到账或已纳入报销单，不能追加支出",totals}
    if (row.target && linked.has(row.target.id)) return {problem:"同一账单只能补一张票",totals}
    if (row.target) linked.add(row.target.id)
    try {
      totals[row.type] = addFen(totals[row.type],row.target?.amountFen ?? parseYuanToFen(row.amount))
    } catch (e) { return {problem:"第 " + row.index + " 项 · " + message(e),totals} }
    if (row.target) continue
    if (!row.date) return {problem:"请填写第 " + row.index + " 项的日期",totals}
    if (row.tripId && !l.tripMap.has(row.tripId)) return {problem:"请重新选择第 " + row.index + " 项的行程",totals}
    if (row.category && !l.categoryMap.has(row.category)) return {problem:"请重新选择第 " + row.index + " 项的类别",totals}
  }
  return {problem:"",totals}
})
let closed = false
onBeforeUnmount(() => { closed = true })
onMounted(async () => {
  const matches = new InvoiceMatches<Group>()
  for (const previous of l.invoices) matches.add(previous, {first:0,previous,progress:previous.progress})
  const {categories,rules,invoiceDate} = l
  for (const source of props.files) {
    const index = progress.value + 1
    try {
      const {invoice,prefill:info} = await readInvoice(source,categories,rules,true,invoiceDate)
      if (closed) return
      const existing = matches.find(invoice)
      const group = existing ?? {first:index,progress:draftProgress()}
      if (!group.first) group.first = index
      matches.add(invoice,group)
      rows.value.push({
        index, source, invoice, info, group, type:"expense", duplicate:!!existing,
        checked:!existing && !info.multiple, date:info.date, amount:info.amountYuan,
        category:info.categoryId, remark:info.remark, tripId:"",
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
async function save(confirmed = false) {
  confirming.value = false
  if (busy.value || reading.value || !selected.value.length || summary.value.problem) return
  if (warned.value.length && !confirmed) {
    confirming.value = true
    return
  }
  busy.value = true
  error.value = ""
  try {
    if (l.error) throw new Error(l.error)
    const entries: BatchEntry[] = selected.value.map(row => ({
      source:row.source, invoice:row.invoice, previous:row.group.previous, progress:row.type==="expense" ? row.group.progress : null,
      original:row.target,
      bill: row.target ?? {
        ...(row.tripId ? {tripId:row.tripId} : {}),
        id:crypto.randomUUID(), type:row.type, date:row.date, amountFen:parseYuanToFen(row.amount),
        categoryId:row.category, categorySource:row.category === row.info.categoryId ? row.info.categorySource : "manual",
        remark:row.remark.trim(), invoiceId:row.invoice.id,
      },
    }))
    await l.repo.saveInvoiceBatch(entries)
    const linked = entries.filter(e=>e.original).length
    await l.saved("新增 " + (entries.length-linked) + " 笔，补票 "+linked+" 笔 · 「" + l.bookName + "」",entries.map(item => item.bill.date).sort().reverse())
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <Sheet v-show="!preview && !confirming" class="import-review" title="批量挂票记账" :busy="busy" prevent-escape @close="l.close">
    <div ref="toolbar" class="review-toolbar">
      <div class="line">
        <div class="grow">
          <strong>{{ l.bookName }}</strong>
          <small role="status">{{ reading ? '正在识别 ' + progress + ' / ' + files.length : '共 ' + files.length + ' 份 · 已选 ' + selected.length + ' 份' }}</small>
        </div>
        <button class="link" :disabled="busy || reading" @click="choose(true)">只选新票</button>
        <button class="link" :disabled="busy || reading" @click="choose(false)">清空选择</button>
      </div>
      <div v-if="!reading && (repeats || similarRows.length || filter !== 'all')" class="duplicate-filter" role="group" aria-label="核对发票">
        <button :aria-pressed="filter==='all'" @click="show('all')">全部 {{ rows.length }}</button>
        <button v-if="repeats" :aria-pressed="filter==='repeat'" @click="show('repeat')">重复发票 {{ repeats }}</button>
        <button v-if="similarRows.length || filter==='similar'" :aria-pressed="filter==='similar'" @click="show('similar')">相似账单 {{ similarRows.length }}</button>
      </div>
      <small v-if="filter !== 'all'">筛选只影响显示，保存时包含全部勾选项。</small>
    </div>
    <div v-if="filter==='all' && l.features.trips && !reading && newBills.length" class="field trip-field" :inert="busy">
      <div class="line trip-caption">
        <span>统一指定行程 · {{ newBills.length }} 笔</span>
        <button v-if="suggestions.length" class="trip-fill" type="button" title="只填入已勾选、未选行程且日期唯一匹配的新账单" @click="fillMatches">
          <Glyph name="trips"/><span>{{ suggestedName ? '填入 '+suggestedName : '按日期填入' }}</span> {{ suggestions.length }} 笔
        </button>
      </div>
      <div class="line">
        <LedgerSelect :model-value="commonTrip ?? ''" label="批量所属行程" :options="l.tripOptions"
          :placeholder="tripPlaceholder" @update:model-value="assignTrip"/>
        <button v-if="commonTrip === undefined" class="link" @click="assignTrip('')">清除行程</button>
      </div>
    </div>
    <div v-for="failure in failures" :key="failure" class="error">{{ failure }}</div>
    <div v-if="filter==='similar' && !shown.length" class="empty">没有相似账单<button @click="show('all')">查看全部</button></div>
    <article v-for="row in shown" :key="row.index" class="review-row" :class="{skip: !row.checked, repeated:row.duplicate}"
      :inert="busy" @focusin="editing=row.index">
      <div class="review-head line">
        <label class="line grow">
          <input v-model="row.checked" :disabled="blocked(row) && !row.checked" type="checkbox" :aria-label="'选择第 '+row.index+' 份发票'">
          <b>{{ row.index }}.</b><span :title="row.source.name">{{ row.source.name }}</span>
        </label>
        <span v-if="row.duplicate && !row.checked" class="tag">已跳过</span>
        <button class="link" @click="preview = row"><Glyph name="file"/>预览</button>
      </div>
      <InvoiceWarning :review="advice(row)" :date="row.target?.date ?? row.date" :matched-by="matchedBy(row)" :locked="blocked(row)"/>
      <small v-if="filter==='similar' && !isSimilar(row)">当前内容未匹配到相似账单</small>
      <div v-if="row.target" class="hint">补票 · {{row.target.date}} {{money(row.target.amountFen)}} {{row.target.remark}}，保留原账单信息
        <button class="link" @click="row.target=undefined">改为新增</button>
      </div>
      <div class="review-fields" :class="{linked:row.target}">
        <label class="field">金额（元）<input v-model="row.amount" inputmode="decimal" placeholder="请填含税金额" aria-label="金额（元）"></label>
        <label class="field">账单日<DateField v-model="row.date" label="账单日"/></label>
        <div class="field">类别<LedgerSelect v-model="row.category" label="类别" placeholder="未分类"/></div>
        <small v-if="blocked(row)" class="review-tip">不能追加支出</small>
        <ProgressFields v-else-if="row.type==='expense'" v-model="row.group.progress" compact/>
        <div class="switches" role="group" aria-label="收支类型">
          <button :aria-pressed="row.type==='expense'" @click="row.type='expense'">支出</button>
          <button :aria-pressed="row.type==='income'" @click="row.type='income'">收入</button>
        </div>
        <input v-model="row.remark" class="review-note" placeholder="备注" aria-label="备注">
      </div>
      <TripField v-if="!row.target" v-model="row.tripId" :date="row.date" :label="'第 '+row.index+' 笔所属行程'"/>
      <div v-if="!row.target && !blocked(row) && advice(row).targets.length" class="hint match-list">
        <b>可补到已有账单</b>
        <button v-for="b in advice(row).targets" :key="b.id" class="link" @click="row.target=b; row.checked=true">
          <span>{{b.date}} · {{money(b.amountFen)}} {{b.remark || l.categoryMap.get(b.categoryId)?.name}}</span>补到此笔
        </button>
      </div>
      <small v-if="row.info.multiple" class="review-tip">含多张发票，建议分别导入单张原件。手动勾选将按一笔保存。</small>
      <small v-else-if="!row.info.amountYuan || !row.info.date" class="review-tip">未识别完整，请对照原件填写日期和含税金额。</small>
      <small v-else-if="row.info.activity && row.info.issueDate && row.info.activity.date !== row.info.issueDate">
        {{ row.info.activity.label }} {{ row.info.activity.date }} · 开票日 {{ row.info.issueDate }}
      </small>
    </article>
    <template #footer>
      <p v-if="error || l.error" class="error" role="alert">{{ error || l.error }}</p>
      <div v-if="warned.length" class="risk-bar line" role="status">
        <b>已选 {{ warned.length }} 份重复发票</b>
        <button class="link" :disabled="busy || reading" @click="skipRepeated">取消勾选重复票</button>
      </div>
      <div class="review-total grow" aria-live="polite">
        <span v-if="summary.problem" class="review-tip">{{ summary.problem }}</span>
        <template v-else>
          <span v-if="linkCount">含补票 {{linkCount}} 笔</span>
          <span>支出 <b>{{ money(summary.totals.expense) }}</b></span>
          <span v-if="summary.totals.income" class="income">收入 <b>{{ money(summary.totals.income) }}</b></span>
        </template>
      </div>
      <button :disabled="busy" @click="l.close">取消</button>
      <button class="primary" :disabled="busy || reading || !selected.length || !!summary.problem || !!l.error" @click="save()">
        {{ busy ? '保存中…' : warned.length ? '核对重复票' : '确认保存 ' + selected.length + ' 笔' }}
      </button>
    </template>
  </Sheet>
  <DuplicateConfirm v-if="confirming" @back="confirming=false" @confirm="save(true)">
    <p>已选 {{ selected.length }} 份发票，其中 <b>{{ warned.length }} 份重复</b>。请确认以下账单是否需要保留。</p>
    <div v-for="row in warned" :key="row.index" class="duplicate-list">
      <b>第 {{ row.index }} 份 · {{ row.source.name }}</b>
      <p>{{ row.target ? '补到已有账单' : row.type === 'expense' ? '新增支出' : '新增收入' }} · {{ row.target?.date ?? row.date }} · {{ money(row.target?.amountFen ?? parseYuanToFen(row.amount)) }}</p>
      <small v-if="row.group.previous">{{ advice(row).linked.length ? '该发票已入账' : '账本中已保存此原件' }}</small>
      <small v-else>与所选第 {{ advice(row).repeatOf }} 份发票重复</small>
    </div>
    <button class="link" @click="skipRepeated">取消勾选重复票并返回</button>
  </DuplicateConfirm>
  <InvoicePreview v-if="preview" :file="preview.invoice" :registered-id="preview.group.previous?.id" :source="preview.source" @close="preview = undefined"/>
</template>
