<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { message, money, useLedger } from "@/app/ledger.ts"
import { invoiceGroups, sumGroups } from "@/domain/invoices/register.ts"
import { mergeInvoicesToPdf, zipRawFiles, type PackedInvoice } from "@/domain/invoices/export-pack.ts"
import RangeFilter from "@/components/RangeFilter.vue"
import Sheet from "@/components/Sheet.vue"
import Glyph from "@/components/Glyph.vue"
import InvoicePreview from "@/components/InvoicePreview.vue"
import type { InvoiceIndexRow } from "@/storage/normalize.ts"

const l = useLedger()
const preview = ref<InvoiceIndexRow>()
const states = {all:"全部",pending:"待报销",paid:"已报销"} as const
const text = ref(""), error = ref("")
const selected = ref<string[]>([])
const pendingChange = ref<{ids: string[], paid: boolean}>()
const exporting = ref(false), busy = ref(false)
const rows = computed(() => invoiceGroups(l.bills, l.invoices, l.period, l.status, text.value))
const ids = computed(() => rows.value.map(g => g.invoice.id))
const chosen = computed(() => {
  const set = new Set(selected.value)
  return rows.value.filter(g => set.has(g.invoice.id))
})
const all = computed(() => chosen.value.length === rows.value.length && rows.value.length > 0)
watch([() => l.period.from, () => l.period.to, () => l.status, text], () => {
  selected.value = ids.value.slice()
}, { immediate: true })
watch(ids, next => {
  const visible = new Set(next)
  selected.value = selected.value.filter(id => visible.has(id))
})

function change(ids: string[], paid: boolean) {
  error.value = ""
  pendingChange.value = {ids: ids.filter(id => l.invoiceMap.get(id)?.reimbursed !== paid), paid}
}
async function confirmChange() {
  if (!pendingChange.value || busy.value) return
  const { ids, paid } = pendingChange.value
  busy.value = true
  try {
    const count = await l.repo.setReimbursed(ids, paid)
    await l.refreshLocal()
    pendingChange.value = undefined
    l.notify(count + " 张发票已标为" + (paid ? "已报销" : "待报销"))
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
async function pack(kind: "pdf" | "zip") {
  if (busy.value) return
  error.value = ""
  busy.value = true
  try {
    const items: PackedInvoice[] = []
    for (const { invoice } of chosen.value) {
      const bytes = await l.repo.readInvoiceBytes(invoice.id,invoice.fileName,invoice.mime)
      if (!bytes?.length) throw new Error("缺少原件，请检查同步或取消勾选 " + invoice.fileName)
      items.push({meta: invoice, bytes})
    }
    const name = ["invoices",l.period.from || "start",l.period.to || "end"].join("-")
    if (kind === "zip") await l.download(zipRawFiles(items), name+".zip", "application/zip")
    else {
      const {pdf,skipped} = await mergeInvoicesToPdf(items)
      if (!pdf || skipped.length) throw new Error("无法合并，请改用 ZIP 或取消勾选 " + skipped.join("、"))
      await l.download(pdf,name+".pdf","application/pdf")
    }
    exporting.value = false
    l.notify("已生成 " + items.length + " 张发票的 " + kind.toUpperCase())
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <div class="line"><h1>发票报销</h1><button class="bare" @click="l.navigate('invoices'); text = ''"><Glyph name="refresh"/>重置筛选</button></div>
  <section class="card stack">
    <RangeFilter/>
    <div class="range">
      <div class="switches">
        <button v-for="(name,key) in states" :key="key" :aria-pressed="l.status === key" @click="l.status = key">{{ name }}</button>
      </div>
      <label class="search"><Glyph name="search"/><input v-model="text" type="search" aria-label="搜索发票" placeholder="文件名、发票号码或账单备注"></label>
    </div>
    <small>按账单日期筛选，同一张票只列一次。金额为所选时段内的关联账单合计。</small>
  </section>
  <section v-if="rows.length" class="card invoice-list">
    <div class="batch">
      <label><input type="checkbox" :checked="all" :indeterminate="!!chosen.length && !all" @change="selected = all ? [] : ids.slice()">全选</label>
      <span class="grow" aria-live="polite">已选 {{ chosen.length }}/{{ rows.length }} 张 · {{ money(sumGroups(chosen)) }}</span>
      <div class="actions">
        <button :disabled="!chosen.some(r => r.invoice.reimbursed)" @click="change(selected,false)">标为待报销</button>
        <button :disabled="!chosen.some(r => !r.invoice.reimbursed)" @click="change(selected,true)">标为已报销</button>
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
          <button class="tag" :class="{ paid: invoice.reimbursed }" :aria-label="'切换报销状态 '+invoice.fileName" @click="change([invoice.id], !invoice.reimbursed)">
            {{ invoice.reimbursed ? '已报销' : '待报销' }}<Glyph name="edit"/>
          </button>
        </div>
        <button v-for="b in bills" :key="b.id" class="ref-line" @click="l.edit(b)">
          <span>{{ b.date }} · {{ l.categoryMap.get(b.categoryId)?.name || '未分类' }} {{ b.remark }}</span>
          <span>{{ money(b.amountFen) }}</span><Glyph name="right"/>
        </button>
      </div>
    </article>
  </section>
  <div v-else class="card empty"><Glyph name="invoices"/>{{ l.invoices.length ? '没有符合条件的发票' : '用「挂票记账」导入第一张发票' }}</div>
  <InvoicePreview v-if="preview" :file="preview" @close="preview = undefined"/>
  <Sheet v-if="pendingChange" title="修改报销状态" :busy="busy" @close="pendingChange = undefined">
    <p>将 {{ pendingChange.ids.length }} 张发票标为「{{ pendingChange.paid ? '已报销' : '待报销' }}」？同一发票关联的所有账单都会同步显示，包括其他月份的账单。</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <template #footer><button :disabled="busy" @click="pendingChange = undefined">取消</button><button class="primary" :disabled="busy" @click="confirmChange">确认修改</button></template>
  </Sheet>
  <Sheet v-if="exporting" title="导出发票" :busy="busy" @close="exporting = false">
    <strong>已选 {{ chosen.length }} 张 · {{ money(sumGroups(chosen)) }}</strong>
    <p>PDF 会依次合并票面，图片各占一页。ZIP 保留原始文件。导出后报销状态保持不变。</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <template #footer><button :disabled="busy" @click="pack('zip')">打包 ZIP</button><button class="primary" :disabled="busy" @click="pack('pdf')">合成 PDF</button></template>
  </Sheet>
</template>
