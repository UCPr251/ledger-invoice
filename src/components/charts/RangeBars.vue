<script setup lang="ts">
import { computed, ref } from "vue"
import { money, useLedger } from "@/app/ledger.ts"
import type { BillSummary } from "@/domain/bills/query.ts"
import type {Bill} from "@/domain/model.ts"
import type {Period} from "@/domain/invoices/register.ts"
import { stackedSeries } from "@/domain/bills/period.ts"

const props = defineProps<{ days: BillSummary["byDate"],period:Period,bills:Bill[] }>()
const l = useLedger()
const series = computed(() => stackedSeries(props.days,props.period.from,props.period.to,props.bills,l.finance,l.basis==="personal"))
const axisFormat = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 2 })
const labels=["自付","待回款","已收回","其他收入","补贴","报销回款"]
const colors=["#258673","#dea043","#78c7ad","#557bd0","#9675c8","#70b5e2"]
const keys=computed(()=>labels.map((label,i)=>({label,i})).filter(({i})=>series.value.data.some(d=>[...d.expense,...d.income][i])))
function pick({from,to}:Period) {
  if (l.page!=="bills") l.navigate("bills")
  l.period={from,to}
  hover.value=undefined
}
const hover = ref<number>()
const max = computed(() => {
  const amount = Math.max(100,...series.value.data.flatMap(d=>[d.expenseFen,d.incomeFen]))
  // 四等分的刻度取整到同一数量级，避免刚过一万就拉高到两万
  const step = 10 ** Math.floor(Math.log10(amount / 4))
  return Math.ceil(amount / (4 * step)) * 4 * step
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
      <small>左支出 · 右收入</small>
    </header>
    <div v-if="!keys.length" class="empty chart-empty">暂无计入统计的收支</div>
    <template v-else>
      <div class="stack-legend"><small v-for="k in keys" :key="k.i"><i class="dot" :style="{background:colors[k.i]}"/>{{k.label}}</small></div>
      <div class="plot" @mouseleave="hover = undefined">
        <div v-for="n in [4,3,2,1,0]" :key="n" class="gridline">
          <span>{{ axisFormat.format(Number((max*n/400).toFixed(2))) }}</span>
        </div>
        <div class="points">
          <button v-for="(d,i) in series.data" :key="d.label" :aria-label="d.title+' 支出'+money(d.expenseFen)+' 收入'+money(d.incomeFen)"
            @pointerenter="hover = i" @focus="hover = i" @blur="hover = undefined" @keydown.esc="hover = undefined" @click="pick(d)">
            <i v-for="(parts,side) in [d.expense,d.income]" :key="side" :style="{height:(side?d.incomeFen:d.expenseFen)/max*100+'%'}">
              <em v-for="(n,j) in parts" :key="j" :style="{flexGrow:n,background:colors[side*3+j]}"/>
            </i>
            <span v-if="hover === i" :class="{ flip: i >= series.data.length/2 }">{{ d.title }}<br>支出 {{ money(d.expenseFen) }} · 收入 {{ money(d.incomeFen) }}
              <template v-for="(n,j) in [...d.expense,...d.income]" :key="j"><template v-if="n"><br>{{labels[j]}} {{money(n)}}</template></template>
            </span>
          </button>
        </div>
        <div class="xaxis" aria-hidden="true">
          <span v-for="tick in ticks" :key="tick.idx" :style="{left:(tick.idx+.5)/series.data.length*100+'%'}">{{ tick.label }}</span>
        </div>
      </div>
    </template>
  </section>
</template>
