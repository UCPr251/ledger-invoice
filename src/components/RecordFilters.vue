<script setup lang="ts">
import { computed } from "vue"
import { useLedger } from "@/app/ledger.ts"
import { monthRange, shiftMonth } from "@/domain/bills/dates.ts"
import { stages } from "@/domain/bills/workflow.ts"
import DateField from "./DateField.vue"
import Glyph from "./Glyph.vue"
import LedgerSelect from "./LedgerSelect.vue"

defineProps<{ hideProgress?: boolean }>()
const emit = defineEmits<{ reset: [] }>()
const l = useLedger()
const states = { outstanding: "全部未到账", ...stages, none: "不报销" }
const ranges = computed(() => {
  const month = l.today.slice(0, 7)
  return [
    { label: "全部时间", value: { from: "", to: "" } },
    { label: "本月", value: monthRange(month) },
    { label: "上月", value: monthRange(shiftMonth(month, -1)) },
  ]
})
</script>
<template>
  <div class="range">
    <div class="switches" role="group" aria-label="快捷日期范围">
      <button v-for="r in ranges" :key="r.label" :aria-pressed="r.value.from === l.period.from && r.value.to === l.period.to"
        @click="l.period = {...r.value}">{{ r.label }}</button>
    </div>
    <div class="dates">
      <DateField v-model="l.period.from" label="开始日期"/>
      <span>至</span><DateField v-model="l.period.to" label="结束日期"/>
    </div>
    <button class="bare" @click="emit('reset')"><Glyph name="refresh"/>重置筛选</button>
  </div>
  <p v-if="l.period.to && l.period.from > l.period.to" class="error" role="alert">开始日期不能晚于结束日期</p>
  <div class="filters" :class="{'with-options': $slots.options}">
    <label class="search"><Glyph name="search"/><slot/></label>
    <div v-if="$slots.options" class="filter-options"><slot name="options"/></div>
    <div v-if="l.features.trips || (l.features.invoices && !hideProgress)" class="filter-scopes">
      <LedgerSelect v-if="l.features.trips" v-model="l.tripId" label="筛选行程" placeholder="全部行程" :options="l.tripOptions"/>
      <LedgerSelect v-if="l.features.invoices && !hideProgress" :model-value="l.status === 'all' ? '' : l.status"
        label="筛选报销进度" placeholder="全部进度" :options="states" @update:model-value="l.status = ($event || 'all') as typeof l.status"/>
    </div>
  </div>
</template>
