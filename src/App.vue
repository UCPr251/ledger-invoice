<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from "vue"
import { createLedger, ledgerKey, type SaveFile } from "@/app/ledger.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import TripBoard from "@/views/TripBoard.vue"
import MonthBoard from "@/views/MonthBoard.vue"
import BillBoard from "@/views/BillBoard.vue"
import Sheet from "@/components/Sheet.vue"
import ClaimDetail from "@/views/ClaimDetail.vue"
import ClaimBoard from "@/views/ClaimBoard.vue"
import InvoiceBoard from "@/views/InvoiceBoard.vue"
import ManageBoard from "@/views/ManageBoard.vue"
import ClaimEditor from "@/components/ClaimEditor.vue"
import BatchSheet from "@/components/BatchSheet.vue"
import BillSheet from "@/components/BillSheet.vue"
import Glyph from "@/components/Glyph.vue"

const props = defineProps<{ mobile: boolean, repo: LedgerRepository, bookName: string, saveFile?: SaveFile }>()
const emit = defineEmits<{books: []}>()
const l = createLedger(props.repo, () => props.bookName, props.saveFile)
provide(ledgerKey, l)
const pages = computed(()=>([
  { id:"month", label:"本月" }, { id:"bills", label:"账单" }, { id:"invoices", label:"发票" },
  { id:"trips", label:"行程" }, { id:"claims", label:"报销单" }, { id:"manage", label:"管理" },
] as const).filter(item=>{
  if (item.id==="claims") return l.claiming
  if (item.id==="invoices" || item.id==="trips") return l.features[item.id]
  return true
}))
const picker = ref<HTMLInputElement>()
const scroll = ref<HTMLElement>()
watch([() => l.page, () => l.claimId], () => { scroll.value?.scrollTo(0, 0) })
onMounted(l.refresh)
onBeforeUnmount(l.dispose)
defineExpose({
  refresh: l.refresh,
})
</script>
<template>
  <div class="ledger" :class="{ 'is-mobile': mobile }">
    <header class="appbar">
      <button class="brand" :aria-label="'切换账本，当前为'+bookName" :title="bookName" aria-haspopup="dialog"
        :disabled="l.importing || !!l.editor || !!l.batchFiles || !!l.claimEditor" @click="emit('books')">
        <span><Glyph name="book"/></span><b>{{ bookName }}</b><Glyph name="down"/>
      </button>
      <nav aria-label="账票本" :style="{gridTemplateColumns:'repeat('+(pages.length+1)+',1fr)'}">
        <template v-for="(item,i) in pages" :key="item.id">
          <button v-if="i === Math.ceil(pages.length / 2)" class="add-mobile" :disabled="!l.ready || !!l.error || l.importing" @click="l.edit()">
            <span><Glyph name="plus"/></span>记一笔
          </button>
          <button :aria-current="l.page === item.id ? 'page' : undefined" @click="(l.page !== item.id || l.claimId) && l.navigate(item.id)">
            <Glyph :name="item.id"/>{{ item.label }}
          </button>
        </template>
      </nav>
      <div class="actions">
        <input v-if="l.features.invoices" ref="picker" type="file" hidden multiple accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" @change="l.recognize">
        <button v-if="l.features.invoices" class="attach" title="可一次选择多份 PDF，核对后保存" :disabled="!l.ready || !!l.error || l.importing" @click="picker?.click()"><Glyph name="upload"/>{{ l.importing ? '读取中…' : '挂票记账' }}</button>
        <button class="primary add-desktop" :disabled="!l.ready || !!l.error || l.importing" @click="l.edit()"><Glyph name="plus"/>记一笔</button>
      </div>
    </header>
    <slot/>
    <main ref="scroll">
      <div class="wrap">
        <div v-if="l.error" class="error line" role="alert">{{ l.error }}<button @click="l.refresh">重试</button></div>
        <div v-if="!l.ready && !l.error" class="skeleton" role="status">正在读取账本…</div>
        <template v-if="l.ready && !l.error">
          <MonthBoard v-if="l.page === 'month'"/>
          <BillBoard v-else-if="l.page === 'bills'"/>
          <InvoiceBoard v-else-if="l.page === 'invoices'"/>
          <ClaimBoard v-else-if="l.page === 'claims' && l.claiming"/>
          <TripBoard v-else-if="l.page === 'trips'"/>
          <ManageBoard v-else/>
        </template>
      </div>
    </main>
    <ClaimEditor v-if="l.claimEditor && l.claiming" :options="l.claimEditor" @close="l.claimEditor=null"/>
    <BatchSheet v-else-if="l.batchFiles" :files="l.batchFiles"/>
    <BillSheet v-else-if="l.editor" :key="l.editor.bill?.id || 'new'" :bill="l.editor.bill" :seed="l.editor.seed"/>
    <Sheet v-if="l.peekClaimId && l.claimIndex.byId.has(l.peekClaimId)" title="关联报销单" class="claim-peek" @close="l.peekClaimId=''">
      <ClaimDetail :claim="l.claimIndex.byId.get(l.peekClaimId)!" read-only/>
    </Sheet>
    <div v-if="l.toast" class="li-toast" role="status">{{ l.toast }}</div>
  </div>
</template>
