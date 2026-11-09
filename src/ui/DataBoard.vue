<script setup lang="ts">
import { onMounted, ref } from "vue"
import { MoneyError, formatFen, parseYuanToFen } from "@/domain/money.ts"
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
      <h2>导出</h2>
      <p class="muted">下一段实现</p>
    </section>
    <section class="data-section">
      <h2>恢复</h2>
      <p class="muted">下一段实现</p>
    </section>
  </section>
</template>
