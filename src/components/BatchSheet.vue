<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue"
import { message, money, useLedger } from "@/app/ledger.ts"
import { readInvoice, type InvoicePrefill } from "@/services/invoice-flow.ts"
import { InvoiceMatches } from "@/domain/invoices/duplicates.ts"
import ProgressFields from "./ProgressFields.vue"
import {draftProgress,pendingMatches,similarBills,type Candidate} from "@/domain/bills/workflow.ts"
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
const advice = computed(()=>{
  const earlier:(Candidate & {index:number})[]=[]
  const result = new Map<number,{targets:Bill[],similar:string}>()
  for (const row of rows.value) {
    let amountFen=0
    try {amountFen=parseYuanToFen(row.amount)} catch {continue}
    const input={amountFen,type:row.type,date:row.date,categoryId:row.category,index:row.index,id:row.invoice.id}
    const targets=l.matching ? pendingMatches(l.bills,input) : []
    let similar=""
    if (l.features.similar && !row.duplicate && !row.target) {
      const prior=similarBills(l.bills,input).find(b=>!targets.includes(b))
      const same=similarBills(earlier,input)[0]
      if (prior) similar="账本中有相似记录 · "+prior.date+" "+money(prior.amountFen)+" "+prior.remark
      else if (same) similar="与第 "+same.index+" 项相似，请核对"
    }
    result.set(row.index,{targets,similar})
    if (row.checked) earlier.push(input)
  }
  return result
})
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
const warned = computed(() => selected.value.filter(row => row.duplicate).length)
const summary = computed(() => {
  const totals = {income:0, expense:0}
  const linked=new Set<string>()
  for (const row of selected.value) {
    const existing=row.group.previous
    if (existing && (existing.progress?.state==="paid" || l.claimMap.has(existing.id))) return {problem:"第 "+row.index+" 项已到账或已纳入报销单，不能追加支出",totals}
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
async function save() {
  if (busy.value || reading.value || !selected.value.length || summary.value.problem) return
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
  <Sheet v-show="!preview" class="import-review" title="批量挂票记账" :busy="busy" prevent-escape @close="l.close">
    <div class="review-toolbar line">
      <div class="grow">
        <strong>{{ l.bookName }}</strong>
        <small role="status">{{ reading ? '正在识别 ' + progress + ' / ' + files.length : '共 ' + files.length + ' 份 · 重复 ' + repeats + ' 份' }}</small>
      </div>
      <button class="link" :disabled="busy || reading" @click="choose(true)">只选新票</button>
      <button class="link" :disabled="busy || reading" @click="choose(false)">清空选择</button>
    </div>
    <div v-if="l.features.trips && !reading && newBills.length" class="field trip-field" :inert="busy">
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
    <article v-for="row in rows" :key="row.index" class="review-row" :class="{skip: !row.checked}" :inert="busy">
      <div class="review-head line">
        <label class="line grow">
          <input v-model="row.checked" type="checkbox" :aria-label="'选择第 '+row.index+' 份发票'">
          <b>{{ row.index }}.</b><span :title="row.source.name">{{ row.source.name }}</span>
        </label>
        <span v-if="row.duplicate" class="tag">{{ row.group.previous ? '已入账' : '同第 '+row.group.first+' 份' }}</span>
        <button class="link" @click="preview = row"><Glyph name="file"/>预览</button>
      </div>
      <div v-if="row.target" class="hint">补票 · {{row.target.date}} {{money(row.target.amountFen)}} {{row.target.remark}}，保留原账单信息
        <button class="link" @click="row.target=undefined">改为新增</button>
      </div>
      <div class="review-fields" :class="{linked:row.target}">
        <label class="field">金额（元）<input v-model="row.amount" inputmode="decimal" placeholder="请填含税金额" aria-label="金额（元）"></label>
        <label class="field">账单日<DateField v-model="row.date" label="账单日"/></label>
        <div class="field">类别<LedgerSelect v-model="row.category" label="类别" placeholder="未分类"/></div>
        <small v-if="row.group.previous && (l.claimMap.has(row.group.previous.id) || row.group.previous.progress?.state==='paid')" class="warn">已纳入报销单或已到账，不能追加支出。</small>
        <ProgressFields v-else-if="row.type==='expense'" v-model="row.group.progress" compact/>
        <div class="switches" role="group" aria-label="收支类型">
          <button :aria-pressed="row.type==='expense'" @click="row.type='expense'">支出</button>
          <button :aria-pressed="row.type==='income'" @click="row.type='income'">收入</button>
        </div>
        <input v-model="row.remark" class="review-note" placeholder="备注" aria-label="备注">
      </div>
      <TripField v-if="!row.target" v-model="row.tripId" :date="row.date" :label="'第 '+row.index+' 笔所属行程'"/>
      <div v-if="!row.target && advice.get(row.index)?.targets.length" class="hint match-list">
        <b>可补到已有账单</b>
        <button v-for="b in advice.get(row.index)?.targets" :key="b.id" class="link" @click="row.target=b; row.checked=true">
          <span>{{b.date}} · {{money(b.amountFen)}} {{b.remark || l.categoryMap.get(b.categoryId)?.name}}</span>补到此笔
        </button>
      </div>
      <small v-if="advice.get(row.index)?.similar" class="review-tip">{{advice.get(row.index)?.similar}}</small>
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
          <span v-if="linkCount">含补票 {{linkCount}} 笔</span>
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
  <InvoicePreview v-if="preview" :file="preview.invoice" :registered-id="preview.group.previous?.id" :source="preview.source" @close="preview = undefined"/>
</template>
