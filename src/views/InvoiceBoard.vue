<script setup lang="ts">
import { onMounted, ref } from "vue"
import { formatFen } from "@/domain/money/money.ts"
import { invoiceIdsForBills } from "@/domain/invoices/invoice-export.ts"
import { mergeInvoicesToPdf, zipRawFiles, type PackedInvoice } from "@/domain/invoices/export-pack.ts"
import type { Bill, Category, InvoiceMeta, Rule } from "@/domain/model.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import BillSheet from "@/components/BillSheet.vue"
import BillSplitSheet from "@/components/BillSplitSheet.vue"
import { dropPendingInvoice, importInvoiceFile, type ImportInvoiceResult } from "@/services/invoice-flow.ts"

const props = defineProps<{
  repo: LedgerRepository
}>()

const categories = ref<Category[]>([])
const rules = ref<Rule[]>([])
const index = ref<InvoiceMeta[]>([])
const bills = ref<Bill[]>([])
const error = ref("")
const status = ref("")
const exportFrom = ref("")
const exportTo = ref("")
const sheetOpen = ref(false)
const splitOpen = ref(false)
const editing = ref<Bill | null>(null)
const importSeed = ref<ImportInvoiceResult | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

onMounted(() => {
  void reload()
})

async function reload() {
  error.value = ""
  try {
    const [cats, ruleList, invoiceIndex, allBills] = await Promise.all([
      props.repo.loadCategories(),
      props.repo.loadRules(),
      props.repo.loadInvoiceIndex(),
      props.repo.loadBills(),
    ])
    categories.value = cats.value
    rules.value = ruleList.value
    bills.value = allBills.value
    const metas: InvoiceMeta[] = []
    for (const row of invoiceIndex.value) {
      const loaded = await props.repo.loadInvoice(row.id)
      if (loaded.value) metas.push(loaded.value)
    }
    metas.sort((left, right) => right.id.localeCompare(left.id))
    index.value = metas
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

function refsFor(id: string): Bill[] {
  return bills.value.filter((bill) => bill.invoiceIds.includes(id))
}

function openImport() {
  fileInput.value?.click()
}

async function onFilePick(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ""
  if (!file) return
  error.value = ""
  status.value = ""
  abandonImport()
  try {
    importSeed.value = await importInvoiceFile(props.repo, file, categories.value, rules.value)
    editing.value = null
    sheetOpen.value = true
    await reload()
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

async function exportRange(kind: "pdf" | "zip") {
  error.value = ""
  status.value = ""
  const ids = invoiceIdsForBills(bills.value, { from: exportFrom.value || undefined, to: exportTo.value || undefined })
  if (ids.length === 0) {
    status.value = "该日期范围内没有挂发票的账单"
    return
  }
  const packed: PackedInvoice[] = []
  for (const id of ids) {
    const meta = index.value.find((item) => item.id === id)
    if (!meta) continue
    const bytes = await props.repo.readInvoiceBytes(id, meta.fileName, meta.mime)
    if (!bytes) continue
    packed.push({ meta, bytes })
  }
  if (kind === "zip") {
    const zip = zipRawFiles(packed)
    downloadBytes(zip, `invoices-${exportFrom.value || "all"}-${exportTo.value || "all"}.zip`, "application/zip")
    status.value = `已导出 ${packed.length} 个原始文件`
    return
  }
  const merged = await mergeInvoicesToPdf(packed)
  if (!merged.pdf) {
    status.value = "没有可合并的 PDF 页"
    if (merged.skipped.length > 0) status.value += `，跳过 ${merged.skipped.join("、")}`
    return
  }
  downloadBytes(merged.pdf, `invoices-${exportFrom.value || "all"}-${exportTo.value || "all"}.pdf`, "application/pdf")
  let msg = `已合成 ${packed.length - merged.skipped.length} 个文件`
  if (merged.skipped.length > 0) msg += `，跳过 ${merged.skipped.join("、")}`
  status.value = msg
}

function downloadBytes(bytes: Uint8Array, name: string, mime: string) {
  const blob = new Blob([bytes], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

</script>

<template>
  <section class="sheet invoice-board">
    <h1>发票</h1>
    <input ref="fileInput" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" hidden @change="onFilePick">
    <div class="editor__actions">
      <button type="button" class="b3-button" @click="openImport">导入并记账</button>
    </div>
    <form class="filters" @submit.prevent>
      <label class="field">
        <span>导出起</span>
        <input v-model="exportFrom" class="b3-text-field" type="date">
      </label>
      <label class="field">
        <span>导出止</span>
        <input v-model="exportTo" class="b3-text-field" type="date">
      </label>
      <button type="button" class="b3-button b3-button--outline" @click="exportRange('pdf')">合成 PDF</button>
      <button type="button" class="b3-button b3-button--outline" @click="exportRange('zip')">打包 ZIP</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="status" class="status">{{ status }}</p>
    <ul class="invoice-list">
      <li v-for="item in index" :key="item.id" class="invoice-card">
        <div class="invoice-card__head">
          <strong>{{ item.fileName }}</strong>
          <span class="muted">{{ item.invoiceNumber || "无号码" }}</span>
        </div>
        <p class="muted">id {{ item.id }}</p>
        <ul v-if="refsFor(item.id).length > 0" class="dup-list">
          <li v-for="bill in refsFor(item.id)" :key="bill.id">
            <button type="button" class="linkish" @click="openBillById(bill.id)">
              {{ bill.date }} · {{ formatFen(bill.amountFen) }} 元
            </button>
          </li>
        </ul>
        <p v-else class="muted">暂无账单引用</p>
      </li>
    </ul>
    <p v-if="index.length === 0" class="muted">还没有发票</p>
    <BillSheet
      :open="sheetOpen"
      :bill="editing"
      :categories="categories"
      :icons="[]"
      :repo="repo"
      :prefill="importSeed?.prefill ?? null"
      :duplicate-bills="importSeed?.duplicateBills ?? []"
      :duplicate-in-library="importSeed?.duplicateInLibrary ?? false"
      :can-split="!!importSeed && importSeed.splitLines.length > 1"
      :pending-invoice="importSeed?.invoice ?? null"
      @close="closeSheet"
      @saved="reload"
      @deleted="reload"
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
      @saved="reload"
    />
  </section>
</template>
