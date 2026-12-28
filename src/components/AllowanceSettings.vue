<script setup lang="ts">
import {ref} from "vue"
import {message,money,useLedger} from "@/app/ledger.ts"
import {formatFen,parseYuanToFen} from "@/domain/money/money.ts"
import Glyph from "./Glyph.vue"
import Sheet from "./Sheet.vue"

const l=useLedger()
const open=ref(false), auto=ref(false), busy=ref(false), error=ref("")
const rates=ref<{name:string,amount:string}[]>([])
function edit() {
  error.value=""
  auto.value=l.allowance.autoIncome
  rates.value=l.allowance.rates.map(r=>({name:r.name,amount:formatFen(r.dailyFen)}))
  open.value=true
}
async function save() {
  if (!l.claiming || busy.value) return
  busy.value=true
  try {
    const allowance={autoIncome:auto.value,rates:rates.value.map(r=>({name:r.name.trim(),dailyFen:parseYuanToFen(r.amount)}))}
    await l.repo.saveSettings({allowance})
    l.allowance=allowance
    open.value=false
    l.notify("已保存当前账本的差补设置")
  } catch(e) {error.value=message(e)}
  finally {busy.value=false}
}
</script>
<template>
  <section class="card stack allowance-settings" :class="{locked:!l.claiming}">
    <div class="line"><h2>差补设置</h2><button :disabled="!l.claiming" @click="edit"><Glyph name="edit"/>设置差补</button></div>
    <template v-if="l.claiming">
      <div v-for="r in l.allowance.rates" :key="r.name" class="line"><span>{{r.name}}</span><b>{{money(r.dailyFen)}} / 天</b></div>
      <small>{{ l.allowance.autoIncome?'到账后自动记为收入':'到账后不自动记收入' }} · {{l.allowance.rates.length?'行程按出发至返回的自然日计算':'新建时不预填差补'}}</small>
    </template>
    <small v-else>启用发票功能和报销单后可配置。</small>
  </section>
  <Sheet v-if="open && l.claiming" :title="l.bookName+' · 差补设置'" :busy="busy" @close="open=false">
    <div class="capabilities">
      <div class="feature">
        <div class="grow"><b>到账后自动记为收入</b><small>实收差补和定额补贴按到账日合记一笔收入。保存过的到账记录不受影响。</small></div>
        <button class="toggle" role="switch" aria-label="到账后自动记为收入" :aria-checked="auto" @click="auto=!auto"><i/></button>
      </div>
    </div>
    <div class="line"><b>每日差补标准</b><button class="link" @click="rates.push({name:'',amount:''})"><Glyph name="plus"/>添加标准</button></div>
    <div v-for="(r,i) in rates" :key="i" class="rate-row">
      <label class="field">补贴名称<input v-model="r.name" placeholder="如伙食补贴" maxlength="32"></label>
      <label class="field">元 / 天<input v-model="r.amount" inputmode="decimal" placeholder="0.00"></label>
      <button class="bare square danger" :aria-label="'移除标准 '+r.name" @click="rates.splice(i,1)"><Glyph name="trash"/></button>
    </div>
    <small>每项标准单独计算，可在报销单里改天数和单价。清空标准后可手动添加差补。</small>
    <template #footer>
      <p v-if="error" class="error">{{error}}</p>
      <button :disabled="busy" @click="open=false">取消</button>
      <button :disabled="busy" class="primary" @click="save">保存设置</button>
    </template>
  </Sheet>
</template>
