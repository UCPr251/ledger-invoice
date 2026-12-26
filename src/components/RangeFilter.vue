<script setup lang="ts">
import { currentMonthKey, monthRange } from "@/domain/bills/dates.ts"
import { useLedger } from "@/app/ledger.ts"
import DateField from "./DateField.vue"
const l = useLedger()
const thisMonth = monthRange(currentMonthKey())
const last = new Date()
last.setDate(0)
const lastMonth = monthRange(last.getFullYear() + "-" + String(last.getMonth()+1).padStart(2,"0"))
const ranges = [{ label: "全部时间", value: {from:"",to:""} },{label:"本月",value:thisMonth},{label:"上月",value:lastMonth}]
</script>
<template>
  <div class="range">
    <div class="switches">
      <button v-for="r in ranges" :key="r.label" :aria-pressed="r.value.from === l.period.from && r.value.to === l.period.to" @click="l.period = {...r.value}">{{ r.label }}</button>
    </div>
    <div class="dates">
      <DateField v-model="l.period.from" label="开始日期"/>
      <span>至</span><DateField v-model="l.period.to" label="结束日期"/>
    </div>
  </div>
  <p v-if="l.period.to && l.period.from > l.period.to" class="error" role="alert">开始日期不能晚于结束日期</p>
</template>
