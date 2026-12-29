<script setup lang="ts">
import {computed,ref} from "vue"
import {money,useLedger} from "@/app/ledger.ts"
import {type Costs,type ClaimSelection,invoiceTrips} from "@/domain/bills/claim-costs.ts"
import {addFen} from "@/domain/money/money.ts"
import Sheet from "./Sheet.vue"
import InvoicePreview from "./InvoicePreview.vue"
import type {InvoiceIndexRow} from "@/storage/normalize.ts"

const l=useLedger()
const props=defineProps<{costs:Costs}>()
const emit=defineEmits<{apply:[ClaimSelection],close:[]}>()
const invoiceIds=ref(props.costs.invoices.map(g=>g.invoice.id))
const billIds=ref(props.costs.expenses.map(b=>b.id))
const preview=ref<InvoiceIndexRow>()
const sum=computed(()=>{
  const invoices=new Set(invoiceIds.value), bills=new Set(billIds.value)
  const subtotal=props.costs.invoices.reduce((v,g)=>invoices.has(g.invoice.id)?addFen(v,g.amountFen):v,0)
  return props.costs.expenses.reduce((v,b)=>bills.has(b.id)?addFen(v,b.amountFen):v,subtotal)
})
</script>
<template>
  <Sheet title="新增费用" v-show="!preview" @close="emit('close')">
    <small>仅补入选中的费用。未选项保存后不再提醒，仍可在编辑时手选。原差补与其他调整保持不变。</small>
    <div class="claim-picker">
      <div v-for="g in costs.invoices" :key="g.invoice.id" class="line">
        <label class="grow">
          <input type="checkbox" v-model="invoiceIds" :value="g.invoice.id">
          <span>{{g.invoice.fileName}}<small>{{invoiceTrips(g).map(id=>l.tripMap.get(id)?.name).join('、')}} · {{money(g.amountFen)}}</small></span>
        </label>
        <button class="link" @click="preview=g.invoice">预览</button>
      </div>
      <label v-for="b in costs.expenses" :key="b.id" class="line">
        <input type="checkbox" v-model="billIds" :value="b.id">
        <span class="grow">{{b.remark || l.categoryMap.get(b.categoryId)?.name || '无票支出'}}<small>{{b.date}} · {{l.tripMap.get(b.tripId || '')?.name}} · 无票</small></span>
        <b>{{money(b.amountFen)}}</b>
      </label>
    </div>
    <template #footer>
      <button @click="emit('close')">取消</button>
      <button class="primary" @click="emit('apply',{invoiceIds,billIds})">{{sum?'补入 '+money(sum):'忽略本次新增'}}</button>
    </template>
  </Sheet>
  <InvoicePreview v-if="preview" :file="preview" @close="preview=undefined"/>
</template>
