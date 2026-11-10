<script setup lang="ts">
import { onMounted, ref } from "vue"
import { MoneyError, formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import { unzipLibrary, zipLibrary } from "@/domain/invoices/export-pack.ts"
import type { Settings } from "@/domain/model.ts"
import type { LedgerRepository } from "@/storage/repository.ts"

const props = defineProps<{
  repo: LedgerRepository
}>()

const settings = ref<Settings>({ budgetFen: null })
const budgetDraft = ref("")
const error = ref("")
const status = ref("")
const ready = ref(false)
const restoreInput = ref<HTMLInputElement | null>(null)

onMounted(() => {
  void load()
})

async function load() {
  error.value = ""
  try {
    const loaded = await props.repo.loadSettings()
    settings.value = loaded.value
    budgetDraft.value = loaded.value.budgetFen === null ? "" : formatFen(loaded.value.budgetFen)
    ready.value = true
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

async function saveBudget() {
  error.value = ""
  status.value = ""
  const raw = budgetDraft.value.trim()
  if (!raw) {
    error.value = "请填写预算金额"
    return
  }
  let fen: number
  try {
    fen = parseYuanToFen(raw)
  } catch (caught) {
    error.value = caught instanceof MoneyError ? caught.message : "金额格式非法"
    return
  }
  try {
    await props.repo.saveSettings({ budgetFen: fen })
    settings.value = { budgetFen: fen }
    status.value = "已保存每月预算"
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

async function clearBudget() {
  error.value = ""
  status.value = ""
  try {
    await props.repo.saveSettings({ budgetFen: null })
    settings.value = { budgetFen: null }
    budgetDraft.value = ""
    status.value = "已清除预算"
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

async function exportLibrary() {
  error.value = ""
  status.value = ""
  try {
    const entries = await props.repo.readLibraryEntries()
    const zip = zipLibrary(entries)
    const blob = new Blob([zip], { type: "application/zip" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `ledger-invoice-backup-${new Date().toISOString().slice(0, 10)}.zip`
    anchor.click()
    URL.revokeObjectURL(url)
    status.value = `已导出 ${entries.length} 个条目`
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

function pickRestore() {
  restoreInput.value?.click()
}

async function onRestoreFile(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ""
  if (!file) return
  error.value = ""
  status.value = ""
  const ok = confirm("恢复将整本替换当前数据，备份里没有的文件会被删除，是否继续？")
  if (!ok) return
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const entries = unzipLibrary(bytes)
    await props.repo.restoreLibrary(entries)
    status.value = `已恢复 ${entries.length} 个条目`
    await load()
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

</script>

<template>
  <section class="sheet data-board">
    <h1>数据</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="status" class="status">{{ status }}</p>
    <section v-if="ready" class="data-section">
      <h2>每月预算</h2>
      <p v-if="settings.budgetFen !== null" class="muted">当前 {{ formatFen(settings.budgetFen) }} 元</p>
      <label class="field">
        <span>预算（元）</span>
        <input v-model="budgetDraft" class="b3-text-field" type="text" inputmode="decimal">
      </label>
      <div class="editor__actions">
        <button type="button" class="b3-button" @click="saveBudget">保存</button>
        <button type="button" class="b3-button b3-button--outline" @click="clearBudget">清除预算</button>
      </div>
    </section>
    <section class="data-section">
      <h2>整库导出</h2>
      <p class="muted">打包私有目录里的 JSON 与原始发票文件</p>
      <button type="button" class="b3-button" @click="exportLibrary">导出备份 ZIP</button>
    </section>
    <section class="data-section">
      <h2>整库恢复</h2>
      <p class="muted">确认后替换当前库，取消则不改动</p>
      <input ref="restoreInput" type="file" accept=".zip,application/zip" hidden @change="onRestoreFile">
      <button type="button" class="b3-button b3-button--outline" @click="pickRestore">选择备份并恢复</button>
    </section>
  </section>
</template>
