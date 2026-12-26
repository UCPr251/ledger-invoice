<script setup lang="ts">
import { computed, ref, useId } from "vue"
import type { BillSummary } from "@/domain/bills/query.ts"
import { money } from "@/app/ledger.ts"
const props = defineProps<{ days: BillSummary["byDate"], end: number }>()
const series = ["expenseFen", "incomeFen"] as const
const hover = ref<number>()
const id = "li-chart-" + useId()
const data = computed(() => Array.from({length: props.end}, (_,i) => props.days.find(d => Number(d.date.slice(-2)) === i+1)))
const max = computed(() => {
  const amount = Math.max(100, ...props.days.flatMap(day => [day.expenseFen,day.incomeFen]))
  const step = Math.pow(10, Math.floor(Math.log10(amount)))
  return Math.ceil(amount / step) * step
})
function path(key: typeof series[number]) {
  return data.value.map((day, i) => (i ? "L" : "M") + (i*500/(props.end-1)) + " " + (150 - (day?.[key] || 0)*150/max.value)).join(" ")
}
</script>
<template>
  <section class="card daily">
    <header class="line"><h2>每日收支</h2><small class="legend"><i class="dot"/>支出<i class="dot"/>收入</small></header>
    <div v-if="days.length" class="plot" @mouseleave="hover = undefined">
      <div v-for="n in [4,3,2,1,0]" :key="n" class="gridline"><span>{{ Number((max*n/400).toFixed(2)).toLocaleString() }}</span></div>
      <svg viewBox="0 0 500 150" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient :id="id" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".025"/></linearGradient></defs>
        <path :d="path('expenseFen') + 'L500 150H0Z'" :fill="'url(#'+id+')'"/>
        <path v-for="key in series" :key="key" :d="path(key)" fill="none" :stroke="key === 'incomeFen' ? 'var(--blue)' : 'currentColor'" stroke-width="2.3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="points">
        <button v-for="(day,i) in data" :key="i" :aria-label="(i+1)+'日 支出'+money(day?.expenseFen || 0)+' 收入'+money(day?.incomeFen || 0)"
          @pointerenter="hover = i" @focus="hover = i" @blur="hover = undefined" @click="hover = i">
          <span v-if="hover === i" :class="{ flip: i >= end / 2 }">{{ i+1 }} 日<br>支出 {{ money(day?.expenseFen || 0) }}<br>收入 {{ money(day?.incomeFen || 0) }}</span>
        </button>
      </div>
      <div class="xaxis"><span v-for="n in [1,6,11,16,21,26,end]" :key="n">{{ n }}</span></div>
    </div>
    <div v-else class="empty chart-empty">暂无收支记录</div>
  </section>
</template>
