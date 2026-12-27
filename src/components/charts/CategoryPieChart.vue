<script setup lang="ts">
import { computed, ref } from "vue"
import type { BillSummary } from "@/domain/bills/query.ts"
import { money, useLedger } from "@/app/ledger.ts"
const l = useLedger()
const emit = defineEmits<{ filter:[id:string,type:"expense"|"income"] }>()
function choose(id:string) {
  emit("filter",id,isIncome.value ? "income" : "expense")
}
const props = defineProps<{ items: BillSummary["byCategory"], total: number, income?: number, interactive?:boolean }>()
const showIncome = ref(false)
const isIncome = computed(() => !!props.income && (!props.total || showIncome.value))
const sum = computed(() => isIncome.value ? props.income! : props.total)
const colors = ["#189978","#6087e1","#edaf52","#9879d8","#e27c71","#56b8c7","#b2bc7c","#8c97ab"]
const slices = computed(() => {
  let angle = 0
  const key = isIncome.value ? "incomeFen" : "expenseFen"
  return props.items.filter(item => item[key]).sort((a,b) => b[key] - a[key]).map((item,i) => {
    const share = item[key] / sum.value * 100
    const color = colors[i%colors.length]
    const start = angle
    angle += share
    return { id: item.categoryId, amount: money(item[key]), name: l.categoryMap.get(item.categoryId)?.name || "未分类",
      color, percent: Number(share.toFixed(1))+"%", share, start }
  })
})
</script>
<template>
  <section class="card pie">
    <header class="line"><h2>{{ isIncome ? '收入' : '支出' }}构成</h2>
      <button v-if="total && income" class="link" @click="showIncome = !showIncome">{{ isIncome ? '查看支出' : '查看收入' }}</button>
      <small v-else>{{ slices.length }} 个类别</small>
    </header>
    <div class="pie-body">
      <div class="ring" :class="{interactive}">
        <svg viewBox="0 0 100 100" class="segments">
          <circle v-if="!sum" cx="50" cy="50" r="42" stroke="var(--line)"/>
          <circle v-for="s in slices" :key="s.id" cx="50" cy="50" r="42" pathLength="100" transform="rotate(-90 50 50)"
            :stroke="s.color" :stroke-dasharray="s.share+' '+(100-s.share)" :stroke-dashoffset="-s.start"
            :role="interactive ? 'button' : undefined" :tabindex="interactive ? 0 : undefined" :aria-label="s.name+' '+s.percent"
            @click="choose(s.id)" @keydown.enter.prevent="choose(s.id)" @keydown.space.prevent="choose(s.id)">
            <title>{{ s.name }} · {{ s.amount }} · {{ s.percent }}</title>
          </circle>
        </svg>
        <div><small>{{ isIncome ? '总收入' : '总支出' }}</small><b>{{ money(sum) }}</b></div>
      </div>
      <div v-if="sum" class="pie-list">
        <div v-for="s in slices" :key="s.id" :title="s.name+' '+s.amount" :class="{clickable:interactive}" @click="choose(s.id)">
          <i class="dot" :style="{background:s.color}"/><span>{{ s.name }}</span><b>{{ s.amount }}</b><small>{{ s.percent }}</small>
        </div>
      </div>
      <small v-else>暂无支出记录</small>
    </div>
  </section>
</template>
