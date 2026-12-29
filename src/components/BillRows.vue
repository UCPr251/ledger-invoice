<script setup lang="ts">
import {stages} from "@/domain/bills/workflow.ts"
import { money, useLedger } from "@/app/ledger.ts"
import type { Bill } from "@/domain/model.ts"
import IconMark from "./IconMark.vue"
import Glyph from "./Glyph.vue"
defineProps<{ bills: Bill[], dated?: boolean, fullDate?: boolean }>()
const l = useLedger()

function details(b: Bill, date: string) {
  const trip = l.features.trips && b.tripId ? l.tripMap.get(b.tripId)?.name : ""
  const attachments = b.attachments?.length ? b.attachments.length + " 个附件" : ""
  return [date, b.remark, attachments, trip].filter(Boolean).join(" · ") || (b.type === "expense" ? "支出" : "收入")
}
</script>
<template>
  <button v-for="b in bills" :key="b.id" class="record" @click="l.edit(b)">
    <span class="tile" :data-kind="b.type === 'income' ? 'income' : l.categoryMap.get(b.categoryId)?.icon">
      <IconMark :icon="l.categoryMap.get(b.categoryId)?.icon || 'other'" :custom-icons="l.icons"/>
    </span>
    <span class="grow">
      <strong>{{ l.categoryMap.get(b.categoryId)?.name || '未分类' }}</strong>
      <small>{{ details(b, fullDate ? b.date : dated ? b.date.slice(5) : '') }}</small>
    </span>
    <span v-if="l.matching && b.needsInvoice" class="tag">待补票</span>
    <span v-else-if="l.features.invoices && l.finance.progress.has(b.id)" class="tag" :data-stage="l.finance.progress.get(b.id)?.state">
      <Glyph v-if="b.invoiceId" name="invoices"/>{{stages[l.finance.progress.get(b.id)!.state]}}
    </span>
    <span v-else-if="l.features.invoices && b.invoiceId" class="tag" data-stage="none"><Glyph name="invoices"/>不报销</span>
    <span v-else-if="l.features.invoices && (b.claimId || b.refundOf)" class="tag" data-stage="paid">已到账</span>
    <span class="amount">
      <strong :class="{ income: b.type === 'income' }">{{ b.type === 'income' ? '+' : '−' }}{{ money(b.amountFen) }}</strong>
      <small v-if="l.features.invoices && l.finance.recovered.has(b.id) && (l.basis==='personal' || l.finance.recovered.get(b.id)!==b.amountFen)">自付 {{money(b.amountFen-(l.finance.recovered.get(b.id) ?? 0))}}</small>
    </span>
    <Glyph name="right"/>
  </button>
</template>
