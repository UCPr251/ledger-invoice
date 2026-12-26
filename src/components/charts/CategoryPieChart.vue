<script setup lang="ts">
import { computed } from "vue"
import type { BillSummary } from "@/domain/bills/query.ts"
import { money, useLedger } from "@/app/ledger.ts"
const l = useLedger()
const props = defineProps<{ items: BillSummary["byCategory"], total: number }>()
const colors = ["#189978","#6087e1","#edaf52","#9879d8","#e27c71","#56b8c7","#b2bc7c","#8c97ab"]
const slices = computed(() => {
  let angle = 0
  return props.items.filter(item => item.expenseFen).sort((a,b) => b.expenseFen - a.expenseFen).map((item,i) => {
    const share = item.expenseFen / props.total * 100
    const color = colors[i%colors.length]
    const start = angle
    angle += share
    return { id: item.categoryId, amount: money(item.expenseFen), name: l.categoryMap.get(item.categoryId)?.name || "未分类",
      color, percent: Number(share.toFixed(1))+"%", stop: color+" "+start+"% "+angle+"%" }
  })
})
</script>
<template>
  <section class="card pie">
    <header class="line"><h2>支出构成</h2><small>{{ slices.length }} 个类别</small></header>
    <div class="pie-body">
      <div class="ring" :style="{background: total ? 'conic-gradient('+slices.map(s => s.stop).join(',')+')' : 'var(--line)'}">
        <div><small>总支出</small><b>{{ money(total) }}</b></div>
      </div>
      <div v-if="total" class="pie-list">
        <div v-for="s in slices" :key="s.id" :title="s.name+' '+s.amount">
          <i class="dot" :style="{background:s.color}"/><span>{{ s.name }}</span><b>{{ s.amount }}</b><small>{{ s.percent }}</small>
        </div>
      </div>
      <small v-else>暂无支出记录</small>
    </div>
  </section>
</template>
