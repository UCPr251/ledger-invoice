<script setup lang="ts">
import { computed } from "vue"
import { formatFen } from "@/domain/money/money.ts"
import { monthRange } from "@/domain/bills/dates.ts"

const props = defineProps<{
  monthKey: string
  byDate: ReadonlyMap<string, { expenseFen: number, incomeFen: number }>
}>()

const emit = defineEmits<{
  "update:monthKey": [value: string]
}>()

const days = computed(() => {
  const { from, to } = monthRange(props.monthKey)
  const list: { date: string, expenseFen: number, incomeFen: number }[] = []
  let cursor = from
  while (cursor <= to) {
    const item = props.byDate.get(cursor)
    list.push({
      date: cursor,
      expenseFen: item?.expenseFen ?? 0,
      incomeFen: item?.incomeFen ?? 0,
    })
    const next = bumpDay(cursor)
    if (!next) break
    cursor = next
  }
  return list
})

const view = computed(() => {
  const width = 320
  const height = 120
  const pad = 8
  const innerW = width - pad * 2
  const innerH = height - pad * 2
  const maxFen = Math.max(1, ...days.value.map((item) => Math.max(item.expenseFen, item.incomeFen)))
  const pointCount = days.value.length
  const xAt = (index: number) => pad + (pointCount <= 1 ? innerW / 2 : (innerW * index) / (pointCount - 1))
  const yAt = (fen: number) => pad + innerH - (fen / maxFen) * innerH
  const expensePoints = days.value.map((item, index) => `${xAt(index)},${yAt(item.expenseFen)}`).join(" ")
  const incomePoints = days.value.map((item, index) => `${xAt(index)},${yAt(item.incomeFen)}`).join(" ")
  return { width, height, expensePoints, incomePoints, maxLabel: formatFen(maxFen) }
})

function bumpDay(date: string): string | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(date)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const next = new Date(year, month - 1, day + 1)
  const y = next.getFullYear()
  const m = String(next.getMonth() + 1).padStart(2, "0")
  const d = String(next.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

</script>

<template>
  <section class="chart-card">
    <header class="chart-card__head">
      <h3 class="chart-card__title">每日收支</h3>
      <label class="month-pick">
        <span class="muted">月份</span>
        <input
          class="b3-text-field"
          type="month"
          :value="monthKey"
          @input="emit('update:monthKey', ($event.target as HTMLInputElement).value)"
        >
      </label>
    </header>
    <p class="muted chart-note">峰值约 {{ view.maxLabel }} 元；实线为支出，虚线为收入</p>
    <svg class="line-chart" :viewBox="`0 0 ${view.width} ${view.height}`" role="img" aria-label="每日收支折线">
      <polyline class="line-chart__expense" :points="view.expensePoints" fill="none" />
      <polyline class="line-chart__income" :points="view.incomePoints" fill="none" />
    </svg>
  </section>
</template>
