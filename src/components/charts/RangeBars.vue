<script setup lang="ts">
import { computed, ref } from "vue"
import { money, useLedger } from "@/app/ledger.ts"
import type { BillSummary } from "@/domain/bills/query.ts"
import { periodSeries } from "@/domain/bills/period.ts"

const props = defineProps<{ days: BillSummary["byDate"] }>()
const l = useLedger()
const series = computed(() => periodSeries(props.days,l.period.from,l.period.to))
const hover = ref<number>()
const max = computed(() => {
  const amount = Math.max(100,...series.value.data.flatMap(d=>[d.expenseFen,d.incomeFen]))
  const step = 10 ** Math.floor(Math.log10(amount))
  return Math.ceil(amount/step)*step
})
const ticks = computed(() => {
  const data = series.value.data
  const count = Math.min(5,data.length)
  return Array.from({length:count},(_,i) => {
    const idx = Math.round(i*(data.length-1)/Math.max(1,count-1))
    const label = data[idx].label
    return {idx, label:label.length===10 ? label.slice(5) : label}
  })
})
</script>
<template>
  <section class="card range-bars">
    <header class="line">
      <h2>收支趋势 <small>按{{ series.unit }}</small></h2>
      <small class="legend"><i class="dot"/>支出<i class="dot"/>收入</small>
    </header>
    <div class="plot" @mouseleave="hover = undefined">
      <div v-for="n in [4,3,2,1,0]" :key="n" class="gridline">
        <span>{{ Number((max*n/400).toFixed(2)).toLocaleString('zh-CN',{notation:'compact'}) }}</span>
      </div>
      <div class="points">
        <button v-for="(d,i) in series.data" :key="d.label" :aria-label="d.title+' 支出'+money(d.expenseFen)+' 收入'+money(d.incomeFen)"
          @pointerenter="hover = i" @focus="hover = i" @blur="hover = undefined" @click="l.period = {from:d.from,to:d.to}; hover = undefined">
          <i v-if="d.expenseFen" :style="{height:d.expenseFen/max*100+'%'}"/>
          <i v-if="d.incomeFen" class="bar-in" :style="{height:d.incomeFen/max*100+'%'}"/>
          <span v-if="hover === i" :class="{ flip: i >= series.data.length/2 }">{{ d.title }}<br>支出 {{ money(d.expenseFen) }}<br>收入 {{ money(d.incomeFen) }}</span>
        </button>
      </div>
      <div class="xaxis">
        <span v-for="tick in ticks" :key="tick.idx" :style="{left:(tick.idx+.5)/series.data.length*100+'%'}">{{ tick.label }}</span>
      </div>
    </div>
  </section>
</template>
