<script setup lang="ts">
import {ref} from "vue"
import type {Progress,Stage} from "@/domain/model.ts"
import {draftProgress,stages} from "@/domain/bills/workflow.ts"
import {localToday} from "@/domain/bills/dates.ts"
import {formatFen,parseYuanToFen} from "@/domain/money/money.ts"
import LedgerSelect from "./LedgerSelect.vue"
import DateField from "./DateField.vue"

defineProps<{multiple?:boolean,bare?:boolean,compact?:boolean,inline?:boolean}>()
const model=defineModel<Progress|null>({required:true})
const amount=ref(model.value?.paidFen!=null ? formatFen(model.value.paidFen) : "")
function setStage(key:string) {
  if (!key) { model.value=null; amount.value=""; return }
  const p=model.value ?? draftProgress()
  const state=key as Stage
  amount.value=""
  model.value={...draftProgress(),state,note:p.note,
    submittedOn:state==="draft" ? "" : p.submittedOn || localToday(),
    paidOn:state==="paid" ? localToday() : ""}
}
function update(patch:Partial<Progress>) {
  if (model.value) model.value={...model.value,...patch}
}
function input(text:string) {
  amount.value=text
  try { update({paidFen:text.trim() ? parseYuanToFen(text) : null}) }
  catch { update({paidFen:NaN}) }
}
</script>
<template>
  <div class="progress-fields stack" :class="{inline}">
    <label v-if="bare" class="check-line"><input type="checkbox" :checked="!!model" @change="setStage(model?'':'draft')">这笔无票支出需要报销</label>
    <template v-if="model || !bare">
      <LedgerSelect :model-value="model?.state ?? ''" label="报销进度" placeholder="不报销" :options="stages" @update:model-value="setStage"/>
      <template v-if="model && model.state!=='draft'">
        <div class="pair">
          <label class="field">提交日期<DateField :model-value="model.submittedOn" label="提交日期" @update:model-value="update({submittedOn:$event})"/></label>
          <label v-if="model.state==='paid'" class="field">到账日期<DateField :model-value="model.paidOn" label="到账日期" @update:model-value="update({paidOn:$event})"/></label>
        </div>
        <label v-if="model.state==='paid' && !multiple && !compact" class="field">实际到账（元）
          <input inputmode="decimal" :value="amount" placeholder="留空按全额到账" @input="input(($event.target as HTMLInputElement).value)">
        </label>
        <small v-if="Number.isNaN(model.paidFen)" class="warn">请填写最多两位小数的金额</small>
        <input v-if="!compact || model.state==='returned'" :value="model.note" :placeholder="model.state==='returned'?'退回原因（可选）':'报销备注（可选）'" @input="update({note:($event.target as HTMLInputElement).value})">
      </template>
    </template>
  </div>
</template>
