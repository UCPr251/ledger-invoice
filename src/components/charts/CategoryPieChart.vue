<script setup lang="ts">
import { computed, ref } from "vue"
import { placeCategories } from "@/domain/categories/match.ts"
import { formatFen } from "@/domain/money/money.ts"
import type { Category } from "@/domain/model.ts"
import { rollupExpenseFen } from "@/domain/bills/rollup.ts"

const props = defineProps<{
  categories: readonly Category[]
  selfExpense: ReadonlyMap<string, number>
}>()

const drillId = ref<string | null>(null)

const rolled = computed(() => rollupExpenseFen(props.categories, props.selfExpense))

const roots = computed(() => {
  const ids = new Set(props.categories.map((item) => item.id))
  return placeCategories(props.categories).filter((item) => {
    const parent = item.category.parentId
    return !parent || !ids.has(parent)
  })
})

const slices = computed(() => {
  const parent = drillId.value
  const items = parent
    ? props.categories
      .filter((item) => item.parentId === parent)
      .map((item) => ({ id: item.id, name: item.name, fen: rolled.value.get(item.id) ?? 0 }))
    : roots.value.map((item) => ({
      id: item.category.id,
      name: item.category.name,
      fen: rolled.value.get(item.category.id) ?? 0,
    }))
  const positive = items.filter((item) => item.fen > 0)
  const total = positive.reduce((sum, item) => sum + item.fen, 0)
  if (total === 0) return { total: 0, arcs: [] as { id: string, name: string, fen: number, path: string, mid: number }[] }
  let angle = -Math.PI / 2
  const arcs = positive.map((item, index) => {
    const span = (item.fen / total) * Math.PI * 2
    const start = angle
    const end = angle + span
    angle = end
    return {
      ...item,
      path: ringArc(start, end),
      tone: index % 4,
      mid: (start + end) / 2,
    }
  })
  return { total, arcs }
})

const childMap = computed(() => {
  const map = new Map<string, boolean>()
  for (const category of props.categories) {
    if (!category.parentId) continue
    map.set(category.parentId, true)
  }
  return map
})

function ringArc(start: number, end: number): string {
  const r = 48
  const cx = 56
  const cy = 56
  const x1 = cx + r * Math.cos(start)
  const y1 = cy + r * Math.sin(start)
  const x2 = cx + r * Math.cos(end)
  const y2 = cy + r * Math.sin(end)
  const large = end - start > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`
}

function onSlice(id: string) {
  if (childMap.value.get(id)) drillId.value = id
}

function toTop() {
  drillId.value = null
}

</script>

<template>
  <section class="chart-card">
    <header class="chart-card__head">
      <h3 class="chart-card__title">支出构成</h3>
      <button v-if="drillId" type="button" class="nav__item" @click="toTop">返回顶层</button>
    </header>
    <p v-if="slices.total === 0" class="muted">本期无支出</p>
    <div v-else class="pie-wrap">
      <svg class="pie" viewBox="0 0 112 112" role="img" aria-label="类别支出构成">
        <path
          v-for="arc in slices.arcs"
          :key="arc.id"
          :d="arc.path"
          :class="['pie__slice', `pie__slice--${arc.tone}`]"
          tabindex="0"
          @click="onSlice(arc.id)"
          @keydown.enter="onSlice(arc.id)"
        />
      </svg>
      <ul class="pie-legend">
        <li v-for="arc in slices.arcs" :key="arc.id">
          <button type="button" class="pie-legend__btn" @click="onSlice(arc.id)">
            <span>{{ arc.name }}</span>
            <span>{{ formatFen(arc.fen) }}</span>
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>
