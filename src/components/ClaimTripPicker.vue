<script setup lang="ts">
import {computed,ref} from "vue"
import {useLedger} from "@/app/ledger.ts"
import type {Trip} from "@/domain/model.ts"
import {byDeparture,tripDays,tripLabel,tripSpan} from "@/domain/bills/trip-days.ts"
import Sheet from "./Sheet.vue"
import Glyph from "./Glyph.vue"

const l=useLedger()
const props=defineProps<{trips:Trip[]}>()
const emit=defineEmits<{apply:[Trip[]],close:[]}>()
const query=ref("")
const before=new Map(props.trips.map(t=>[t.id,t]))
const checked=ref([...before.keys()])
const refresh=ref(false)
const list=computed(()=>[...l.trips].sort(byDeparture))
const changed=computed(()=>list.value.filter(t=>before.has(t.id) && JSON.stringify(before.get(t.id))!==JSON.stringify(t)))
const shown=computed(()=>list.value.filter(t=>[tripLabel(t),t.note,t.from,t.to].join(" ").toLowerCase().includes(query.value.trim().toLowerCase())))
const selection=computed(()=>{
  const ids=new Set(checked.value)
  return list.value.filter(t=>ids.has(t.id)).map(t=>refresh.value ? t : before.get(t.id) ?? t)
})
const removed=computed(()=>props.trips.filter(t=>!checked.value.includes(t.id)))
const span=computed(()=>tripSpan(selection.value))
</script>
<template>
  <Sheet title="关联行程" class="trip-selector" @close="emit('close')">
    <label v-if="l.trips.length>4" class="search"><Glyph name="search"/><input type="search" v-model="query" placeholder="搜索行程、路线或项目"></label>
    <div class="line"><b>已选 {{selection.length}} 个 · 覆盖 {{span.days}} 天</b>
      <button v-if="checked.length" class="link" @click="checked=[]">清空选择</button>
    </div>
    <div v-if="changed.length" class="hint">
      <label class="check-line"><input type="checkbox" v-model="refresh">更新已修改的行程信息</label>
      <small>保留原有差补日期，移除超出新范围的部分。延长的日期可在差补日历中补选。</small>
    </div>
    <div class="trip-picks">
      <label v-for="t in shown" :key="t.id" class="line" :class="{chosen:checked.includes(t.id)}">
        <input v-model="checked" type="checkbox" :value="t.id" :aria-label="t.name">
        <span class="grow">
          <b>{{tripLabel(t)}}</b>
          <small>{{t.from}} 至 {{t.to}} · {{tripDays(t)}} 天</small>
          <small v-if="t.note">{{t.note}}</small>
        </span>
        <span v-if="l.claimIndex.byTrip.has(t.id)" class="tag">有报销单</span>
      </label>
      <small v-if="!shown.length">{{l.trips.length?'没有匹配的行程':'还没有行程，可直接选择发票或无票支出。'}}</small>
    </div>
    <small v-if="span.overlap || span.gaps">重叠 {{span.overlap}} 天 · 间隔 {{span.gaps}} 天，差补仅计实际覆盖日期。</small>
    <template #footer>
      <p v-if="removed.length" class="warn">取消 {{removed.map(t=>t.name).join('、')}} 会移出相应支出、整张跨行程发票和补贴，原账单保留。</p>
      <button @click="emit('close')">取消</button>
      <button class="primary" @click="emit('apply',selection)">{{removed.length?'确认调整':'确定'}} · {{selection.length}}</button>
    </template>
  </Sheet>
</template>
