<script setup lang="ts">
import { computed, ref } from "vue"
import { useLedger } from "@/app/ledger.ts"
import Glyph from "./Glyph.vue"

defineProps<{ compact?: boolean }>()
const l = useLedger()
const tipOpen = ref(false)
const tip = computed(() => l.basis === "cash" ? "回款按到账日计收入" : "回款抵扣原账单支出")
</script>
<template>
  <div v-if="l.features.invoices" class="line basis-header">
    <div class="switches basis-switch" role="group" aria-label="收支统计方式">
      <button :aria-pressed="l.basis === 'cash'" @click="l.setBasis('cash')">实际收支</button>
      <button :aria-pressed="l.basis === 'personal'" @click="l.setBasis('personal')">个人收支</button>
    </div>
    <template v-if="!compact">
      <button class="bare square tip-toggle" :aria-label="'统计说明，' + tip" :aria-expanded="tipOpen"
        @click="tipOpen = !tipOpen" @blur="tipOpen = false" @keydown.esc="tipOpen = false"><Glyph name="info"/></button>
      <small :class="{open:tipOpen}">{{ tip }}</small>
    </template>
  </div>
</template>
