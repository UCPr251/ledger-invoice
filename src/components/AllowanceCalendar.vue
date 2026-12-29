<script setup lang="ts">
import {computed,reactive,ref} from "vue"
import {monthRange,validDate} from "@/domain/bills/dates.ts"
import {datesBetween,units} from "@/domain/bills/trip-days.ts"
import {parseYuanToFen} from "@/domain/money/money.ts"
import type {LineInput} from "@/domain/bills/allowance.ts"
import {assignDay,setRange,type CalendarPlan,type CalendarExtension} from "@/domain/bills/allowance-calendar.ts"
import {message} from "@/app/ledger.ts"
import DateField from "./DateField.vue"
import Glyph from "./Glyph.vue"
import Sheet from "./Sheet.vue"

const props=defineProps<{plan:CalendarPlan,row:LineInput,adding:boolean,extension?:CalendarExtension}>()
const emit=defineEmits<{close:[],apply:[CalendarPlan,string,string?]}>()
function copyPlan() {
  const chosen=new Map([...props.plan.chosen].map(([id,days])=>[id,{...days}]))
  return {...props.plan,chosen}
}
const plan=reactive(copyPlan())
const amount=ref(props.row.amount)
const dates=computed(()=>[...plan.calendar.keys()].sort())
const months=computed(()=>[...new Set(dates.value.map(d=>d.slice(0,7)))])
const shared=computed(()=>dates.value.filter(d=>plan.calendar.get(d)!.trips.length>1))
const reserved=computed(()=>dates.value.reduce((n,d)=>n+plan.calendar.get(d)!.reserved,0)/2)
const other=computed(()=>dates.value.reduce((n,d)=>n+plan.calendar.get(d)!.other,0)/2)
const available=computed(()=>dates.value.some(d=>plan.calendar.get(d)!.left>0))
const chosen=computed(()=>[...plan.chosen.values()].flatMap(r=>Object.keys(r)).sort())
const focus=ref(chosen.value[0] ?? dates.value[0])
const month=computed(()=>focus.value.slice(0,7))
const index=computed(()=>months.value.indexOf(month.value))
const state=computed(()=>plan.calendar.get(focus.value)!)
const total=computed(()=>[...plan.chosen.values()].reduce((n,r)=>n+units(r),0)/2)
const start=ref(focus.value),end=ref(chosen.value.at(-1) ?? dates.value.at(-1)!),error=ref("")
const range=ref(false)
const trip=computed(()=>state.value.trips.find(t=>t.id===props.row.tripId))
const extended=computed(()=>{
  const last=chosen.value.at(-1)
  if (last && props.extension && last>props.extension.to) return last
})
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
  focus.value=dates.value.find(d=>d.startsWith(months.value[index.value+offset]))!
}
function toggleRange() {
  error.value=""
  range.value=!range.value
  start.value=chosen.value[0] ?? dates.value[0]
  end.value=chosen.value.at(-1) ?? dates.value.at(-1)!
}
function applyRange(exclude:boolean) {
  try {
    if (!exclude && props.extension && validDate(end.value)) {
      const next=end.value>props.extension.to ? props.extension.until(end.value) : copyPlan()
      setRange(next,start.value,end.value)
      Object.assign(plan,next)
    } else setRange(plan,start.value,end.value,exclude)
    focus.value=chosen.value[0] ?? dates.value[0]
    error.value=""
    range.value=false
  } catch (e) {error.value=message(e)}
}
function reset() {
  Object.assign(plan,copyPlan())
  if (available.value) setRange(plan,dates.value[0],dates.value.at(-1)!)
  focus.value=chosen.value[0] ?? dates.value[0]
  range.value=false
  error.value=""
}
function submit() {
  if (range.value || props.adding && !total.value) return
  try {
    if (props.adding && !parseYuanToFen(amount.value)) throw new Error("请填写大于零的每日标准")
    emit("apply",plan,amount.value,extended.value)
  } catch(e) {error.value=message(e)}
}
function selected(id:string) { return plan.chosen.get(id)?.[focus.value] ?? 0 }
</script>
<template>
  <Sheet :title="adding?'新增差补':'调整差补日期'" class="allowance-calendar" @close="emit('close')">
    <div class="calendar-summary">
      <div class="line">
        <b>{{row.name}} · {{total}} 天</b>
        <button class="link" :aria-expanded="range" @click="toggleRange">{{range?'取消批量调整':'批量调整'}}</button>
      </div>
      <small v-if="trip">{{trip.name}} · 仅调整当前明细</small>
      <small v-else-if="adding">仅新增可用日期，保留已有差补。</small>
      <small v-if="chosen.length" class="selection-dates">已选 {{chosen[0]}}<template v-if="chosen[0]!==chosen.at(-1)"> 至 {{chosen.at(-1)}}</template></small>
      <small v-else-if="available">尚未选择日期</small>
      <small v-else-if="adding && other">本期没有剩余日期。可先调整原差补，留出新标准的日期。</small>
      <small v-else-if="adding">本期没有剩余日期，请核对其他报销单。</small>
      <label v-if="adding" class="line daily-rate">每日标准（元）<input v-model="amount" inputmode="decimal" placeholder="0.00" @input="error=''"></label>
    </div>
    <small v-if="extended && extension" class="warn">确认后「{{extension.name}}」的报销截止日将从 <time>{{extension.to}}</time> 延至 <time>{{extended}}</time>。请核对预计差补。</small>
    <div v-if="range" class="date-range stack">
      <div class="pair">
        <label class="field">开始<DateField v-model="start" label="差补开始"/></label>
        <label class="field">结束<DateField v-model="end" label="差补结束"/></label>
      </div>
      <small v-if="extension && end>extension.to">结束日晚于「{{extension.name}}」本期截止日，选「仅计这段」可预览延长结果。</small>
      <small v-else>仅计本期内可用的日期，自动跳过已用额度。{{trip?'此项限于本行程。':'重叠日优先归先出发的行程。'}}</small>
      <div class="pair">
        <button @click="applyRange(true)">排除这段</button>
        <button @click="applyRange(false)">仅计这段</button>
      </div>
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
      <small v-if="other" class="reserved">本单其他明细已用 {{other}} 天</small>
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
      <small v-if="state.left<2">{{state.other && state.reserved?'本单其他明细和其他报销单':state.other?'本单其他明细':'其他报销单'}}已计{{state.left?'半天，本段最多可计半天。':'全天，不能重复申请。'}}</small>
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
      <p v-if="error" class="error" role="alert">{{error}}</p>
      <button class="bare" @click="reset">恢复默认</button>
      <button @click="emit('close')">取消</button>
      <button :class="adding || total ? 'primary' : 'danger'" :disabled="range || adding && !total" @click="submit">{{extended?'延长并新增':adding?'确认新增':total?'确定 · '+total+' 天':'移除此项'}}</button>
    </template>
  </Sheet>
</template>
