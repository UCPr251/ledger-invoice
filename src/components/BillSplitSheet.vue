<script setup lang="ts">
import { computed, ref } from "vue"
import { addFen, parseYuanToFen, formatFen } from "@/domain/money/money.ts"
import LedgerSelect from "./LedgerSelect.vue"
import DateField from "./DateField.vue"
import TripField from "./TripField.vue"
import type { Bill, BillType } from "@/domain/model.ts"
import type { SplitDraftLine } from "@/services/invoice-flow.ts"
import { money } from "@/app/ledger.ts"
import Sheet from "./Sheet.vue"
import Glyph from "./Glyph.vue"

const props = defineProps<{ lines: SplitDraftLine[], tripId: string, category: string, date: string, amount: string, type: BillType, invoiceId: string, useIssue: boolean, busy: boolean, error: string }>()
const emit = defineEmits<{back: [], save: [bills: Bill[]]}>()
function row(line?: SplitDraftLine) {
  return {id: crypto.randomUUID(), amount: line?.amountYuan || "", date: props.useIssue ? props.date : line?.date || props.date,
    tripId: props.tripId, category: props.category, remark: line?.remark || ""}
}
const drafts = ref(props.lines.length > 1 ? props.lines.map(row) : [row(),row()])
const target = computed(() => {
  try { return parseYuanToFen(props.amount) } catch { return null }
})
const sum = computed(() => {
  try { return drafts.value.reduce((total,d) => addFen(total, parseYuanToFen(d.amount || "0")), 0) }
  catch { return null }
})
const valid = computed(() => target.value !== null && target.value === sum.value && drafts.value.every(d => !!d.date && !!d.amount))
function submit() {
  if (!valid.value) return
  emit("save",drafts.value.map(d => ({
    id: d.id, type: props.type, date: d.date, categoryId: d.category, categorySource: "manual",
    ...(d.tripId ? {tripId:d.tripId} : {}),
    amountFen: parseYuanToFen(d.amount), remark: d.remark.trim(), invoiceId: props.invoiceId,
  })))
}
</script>
<template>
  <Sheet title="按明细拆开" :busy="busy" @close="emit('back')">
    <small>所有明细共用这张发票，金额合计应与整笔含税金额一致。</small>
    <div v-for="(d,i) in drafts" :key="d.id" class="split-row stack">
      <div class="line"><b>明细 {{ i + 1 }}</b>
        <button class="bare danger" :disabled="drafts.length <= 2" @click="drafts.splice(i,1)"><Glyph name="trash"/>移除</button>
      </div>
      <div class="pair">
        <input v-model="d.amount" inputmode="decimal" aria-label="明细金额" placeholder="含税金额">
        <DateField v-model="d.date" label="明细日期"/>
        <LedgerSelect v-model="d.category" label="明细类别" placeholder="未分类"/>
        <input v-model="d.remark" aria-label="明细备注" placeholder="备注">
      </div>
      <TripField v-model="d.tripId" :date="d.date" :label="'明细 '+(i+1)+' 所属行程'"/>
    </div>
    <button @click="drafts.push(row())"><Glyph name="plus"/>增加明细</button>
    <button v-if="target && sum !== null && sum < target && drafts.filter(d => !d.amount).length === 1" @click="drafts.find(d => !d.amount)!.amount = formatFen(target-sum)">填入剩余 {{ money(target-sum) }}</button>
    <template #footer>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p :class="valid ? 'hint' : 'warn'">{{ target === null ? '请返回填写整笔金额' : sum === null ? '请检查明细金额' : '明细合计 '+money(sum)+' / '+money(target) }}</p>
      <button :disabled="busy" @click="emit('back')">返回</button><button class="primary" :disabled="busy || !valid" @click="submit">保存 {{ drafts.length }} 笔</button>
    </template>
  </Sheet>
</template>
