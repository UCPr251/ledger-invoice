<script setup lang="ts">
import { computed } from "vue"
import { formatFen } from "@/domain/money/money.ts"

const props = defineProps<{
  expenseFen: number
  budgetFen: number | null
}>()

const overFen = computed(() => {
  if (props.budgetFen === null) return 0
  if (props.expenseFen <= props.budgetFen) return 0
  return props.expenseFen - props.budgetFen
})

const ratio = computed(() => {
  if (props.budgetFen === null || props.budgetFen === 0) return 0
  return Math.min(1, props.expenseFen / props.budgetFen)
})

</script>

<template>
  <section class="chart-card">
    <h3 class="chart-card__title">本月支出与预算</h3>
    <p v-if="budgetFen === null" class="muted">尚未设置每月预算</p>
    <template v-else>
      <div class="budget-bar" role="img" :aria-label="`支出 ${formatFen(expenseFen)}，预算 ${formatFen(budgetFen)}`">
        <div class="budget-bar__track">
          <div
            class="budget-bar__fill"
            :class="{ 'is-over': overFen > 0 }"
            :style="{ width: `${Math.round(ratio * 100)}%` }"
          />
        </div>
      </div>
      <dl class="stat-lines">
        <div><dt>支出</dt><dd>{{ formatFen(expenseFen) }} 元</dd></div>
        <div><dt>预算</dt><dd>{{ formatFen(budgetFen) }} 元</dd></div>
        <div v-if="overFen > 0" class="is-over"><dt>超支</dt><dd>{{ formatFen(overFen) }} 元</dd></div>
      </dl>
    </template>
  </section>
</template>
