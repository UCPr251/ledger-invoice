<script setup lang="ts">
import { money, useLedger } from "@/app/ledger.ts"
import type { Bill } from "@/domain/model.ts"
import IconMark from "./IconMark.vue"
import Glyph from "./Glyph.vue"
defineProps<{ bills: Bill[], dated?: boolean, fullDate?: boolean }>()
const l = useLedger()
</script>
<template>
  <button v-for="b in bills" :key="b.id" class="record" @click="l.edit(b)">
    <span class="tile" :data-kind="b.type === 'income' ? 'income' : l.categoryMap.get(b.categoryId)?.icon">
      <IconMark :icon="l.categoryMap.get(b.categoryId)?.icon || 'other'" :custom-icons="l.icons"/>
    </span>
    <span class="grow">
      <strong>{{ l.categoryMap.get(b.categoryId)?.name || '未分类' }}</strong>
      <small>{{ [fullDate ? b.date : dated ? b.date.slice(5) : '', l.features.trips && b.tripId ? l.tripOptions[b.tripId] : '', b.attachments?.length ? b.attachments.length+' 个附件' : '', b.remark].filter(Boolean).join(' · ') || (b.type === 'expense' ? '支出' : '收入') }}</small>
    </span>
    <template v-if="l.features.invoices && b.invoiceId">
      <span class="tag" :class="{ paid: l.invoiceMap.get(b.invoiceId)?.reimbursed }">
        <Glyph name="invoices"/>{{ l.invoiceMap.get(b.invoiceId)?.reimbursed ? '已报销' : '待报销' }}
      </span>
    </template>
    <span v-else-if="l.claiming && b.claimId" class="tag paid">已到账</span>
    <span v-else-if="l.claiming && l.expenseClaims.has(b.id)" class="tag" :class="{paid:l.expenseClaims.get(b.id)?.state==='paid'}">{{l.expenseClaims.get(b.id)?.state==='paid'?'已报销':'无票报销'}}</span>
    <span v-else-if="l.matching && b.needsInvoice" class="tag">待补票</span>
    <strong class="amount" :class="{ income: b.type === 'income' }">{{ b.type === 'income' ? '+' : '−' }}{{ money(b.amountFen) }}</strong>
    <Glyph name="right"/>
  </button>
</template>
