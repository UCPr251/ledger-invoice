<script setup lang="ts">
import {useLedger} from "@/app/ledger.ts"
const l=useLedger()
</script>
<template>
  <div v-if="l.features.invoices" class="switches basis-switch" role="group" aria-label="收支统计方式">
    <button :aria-pressed="l.basis==='cash'" @click="l.setBasis('cash')">实际收支</button>
    <button :aria-pressed="l.basis==='personal'" @click="l.setBasis('personal')">个人收支</button>
  </div>
</template>
