<script setup lang="ts">
import { computed, ref } from "vue"
import { money, useLedger } from "@/app/ledger.ts"
import { searchBills, summarize } from "@/domain/bills/query.ts"
import LedgerSelect from "@/components/LedgerSelect.vue"
import type { BillType } from "@/domain/model.ts"
import BillRows from "@/components/BillRows.vue"
import RangeFilter from "@/components/RangeFilter.vue"
import Glyph from "@/components/Glyph.vue"

const l = useLedger()
const text = ref(""), category = ref(""), type = ref<BillType | "">(""), attachment = ref("")
const filtered = computed(() => {
  const rows = searchBills(l.bills, l.categories, l.invoices, {
    ...l.period, text: text.value, categoryId: category.value, type: type.value || undefined,
    hasInvoice: attachment.value ? attachment.value !== "none" : undefined,
  })
  if (!["paid","pending"].includes(attachment.value)) return rows
  return rows.filter(b => b.invoiceIds.some(id => l.invoiceMap.get(id)?.reimbursed === (attachment.value === "paid")))
})
const summary = computed(() => summarize(filtered.value, l.categories, [], {}))
const limit = ref(80)
const groups = computed(() => {
  const byDay = new Map<string, typeof filtered.value>()
  for (const bill of filtered.value.slice(0,limit.value)) {
    const rows = byDay.get(bill.date) ?? []
    rows.push(bill)
    byDay.set(bill.date,rows)
  }
  return Array.from(byDay)
})
function reset() {
  text.value = category.value = attachment.value = ""
  type.value = ""
  l.period = {from:"", to:""}
}
</script>
<template>
  <div class="line"><h1>账单</h1><button class="bare" @click="reset"><Glyph name="refresh"/>重置筛选</button></div>
  <section class="card stack">
    <RangeFilter/>
    <div class="filters">
      <label class="search"><Glyph name="search"/><input v-model="text" type="search" aria-label="搜索账单" placeholder="备注、类别、发票号码或文件名"></label>
      <LedgerSelect v-model="type" label="收支类型" placeholder="全部收支" :options="{expense:'支出',income:'收入'}"/>
      <LedgerSelect v-model="category" label="筛选类别" placeholder="全部类别"/>
      <LedgerSelect v-model="attachment" label="发票状态" placeholder="全部票据" :options="{yes:'有发票',none:'无发票',pending:'待报销',paid:'已报销'}"/>
    </div>
    <div class="summary" aria-live="polite"><span>{{ filtered.length }} 笔</span>
      <span>支出 <b>{{ money(summary.expenseFen) }}</b></span><span>收入 <b class="income">{{ money(summary.incomeFen) }}</b></span>
    </div>
  </section>
  <section v-if="filtered.length" class="card records">
    <template v-for="[date, rows] in groups" :key="date">
      <div class="day">{{ date }} · {{ '周' + '日一二三四五六'[new Date(date+'T00:00:00').getDay()] }}</div>
      <BillRows :bills="rows || []"/>
    </template>
    <button v-if="filtered.length > limit" class="more" @click="limit += 80">加载更多</button>
  </section>
  <div v-else class="card empty"><Glyph name="bills"/>{{ l.bills.length ? '没有符合条件的账单' : '还没有账单' }}
    <button v-if="l.bills.length" @click="reset">清除筛选</button><button v-else @click="l.edit()">记第一笔</button>
  </div>
</template>
