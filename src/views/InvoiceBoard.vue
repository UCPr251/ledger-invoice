<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { message, money, useLedger } from "@/app/ledger.ts"
import {relatedTrips} from "@/domain/bills/claim-costs.ts"
import {draftProgress,stages} from "@/domain/bills/workflow.ts"
import type {Progress} from "@/domain/model.ts"
import ProgressFields from "@/components/ProgressFields.vue"
import { invoiceGroups, sumGroups } from "@/domain/invoices/register.ts"
import InvoiceExportSheet from "@/components/InvoiceExportSheet.vue"
import { searchBills } from "@/domain/bills/query.ts"
import BillRows from "@/components/BillRows.vue"
import InvoiceClaimLink from "@/components/InvoiceClaimLink.vue"
import RecordFilters from "@/components/RecordFilters.vue"
import Sheet from "@/components/Sheet.vue"
import Glyph from "@/components/Glyph.vue"
import InvoicePreview from "@/components/InvoicePreview.vue"
import type { InvoiceIndexRow } from "@/storage/normalize.ts"

const l = useLedger()
const preview = ref<InvoiceIndexRow>()
const text = ref(""), error = ref("")
const selected = ref<string[]>([])
const pendingChange=ref<{rows:InvoiceIndexRow[],progress:Progress|null}>()
const exporting = ref(false), busy = ref(false)
const showMissing = ref(false)
const missingText = ref("")
watch(() => l.matching, enabled => {
  if (!enabled) showMissing.value = false
})
function reset() {
  l.navigate("invoices")
  text.value = missingText.value = ""
}
const filename=computed(()=>[l.tripOptions[l.tripId] || "invoices",l.period.from || "start",l.period.to || "end"].join("-"))
const scoped = computed(()=>l.tripId ? l.bills.filter(b=>b.tripId===l.tripId) : l.bills)
const missing = computed(()=>scoped.value.filter(b=>b.needsInvoice && !b.invoiceId && b.date>=l.period.from && (!l.period.to || b.date<=l.period.to)))
const pendingBills = computed(() => missingText.value.trim()
  ? searchBills(missing.value, l.categories, [], { text: missingText.value }) : missing.value)
const rows = computed(() => invoiceGroups(scoped.value, l.invoices, l.period, l.status, text.value,l.claimMap))
const ids = computed(() => rows.value.map(g => g.invoice.id))
const chosen = computed(() => {
  const set = new Set(selected.value)
  return rows.value.filter(g => set.has(g.invoice.id))
})
const expenseIds=computed(()=>new Set(l.groups.filter(g=>g.bills.every(b=>b.type==="expense")).map(g=>g.invoice.id)))
const free = computed(()=>chosen.value.filter(g=>expenseIds.value.has(g.invoice.id) && !l.claimMap.has(g.invoice.id)).map(g=>g.invoice))
const eligible=computed(()=>{
  const checked=new Set(free.value.filter(i=>i.progress && (i.progress.state==="draft" || i.progress.state==="returned")).map(i=>i.id))
  return l.groups.filter(g=>checked.has(g.invoice.id))
})
function createClaim() {
  const trips=relatedTrips(eligible.value.flatMap(g=>g.bills),l.tripMap,l.today)
  l.claimEditor={invoiceIds:eligible.value.map(g=>g.invoice.id),routes:trips}
  if (eligible.value.length!==chosen.value.length) l.notify("仅带入可申请的整张支出发票，共 "+eligible.value.length+" 张")
}
const all = computed(() => chosen.value.length === rows.value.length && rows.value.length > 0)
watch([() => l.period.from, () => l.period.to, () => l.status, () => l.tripId, text], () => {
  selected.value = ids.value.slice()
}, { immediate: true })
watch(ids, next => {
  const visible = new Set(next)
  selected.value = selected.value.filter(id => visible.has(id))
})

function change(rows:InvoiceIndexRow[]) {
  error.value=""
  pendingChange.value={rows,progress:rows.length===1 ? rows[0].progress : draftProgress()}
}
async function confirmChange() {
  if (!pendingChange.value || busy.value) return
  const {rows,progress} = pendingChange.value
  busy.value = true
  try {
    const count = await l.repo.setProgress(rows.map(r=>r.id),progress,rows)
    await l.refreshLocal()
    pendingChange.value = undefined
    l.notify(count + " 张发票已标为" + (progress ? stages[progress.state] : "不报销"))
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <header class="line page-heading">
    <h1 v-if="l.matching" class="invoice-tabs" :aria-label="showMissing ? '待补票' : '发票'">
      <button :aria-pressed="!showMissing" @click="showMissing = false">发票</button>
      <button :aria-pressed="showMissing" @click="showMissing = true">待补票 <span>{{ missing.length }}</span></button>
    </h1>
    <h1 v-else>发票</h1>
  </header>
  <section class="card stack">
    <RecordFilters :hide-progress="showMissing" @reset="reset">
      <input v-if="showMissing" v-model="missingText" type="search" aria-label="搜索待补票账单" placeholder="账单备注或类别">
      <input v-else v-model="text" type="search" aria-label="搜索发票" placeholder="文件名、发票号码或账单备注">
    </RecordFilters>
    <small v-if="showMissing">点击账单补票，或使用「挂票记账」识别后选择待补票记录。</small>
    <small v-else>每张发票只列一次，金额按所选日期内的账单合计。{{l.claiming ? "已关联的发票随报销单更新进度。" : ""}}</small>
  </section>
  <section v-if="showMissing" class="card records">
    <BillRows :bills="pendingBills" full-date/>
    <div v-if="!pendingBills.length" class="empty"><Glyph name="invoices"/>
      <template v-if="l.tripId || l.period.from || l.period.to || missingText">没有符合条件的待补票账单<button @click="reset">清除筛选</button></template>
      <template v-else>没有待补票账单</template>
    </div>
  </section>
  <section v-else-if="rows.length" class="card invoice-list">
    <div class="batch">
      <label><input type="checkbox" :checked="all" :indeterminate="!!chosen.length && !all" @change="selected = all ? [] : ids.slice()">全选</label>
      <span class="grow" aria-live="polite">已选 {{ chosen.length }}/{{ rows.length }} 张 · {{ money(sumGroups(chosen)) }}</span>
      <div class="actions">
        <button v-if="l.claiming" :disabled="!eligible.length" @click="createClaim"><Glyph name="claims"/>建报销单</button>
        <button :disabled="!free.length" @click="change(free)">改进度</button>
        <button class="primary" :disabled="!chosen.length" @click="error = ''; exporting = true"><Glyph name="export"/>导出</button>
      </div>
    </div>
    <article v-for="{ invoice, bills, amountFen } in rows" :key="invoice.id" class="invoice-row">
      <label><input v-model="selected" type="checkbox" :value="invoice.id" :aria-label="'选择 '+invoice.fileName"></label>
      <div class="grow">
        <div class="line">
          <button class="file-link" title="预览原件" @click="preview = invoice"><Glyph name="file"/><span>{{ invoice.fileName }}</span></button><b class="amount">{{ money(amountFen) }}</b>
        </div>
        <div class="line">
          <small>{{ invoice.invoiceNumber || (invoice.mime === 'application/pdf' ? 'PDF' : '图片') }} · {{ bills.length }} 笔</small>
          <span v-if="l.claimMap.has(invoice.id)" class="tag" :data-stage="l.claimMap.get(invoice.id)?.state">{{stages[l.claimMap.get(invoice.id)!.state]}}</span>
          <span v-else-if="!expenseIds.has(invoice.id)" class="tag" data-stage="none">不报销</span>
          <button v-else class="tag" :data-stage="invoice.progress?.state || 'none'" :aria-label="'修改报销进度 '+invoice.fileName" @click="change([invoice])">
            {{invoice.progress ? stages[invoice.progress.state] : '不报销'}}<Glyph name="edit"/>
          </button>
        </div>
        <InvoiceClaimLink v-if="l.claiming && l.claimMap.has(invoice.id)" :id="invoice.id" hide-stage/>
        <button v-for="b in bills" :key="b.id" class="ref-line" @click="l.edit(b)">
          <span>{{ b.date }} · {{ l.categoryMap.get(b.categoryId)?.name || '未分类' }} {{ b.remark }}</span>
          <span>{{ money(b.amountFen) }}</span><Glyph name="right"/>
        </button>
      </div>
    </article>
  </section>
  <div v-else class="card empty"><Glyph name="invoices"/>{{ l.invoices.length ? '没有符合条件的发票' : '用「挂票记账」导入第一张发票' }}
    <button v-if="l.invoices.length" @click="reset">清除筛选</button>
  </div>
  <InvoicePreview v-if="preview" :file="preview" @close="preview = undefined"/>
  <Sheet v-if="pendingChange" title="修改报销进度" :busy="busy" @close="pendingChange = undefined">
    <small>修改 {{pendingChange.rows.length}} 张独立发票，同一张票的所有账单共用进度。</small>
    <ProgressFields v-model="pendingChange.progress" :multiple="pendingChange.rows.length>1"/>
    <p v-if="pendingChange.rows.length>1" class="warn">批量操作会替换原进度、日期及备注。选择已到账将按每张票对应支出全额回款，部分到账请单独修改。</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <template #footer><button :disabled="busy" @click="pendingChange = undefined">取消</button><button class="primary" :disabled="busy" @click="confirmChange">确认修改</button></template>
  </Sheet>
  <InvoiceExportSheet v-if="exporting" :ids="chosen.map(g=>g.invoice.id)" :filename="filename"
    :description="'已选 '+chosen.length+' 张 · '+money(sumGroups(chosen))" @close="exporting=false"/>
</template>
