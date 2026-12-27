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
      <small>{{ [fullDate ? b.date : dated ? b.date.slice(5) : '', b.remark].filter(Boolean).join(' · ') || (b.type === 'expense' ? '支出' : '收入') }}</small>
    </span>
    <template v-for="id in b.invoiceIds" :key="id">
      <span class="tag" :class="{ paid: l.invoiceMap.get(id)?.reimbursed }">
        <Glyph name="invoices"/>{{ l.invoiceMap.get(id)?.reimbursed ? '已报销' : '待报销' }}
      </span>
    </template>
    <strong class="amount" :class="{ income: b.type === 'income' }">{{ b.type === 'income' ? '+' : '−' }}{{ money(b.amountFen) }}</strong>
    <Glyph name="right"/>
  </button>
</template>
