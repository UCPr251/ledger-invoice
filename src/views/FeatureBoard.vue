<script setup lang="ts">
import {ref} from "vue"
import {message,useLedger} from "@/app/ledger.ts"
import type {Features} from "@/domain/model.ts"
import BasisSwitch from "@/components/BasisSwitch.vue"
import AllowanceSettings from "@/components/AllowanceSettings.vue"
import Glyph from "@/components/Glyph.vue"

const l = useLedger()
const saving = ref(false), error = ref("")
const switches = [
  {key:"invoices",name:"发票功能",icon:"invoices",text:"挂票记账、发票识别、报销状态和导出。关闭后保留已有发票，普通附件仍可使用。"},
  {key:"claims",name:"报销单",icon:"claims",text:"独立页面管理发票、差补和无票费用，查看填报统计并导出整单发票。"},
  {key:"matching",name:"待补票匹配",icon:"link",text:"先记支出再补票，导入时自动推荐可关联的已有账单。"},
  {key:"trips",name:"出差行程",icon:"trips",text:"跨月归集差旅费用。账单关联行程后，可按行程管理账单、发票和报销单。"},
  {key:"similar",name:"相似账单提醒",icon:"search",text:"同日同金额，或同类别同金额且相差一天时提醒，仍可继续保存。"},
] as const
function locked(key:keyof Features) { return !l.features.invoices && (key==="claims" || key==="matching") }
async function toggle(key:keyof Features) {
  if (locked(key) || saving.value) return
  saving.value=true
  error.value=""
  try {
    const features={...l.features,[key]:!l.features[key]}
    await l.repo.saveSettings({features})
    l.features=features
    if (!features.trips) l.tripId=""
  } catch(e) { error.value=message(e) }
  finally {saving.value=false}
}
</script>
<template>
  <section class="card capabilities">
    <header><h2>{{ l.bookName }} · 账本功能</h2><small>仅影响当前账本，开关随工作空间同步。</small></header>
    <div v-for="item in switches" :key="item.key" class="feature" :class="{locked:locked(item.key),child:item.key==='claims'||item.key==='matching'}">
      <span class="feature-icon"><Glyph :name="item.icon"/></span>
      <div class="grow"><b>{{ item.name }}</b><small>{{ item.text }}</small></div>
      <button role="switch" class="toggle" :aria-label="item.name" :aria-checked="!locked(item.key) && l.features[item.key]"
        :disabled="saving || locked(item.key)" @click="toggle(item.key)"><i/></button>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
  <section v-if="l.features.invoices" class="card stack">
    <div class="line"><h2>收支统计</h2><BasisSwitch compact/></div>
    <p>本月、账单和行程共用此设置。实际收支按账单日计支出，按到账日计报销回款。个人收支从原支出中扣除已收回的金额，保留自付部分。</p>
    <small>每月预算按个人支出计算。差补与定额补贴按报销单的收入设置处理。</small>
  </section>
  <AllowanceSettings/>
</template>
