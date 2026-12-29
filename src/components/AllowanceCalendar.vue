<script setup lang="ts">
import {computed,reactive,ref} from "vue"
import {monthRange} from "@/domain/bills/dates.ts"
import {datesBetween,units} from "@/domain/bills/trip-days.ts"
import {assignDay,setRange,type CalendarPlan} from "@/domain/bills/allowance-calendar.ts"
import {message} from "@/app/ledger.ts"
import DateField from "./DateField.vue"
import Glyph from "./Glyph.vue"
import Sheet from "./Sheet.vue"

const props=defineProps<{source:CalendarPlan,name:string,tripId?:string}>()
const emit=defineEmits<{close:[],apply:[CalendarPlan]}>()
const plan=reactive(props.source)
const dates=[...plan.calendar.keys()].sort()
const months=[...new Set(dates.map(d=>d.slice(0,7)))]
const shared=dates.filter(d=>plan.calendar.get(d)!.trips.length>1)
const reserved=dates.reduce((n,d)=>n+2-plan.calendar.get(d)!.left,0)/2
const focus=ref(shared.find(d=>plan.calendar.get(d)!.trips.some(t=>t.id===props.tripId))
  ?? dates.find(d=>plan.calendar.get(d)!.trips.some(t=>t.id===props.tripId)) ?? dates[0])
const month=computed(()=>focus.value.slice(0,7))
const index=computed(()=>months.indexOf(month.value))
const state=computed(()=>plan.calendar.get(focus.value)!)
const total=computed(()=>[...plan.chosen.values()].reduce((n,r)=>n+units(r),0)/2)
const start=ref(dates[0]),end=ref(dates.at(-1)!),error=ref("")
const range=ref(false)
const cells=computed(()=>{
  const {from,to}=monthRange(month.value)
  return [...datesBetween(from,to)].map(d=>{
    const day=plan.calendar.get(d)
    const count=day?.trips.reduce((n,t)=>n+(plan.chosen.get(t.id)?.[d] ?? 0),0)
    return {date:d,num:Number(d.slice(8)),count,locked:day?.left===0,shared:(day?.trips.length ?? 0)>1,
      column:d===from?(new Date(from).getUTCDay()+6)%7+1:undefined}
  })
})
const splitOptions=computed(()=>state.value.trips.flatMap((a,i)=>state.value.trips.slice(i+1).map(b=>({a,b}))))
function changeMonth(offset:number) {
  focus.value=dates.find(d=>d.startsWith(months[index.value+offset]))!
}
function applyRange(exclude:boolean) {
  try {
    setRange(plan,start.value,end.value,exclude)
    error.value=""
    range.value=false
  } catch (e) {error.value=message(e)}
}
function selected(id:string) { return plan.chosen.get(id)?.[focus.value] ?? 0 }
</script>
<template>
  <Sheet title="调整差补日期" class="allowance-calendar" @close="emit('close')">
    <div class="line"><b>{{name}} · {{total}} 天</b><button class="link" @click="range=!range">{{range?'收起区间':'批量调整'}}</button></div>
    <div v-if="range" class="date-range stack">
      <div class="pair">
        <label class="field">开始<DateField v-model="start" label="差补开始"/></label>
        <label class="field">结束<DateField v-model="end" label="差补结束"/></label>
      </div>
      <small>仅计所选区间会重新分配本项补贴，重叠日优先归先出发的行程。</small>
      <div class="pair">
        <button @click="applyRange(true)">排除这段</button>
        <button @click="applyRange(false)">仅计这段</button>
      </div>
      <small v-if="error" class="error">{{error}}</small>
    </div>
    <div class="line">
      <button class="bare square" aria-label="上个月" :disabled="!index" @click="changeMonth(-1)"><Glyph name="left"/></button>
      <b>{{month.replace('-',' 年 ')}} 月</b>
      <button class="bare square" aria-label="下个月" :disabled="index===months.length-1" @click="changeMonth(1)"><Glyph name="right"/></button>
    </div>
    <div class="day-grid">
      <small v-for="s in '一二三四五六日'" :key="s">{{s}}</small>
      <button v-for="cell in cells" :key="cell.date" :style="{gridColumnStart:cell.column}"
        :aria-pressed="focus===cell.date" :aria-label="cell.date" :disabled="cell.count===undefined"
        :class="{whole:cell.count===2,half:cell.count===1,shared:cell.shared,reserved:cell.locked}" @click="focus=cell.date">
        {{cell.num}}
      </button>
    </div>
    <div class="calendar-key">
      <small class="whole">全天</small><small class="half">半天</small><small>不计</small>
      <small v-if="shared.length" class="shared">重叠日</small>
      <small v-if="reserved" class="reserved">其他单已用 {{reserved}} 天</small>
    </div>
    <div v-if="shared.length" class="shared-dates">
      <span>重叠日</span>
      <button v-for="d in shared" :key="d" :aria-pressed="d===focus" @click="focus=d">{{d.slice(5)}}</button>
    </div>
    <div class="day-actions stack">
      <div class="line"><b>{{focus}}</b>
        <button v-if="state.left" class="link" @click="assignDay(plan,focus)">不计当天</button>
      </div>
      <small v-if="!state.left">其他报销单已占用全天，本单不可重复申请。</small>
      <small v-else-if="state.left===1">其他报销单已占用半天，本单最多可计半天。</small>
      <template v-if="state.left">
        <div v-for="t in state.trips" :key="t.id" class="line">
          <span class="grow">{{t.name}}</span>
          <div class="switches">
            <button :aria-label="t.name+' 半天'" :aria-pressed="selected(t.id)===1 && state.trips.every(r=>r.id===t.id || !selected(r.id))"
              @click="assignDay(plan,focus,t.id)">半天</button>
            <button v-if="state.left===2" :aria-label="t.name+' 全天'" :aria-pressed="selected(t.id)===2"
              @click="assignDay(plan,focus,t.id,t.id)">全天</button>
          </div>
        </div>
        <template v-if="state.left===2">
          <button v-for="{a,b} in splitOptions" :key="a.id+'/'+b.id"
            :aria-pressed="selected(a.id)===1 && selected(b.id)===1" @click="assignDay(plan,focus,a.id,b.id)">
            {{state.trips.length>2?a.name+'、'+b.name:'两个行程'}}各半天
          </button>
        </template>
      </template>
    </div>
    <template #footer>
      <button class="bare" @click="setRange(plan,dates[0],dates[dates.length-1])">恢复默认</button>
      <button @click="emit('close')">取消</button>
      <button class="primary" @click="emit('apply',plan)">{{total?'确定 · '+total+' 天':'移除此项'}}</button>
    </template>
  </Sheet>
</template>
