<script setup lang="ts">
import {computed,ref} from "vue"
import {useLedger} from "@/app/ledger.ts"
import {nextClaimTrip,nextPeriod,periodText,refreshedTrip} from "@/domain/bills/claim-period.ts"
import type {ClaimTrip,Trip} from "@/domain/model.ts"
import {byDeparture,tripDays,tripLabel,tripSpan} from "@/domain/bills/trip-days.ts"
import Sheet from "./Sheet.vue"
import Glyph from "./Glyph.vue"

const l=useLedger()
const props=defineProps<{trips:ClaimTrip[],until:ReadonlyMap<string,string>}>()
const emit=defineEmits<{apply:[ClaimTrip[]],close:[]}>()
const query=ref("")
const before=new Map(props.trips.map(t=>[t.id,t]))
const checked=ref([...before.keys()])
const refresh=ref(false)
function different(t:Trip) {
  const snapshot=before.get(t.id)
  if (!snapshot) return false
  const {period,asOf,...saved}=snapshot
  return JSON.stringify(saved)!==JSON.stringify(t)
}
const list=computed(()=>[...l.trips].sort(byDeparture))
const changed=computed(()=>list.value.filter(different))
const shown=computed(()=>list.value.filter(t=>[tripLabel(t),t.note,t.from,t.to].join(" ").toLowerCase().includes(query.value.trim().toLowerCase())))
const selection=computed(()=>{
  const ids=new Set(checked.value)
  return list.value.filter(t=>ids.has(t.id)).map(t=>before.get(t.id) ?? nextClaimTrip(t,props.until,l.today))
})
const preview=computed(()=>{
  try {
    const routes=selection.value.map(t=>refresh.value && before.has(t.id) ? refreshedTrip(t,l.tripMap.get(t.id)!,l.today) : t)
    return {routes,error:""}
  } catch(e) { return {routes:selection.value,error:(e as Error).message} }
})
const removed=computed(()=>props.trips.filter(t=>!checked.value.includes(t.id)))
const span=computed(()=>tripSpan(preview.value.routes))
</script>
<template>
  <Sheet title="关联行程" class="trip-selector" @close="emit('close')">
    <label v-if="l.trips.length>4" class="search"><Glyph name="search"/><input type="search" v-model="query" aria-label="搜索行程" placeholder="搜索行程、路线或项目"></label>
    <div class="line trip-tally">
      <div aria-live="polite">
        <b>已选 {{selection.length}} 个 · 覆盖 {{span.days}} 天</b>
        <small v-if="span.overlap || span.gaps">重叠 {{span.overlap}} 天 · 间隔 {{span.gaps}} 天</small>
        <small v-else-if="list.length>1">差补按实际出差日期去重</small>
      </div>
      <button class="link" :disabled="!checked.length" @click="checked=[]">清空选择</button>
    </div>
    <div v-if="changed.length" class="hint">
      <label class="check-line"><input type="checkbox" v-model="refresh">更新已修改的行程信息</label>
      <small>缩短行程会移出超出区间的费用和差补，原账单保留。延长行程后可调整报销截止日。</small>
    </div>
    <div class="trip-picks">
      <label v-for="t in shown" :key="t.id" class="line" :class="{chosen:checked.includes(t.id),removing:before.has(t.id) && !checked.includes(t.id)}">
        <input v-model="checked" type="checkbox" :value="t.id" :aria-label="t.name" :disabled="!t.to && t.from>l.today && !before.has(t.id)">
        <span class="grow">
          <b>{{tripLabel(t)}}</b>
          <small v-if="!t.to && t.from>l.today">{{t.from}} 出发 · 待出发</small>
          <small v-else>{{t.from}} 至 {{t.to || '今天'}} · {{tripDays(t,l.today)}} 天{{t.to?'':' · 进行中'}}</small>
          <small v-if="!before.has(t.id) && until.has(t.id) && nextPeriod(t,until.get(t.id),l.today)">续报 {{periodText(nextClaimTrip(t,until,l.today))}}</small>
          <small v-if="t.note">{{t.note}}</small>
        </span>
        <span v-if="l.claimIndex.byTrip.has(t.id)" class="tag">有报销单</span>
      </label>
      <small v-if="!shown.length">{{l.trips.length?'没有匹配的行程':'还没有行程，可直接选择发票或无票支出。'}}</small>
    </div>
    <template #footer>
      <p v-if="preview.error" class="error">{{preview.error}}</p>
      <p v-if="before.size" :class="removed.length?'warn':'hint'" :title="removed.map(t=>t.name).join('、')">取消关联会移出相应支出、整张跨行程发票和补贴，原账单保留。</p>
      <button @click="emit('close')">取消</button>
      <button class="primary" :disabled="!!preview.error" @click="emit('apply',preview.routes)">{{removed.length?'确认调整':'确定'}} · {{selection.length}}</button>
    </template>
  </Sheet>
</template>
