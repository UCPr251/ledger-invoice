<script setup lang="ts">
import {computed,ref,watch} from "vue"
import {useLedger} from "@/app/ledger.ts"
import type {ClaimPeriod,ClaimTrip} from "@/domain/model.ts"
import {nextPeriod,periodError} from "@/domain/bills/claim-period.ts"
import {monthRange,validDate} from "@/domain/bills/dates.ts"
import DateField from "./DateField.vue"

const props=defineProps<{trip:ClaimTrip,until?:string,multiple:boolean}>()
const emit=defineEmits<{apply:[string,ClaimPeriod],error:[string,string]}>()
const l=useLedger()
const from=ref(""), to=ref("")
const returned=computed(()=>props.trip.to || l.tripMap.get(props.trip.id)?.to)
const end=computed(()=>returned.value || l.today)
const prefix=computed(()=>props.multiple ? props.trip.name+" " : "")
const problem=computed(()=>periodError(props.trip,{from:from.value,to:to.value}))
const following=computed(()=>nextPeriod(props.trip,props.until,l.today))
const yearEnd=computed(()=>from.value.slice(0,4)+"-12-31")
const monthEnd=computed(()=>validDate(from.value) && from.value>=props.trip.from && (!returned.value || from.value<=returned.value) ?
  monthRange(from.value.slice(0,7)).to : "")
watch(()=>props.trip.period,period=>{
  from.value=period?.from ?? ""
  to.value=period?.to ?? ""
},{immediate:true})
function update(start:string,end:string) {
  from.value=start
  to.value=end
  emit("error",props.trip.id,problem.value)
  if (!problem.value) emit("apply",props.trip.id,{from:start,to:end})
}
</script>
<template>
  <div class="claim-period">
    <div class="pair">
      <label class="field">报销开始
        <DateField :model-value="from" :min="trip.from" :max="trip.to" :label="prefix+'报销开始日期'" @update:model-value="update($event,to)"/>
      </label>
      <label class="field">报销截止
        <DateField :model-value="to" :min="trip.from" :max="trip.to" :label="prefix+'报销截止日期'" @update:model-value="update(from,$event)"/>
      </label>
    </div>
    <div class="period-quick">
      <button v-if="from && yearEnd>=trip.from && (!returned || yearEnd<returned)" :aria-pressed="yearEnd===to" @click="update(from,yearEnd)">截至年底</button>
      <button v-if="monthEnd && (!returned || monthEnd<returned) && monthEnd!==yearEnd" :aria-pressed="monthEnd===to" title="报至开始日期所在月的最后一天" @click="update(from,monthEnd)">截至月底</button>
      <button v-if="following && until && until>=trip.from" :aria-pressed="from===following.from" @click="update(following.from,to>=following.from?to:end)">接上期</button>
      <button v-if="to!==end && from" @click="update(from,end)">{{returned?'至返程日':'截至今天'}}</button>
      <button v-if="from!==trip.from || !to" @click="update(trip.from,end)">{{returned?'全程':'出发至今'}}</button>
    </div>
    <small v-if="problem" role="alert" class="error">{{problem}}</small>
    <small v-else-if="!trip.to && to>l.today" class="warn">截止日晚于今天，请核对未来日期的费用和预计差补。</small>
    <small v-else-if="until && following && until>=trip.from">上期截至 {{until}}，{{from===following.from?'已从次日接续':from<=until?'与上期重叠，已申请的费用和差补会跳过':'与上期间有空档'}}。</small>
  </div>
</template>
