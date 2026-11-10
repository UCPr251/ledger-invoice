<script setup lang="ts">
import { onMounted, ref } from "vue"
import { builtinIconList } from "@/domain/icons/builtin-icons.ts"
import type { Category, CustomIcon } from "@/domain/model.ts"
import { prepareCustomIcon, sanitizeSvg } from "@/domain/icons/svg.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import IconMark from "@/components/IconMark.vue"

interface IconDraft {
  key: string
  originalName: string
  name: string
  svg: string
  error: string
  confirming: boolean
}

const props = defineProps<{
  repo: LedgerRepository
  mobile: boolean
}>()

const icons = ref<CustomIcon[]>([])
const categories = ref<Category[]>([])
const drafts = ref<IconDraft[]>([])
const createName = ref("")
const createSvg = ref("")
const createError = ref("")
const loadError = ref("")
const createForm = ref<HTMLElement | null>(null)
const createNameInput = ref<HTMLInputElement | null>(null)

onMounted(() => {
  void load()
})

async function load() {
  loadError.value = ""
  try {
    const [loadedIcons, loadedCategories] = await Promise.all([
      props.repo.loadIcons(),
      props.repo.loadCategories(),
    ])
    icons.value = loadedIcons.value
    categories.value = loadedCategories.value
    drafts.value = loadedIcons.value.map((icon) => ({
      key: crypto.randomUUID(),
      originalName: icon.name,
      name: icon.name,
      svg: icon.svg,
      error: "",
      confirming: false,
    }))
  } catch (caught) {
    loadError.value = errorText(caught)
  }
}

/** 清洗或重名失败时停在这里，不写 icons.json；改名成功后再改类别里的旧名 */
async function saveDraft(draft: IconDraft) {
  draft.error = ""
  draft.confirming = false
  const others = icons.value.filter((item) => item.name !== draft.originalName).map((item) => item.name)
  const prepared = prepareCustomIcon(draft.name, draft.svg, others)
  if (!prepared.ok) {
    draft.error = prepared.reason
    return
  }
  const previousIcons = icons.value.map((item) => ({ ...item }))
  const nextIcons = icons.value.map((item) => item.name === draft.originalName ? prepared.icon : item)
  try {
    await props.repo.saveIcons(nextIcons)
  } catch (caught) {
    draft.error = errorText(caught)
    return
  }
  icons.value = nextIcons
  const from = draft.originalName
  const to = prepared.icon.name
  draft.originalName = to
  draft.name = to
  draft.svg = prepared.icon.svg
  if (!from || from === to) return
  const nextCategories = categories.value.map((category) =>
    category.icon === from ? { ...category, icon: to } : category)
  const changed = nextCategories.some((category, index) => category !== categories.value[index])
  if (!changed) return
  try {
    await props.repo.saveCategories(nextCategories)
    categories.value = nextCategories
  } catch (caught) {
    draft.error = errorText(caught)
    try {
      await props.repo.saveIcons(previousIcons)
      icons.value = previousIcons
      draft.originalName = from
      draft.name = from
    } catch (restoreCaught) {
      draft.error = `${errorText(caught)} ${errorText(restoreCaught)}`
    }
  }
}

/** 删除后不改类别字段，界面只把找不到的名称标成缺失 */
async function removeDraft(draft: IconDraft) {
  draft.error = ""
  if (!draft.confirming) {
    draft.confirming = true
    return
  }
  const next = icons.value.filter((item) => item.name !== draft.originalName)
  try {
    await props.repo.saveIcons(next)
  } catch (caught) {
    draft.error = errorText(caught)
    return
  }
  icons.value = next
  drafts.value = drafts.value.filter((item) => item.key !== draft.key)
}

async function createIcon() {
  createError.value = ""
  const prepared = prepareCustomIcon(createName.value, createSvg.value, icons.value.map((item) => item.name))
  if (!prepared.ok) {
    createError.value = prepared.reason
    return
  }
  const next = [...icons.value, prepared.icon]
  try {
    await props.repo.saveIcons(next)
  } catch (caught) {
    createError.value = errorText(caught)
    return
  }
  icons.value = next
  drafts.value = [...drafts.value, {
    key: crypto.randomUUID(),
    originalName: prepared.icon.name,
    name: prepared.icon.name,
    svg: prepared.icon.svg,
    error: "",
    confirming: false,
  }]
  createName.value = ""
  createSvg.value = ""
}

function focusCreate() {
  createForm.value?.scrollIntoView({ block: "nearest" })
  createNameInput.value?.focus()
}

function cleanedSvg(source: string): string {
  const cleaned = sanitizeSvg(source)
  return cleaned.ok ? cleaned.svg : ""
}

function cleanReason(source: string): string {
  if (!source.trim()) return ""
  const cleaned = sanitizeSvg(source)
  return cleaned.ok ? "" : cleaned.reason
}

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught)
}
</script>

<template>
  <section class="board">
    <div class="board__scroll">
      <header class="pane__bar">
        <h1>图标</h1>
      </header>
      <p v-if="loadError" class="error" role="alert">{{ loadError }}</p>
      <h2>内置</h2>
      <ul class="icon-grid">
        <li v-for="item in builtinIconList" :key="item.name" class="icon-card">
          <IconMark :icon="item.name" :custom-icons="[]" />
          <span>{{ item.title }}</span>
          <span class="muted">{{ item.name }}</span>
        </li>
      </ul>
      <h2>自定义</h2>
      <ul class="icon-edits">
        <li v-for="draft in drafts" :key="draft.key" class="icon-edit">
          <form @submit.prevent="saveDraft(draft)">
            <div class="icon-edit__preview">
              <span v-if="cleanedSvg(draft.svg)" class="mark__svg" v-html="cleanedSvg(draft.svg)" />
              <IconMark v-else icon="" :custom-icons="[]" />
            </div>
            <label class="field">
              名称
              <input v-model="draft.name" class="b3-text-field" required />
            </label>
            <label class="field">
              源码
              <textarea v-model="draft.svg" class="b3-text-field source" rows="5" spellcheck="false" />
            </label>
            <p v-if="cleanReason(draft.svg)" class="error">{{ cleanReason(draft.svg) }}</p>
            <p v-if="draft.error" class="error" role="alert">{{ draft.error }}</p>
            <div class="editor__actions">
              <button type="submit" class="b3-button">保存</button>
              <button type="button" class="b3-button b3-button--remove" @click="removeDraft(draft)">{{ draft.confirming ? "确认删除" : "删除" }}</button>
              <button v-if="draft.confirming" type="button" class="b3-button b3-button--cancel" @click="draft.confirming = false">取消</button>
            </div>
          </form>
        </li>
      </ul>
      <form ref="createForm" class="icon-edit" @submit.prevent="createIcon">
        <h2>新增</h2>
        <label class="field">
          名称
          <input ref="createNameInput" v-model="createName" class="b3-text-field" required />
        </label>
        <label class="field">
          源码
          <textarea v-model="createSvg" class="b3-text-field source" rows="5" spellcheck="false" />
        </label>
        <p v-if="cleanReason(createSvg)" class="error">{{ cleanReason(createSvg) }}</p>
        <div v-if="cleanedSvg(createSvg)" class="mark__svg" v-html="cleanedSvg(createSvg)" />
        <p v-if="createError" class="error" role="alert">{{ createError }}</p>
        <button type="submit" class="b3-button">保存新图标</button>
      </form>
    </div>
    <div v-if="mobile" class="thumb">
      <button type="button" class="b3-button" @click="focusCreate">新增图标</button>
    </div>
  </section>
</template>
