<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { matchText } from "@/domain/categories/match.ts"
import type { Category, Rule } from "@/domain/model.ts"
import type { LedgerRepository } from "@/storage/repository.ts"

const props = defineProps<{
  repo: LedgerRepository
}>()

const text = ref("")
const categories = ref<Category[]>([])
const rules = ref<Rule[]>([])
const error = ref("")

const hit = computed(() => matchText(text.value, rules.value, categories.value))
const levelLabel = computed(() => {
  if (hit.value.level === "global") return "全局规则"
  if (hit.value.level === "pattern") return "类别正则"
  if (hit.value.level === "name") return "类别名称"
  return "未命中"
})
const ruleLine = computed(() => {
  if (hit.value.level !== "global") return "无"
  const rule = rules.value.find((item) => item.id === hit.value.ruleId)
  if (!rule) return hit.value.ruleId || "无"
  return `${rule.id} ${rule.pattern}`
})
const categoryLine = computed(() => {
  if (hit.value.level === "none" || !hit.value.categoryId) return "类别留空"
  const path = categoryPath(hit.value.categoryId)
  return path ? `类别：${path}` : `类别：${hit.value.categoryId}`
})

onMounted(() => {
  void load()
})

async function load() {
  error.value = ""
  try {
    const [loadedCategories, loadedRules] = await Promise.all([
      props.repo.loadCategories(),
      props.repo.loadRules(),
    ])
    categories.value = loadedCategories.value
    rules.value = loadedRules.value
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  }
}

function categoryPath(id: string): string {
  const byId = new Map(categories.value.map((item) => [item.id, item]))
  const names: string[] = []
  const seen = new Set<string>()
  let current = byId.get(id)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    names.push(current.name || current.id)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return names.reverse().join(" / ")
}
</script>

<template>
  <section class="sheet">
    <h1>试一试</h1>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <label class="field">
      文本
      <textarea v-model="text" class="b3-text-field" rows="6" />
    </label>
    <div class="result" aria-live="polite">
      <p>命中：{{ levelLabel }}</p>
      <p>规则：{{ ruleLine }}</p>
      <p>{{ categoryLine }}</p>
    </div>
  </section>
</template>
