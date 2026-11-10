<script setup lang="ts">
import { computed, ref } from "vue"
import type { LedgerRepository } from "@/storage/repository.ts"
import BillBoard from "@/views/BillBoard.vue"
import CategoryBoard from "@/views/CategoryBoard.vue"
import DataBoard from "@/views/DataBoard.vue"
import InvoiceBoard from "@/views/InvoiceBoard.vue"
import IconLibrary from "@/views/IconLibrary.vue"
import MonthBoard from "@/views/MonthBoard.vue"
import TryMatch from "@/views/TryMatch.vue"

const props = defineProps<{
  mobile: boolean
  repo: LedgerRepository
}>()

const pages = [
  { id: "month", label: "本月" },
  { id: "bills", label: "账单" },
  { id: "categories", label: "类别" },
  { id: "try", label: "试一试" },
  { id: "icons", label: "图标" },
  { id: "invoices", label: "发票" },
  { id: "data", label: "数据" },
] as const

type PageId = typeof pages[number]["id"]

const page = ref<PageId>("month")
const currentLabel = computed(() => pages.find((item) => item.id === page.value)?.label ?? "")
</script>

<template>
  <div class="ledger" :class="{ 'is-mobile': props.mobile }">
    <nav class="nav" aria-label="账票本">
      <button
        v-for="item in pages"
        :key="item.id"
        type="button"
        class="nav__item"
        :class="{ 'is-current': page === item.id }"
        :aria-current="page === item.id ? 'page' : undefined"
        @click="page = item.id"
      >{{ item.label }}</button>
    </nav>
    <div class="ledger__body">
      <MonthBoard v-if="page === 'month'" :repo="props.repo" :mobile="props.mobile" />
      <BillBoard v-else-if="page === 'bills'" :repo="props.repo" :mobile="props.mobile" />
      <CategoryBoard v-else-if="page === 'categories'" :repo="props.repo" :mobile="props.mobile" />
      <TryMatch v-else-if="page === 'try'" :repo="props.repo" />
      <IconLibrary v-else-if="page === 'icons'" :repo="props.repo" :mobile="props.mobile" />
      <InvoiceBoard v-else-if="page === 'invoices'" :repo="props.repo" />
      <DataBoard v-else-if="page === 'data'" :repo="props.repo" />
      <section v-else class="sheet">
        <h1>{{ currentLabel }}</h1>
      </section>
    </div>
  </div>
</template>
