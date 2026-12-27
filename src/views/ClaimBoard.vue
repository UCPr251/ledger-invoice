<script setup lang="ts">
import {computed,onMounted,ref,shallowRef} from "vue"
import {message,money,useLedger} from "@/app/ledger.ts"
import {stages} from "@/domain/bills/workflow.ts"
import type {Claim} from "@/domain/model.ts"
import {localToday} from "@/domain/bills/dates.ts"
import {addFen,formatFen,parseYuanToFen} from "@/domain/money/money.ts"
import {invoiceGroups,sumGroups} from "@/domain/invoices/register.ts"
import LedgerSelect from "@/components/LedgerSelect.vue"
import Sheet from "@/components/Sheet.vue"
import Glyph from "@/components/Glyph.vue"
import DateField from "@/components/DateField.vue"
import InvoicePreview from "@/components/InvoicePreview.vue"
import type {InvoiceIndexRow} from "@/storage/normalize.ts"

const props=defineProps<{initial:string[]}>()
const emit=defineEmits<{clear:[]}>()
const l=useLedger()
const draft=ref<Claim>(), original=shallowRef<Claim>(), preview=ref<InvoiceIndexRow>()
const state=ref(""), requested=ref(""), received=ref(""), error=ref(""), query=ref("")
const removing=ref(false), busy=ref(false)
const groups=computed(()=>invoiceGroups(l.bills,l.invoices,{from:"",to:""}))
const options=computed(()=>groups.value.filter(g=>{
  const id=g.invoice.id
  return original.value?.invoiceIds.includes(id) || (!g.invoice.reimbursed && !l.claimMap.has(id))
}))
const shown=computed(()=>options.value.filter(g=>[g.invoice.fileName,g.invoice.invoiceNumber,...g.bills.map(b=>b.remark)].join(" ").includes(query.value.trim())))
const total=computed(()=>sumGroups(options.value.filter(g=>draft.value?.invoiceIds.includes(g.invoice.id))))
const records=computed(()=>l.claims.filter(c=>!state.value || c.state===state.value))
const outstanding=computed(()=>l.claims.filter(c=>c.state==="submitted").reduce((n,c)=>addFen(n,c.requestedFen),0))
function edit(c?:Claim, ids:string[]=[]) {
  original.value=c
  removing.value=false
  error.value=query.value=""
  draft.value=c ? {...c,invoiceIds:[...c.invoiceIds]} : {
    id:crypto.randomUUID(),name:"",state:"draft",invoiceIds:[...ids],requestedFen:0,paidFen:0,paidOn:"",submittedOn:"",note:"",
  }
  requested.value=c ? formatFen(c.requestedFen) : ""
  received.value=c?.paidFen ? formatFen(c.paidFen) : ""
}
onMounted(()=>{
  if (props.initial.length) {
    edit(undefined,props.initial)
    emit("clear")
  }
})
function progress(value:string) {
  const c=draft.value!
  c.state=(value || "draft") as Claim["state"]
  if (c.state!=="draft" && !c.submittedOn) c.submittedOn=localToday()
  if (c.state==="paid") {
    c.paidOn ||= localToday()
    received.value ||= requested.value || formatFen(total.value)
  }
}
async function save() {
  const c=draft.value
  if (!c || busy.value) return
  busy.value=true
  try {
    const next = removing.value ? null : {...c,name:c.name.trim(),note:c.note.trim(),
      requestedFen:requested.value.trim()?parseYuanToFen(requested.value):total.value,
      paidFen:c.state==="paid"?parseYuanToFen(received.value):0,paidOn:c.state==="paid"?c.paidOn:"",
      submittedOn:c.state==="draft"?"":c.submittedOn}
    await l.repo.changeClaim(next,original.value)
    await l.refreshLocal()
    draft.value=undefined
    l.notify(next?"报销单和发票状态已更新":"已解除报销单关联")
  } catch(e) {error.value=message(e)}
  finally {busy.value=false}
}
</script>
<template>
  <div class="line claim-top">
    <LedgerSelect v-model="state" label="报销进度" placeholder="全部进度" :options="stages"/>
    <button class="primary" @click="edit()"><Glyph name="plus"/>新建报销单</button>
  </div>
  <div class="hint">已提交待到账 {{money(outstanding)}} · 到账仅更新发票状态，不重复计收入。</div>
  <div v-if="!records.length" class="card empty"><Glyph name="bills"/>暂无报销单，可在发票列表勾选多张后创建。</div>
  <div class="work-cards">
    <article v-for="c in records" :key="c.id" class="card stack">
      <header class="line">
        <div class="grow"><h2>{{c.name}}</h2><small>{{ c.invoiceIds.length }} 张发票 {{ c.submittedOn ? '· '+c.submittedOn+' 提交' : '' }} {{ c.paidOn ? '· '+c.paidOn+' 到账' : '' }}</small></div>
        <span class="tag" :class="{paid:c.state==='paid'}">{{stages[c.state]}}</span>
      </header>
      <div class="work-figures">
        <div>申请金额<b>{{money(c.requestedFen)}}</b></div>
        <div>实际到账<b class="income">{{c.state==='paid'?money(c.paidFen):'—'}}</b></div>
      </div>
      <small v-if="c.note">{{c.note}}</small>
      <div class="line">
        <span v-if="c.state==='paid' && c.requestedFen!==c.paidFen" class="tag">{{c.requestedFen>c.paidFen?'少到账':'多到账'}} {{money(Math.abs(c.requestedFen-c.paidFen))}}</span>
        <button class="link" @click="edit(c)">查看与更新<Glyph name="right"/></button>
      </div>
    </article>
  </div>
  <Sheet v-if="draft" v-show="!preview" :title="removing?'删除报销单':original?'更新报销单':'新建报销单'" :busy="busy" @close="draft=undefined">
    <p v-if="removing">确认删除「{{draft.name}}」？保留全部账单、发票及当前报销状态。</p>
    <template v-else>
      <label class="field">报销单名称<input v-model="draft.name" maxlength="64" autofocus placeholder="例如，12 月昆明差旅费"></label>
      <div class="pair">
        <div class="field">报销进度<LedgerSelect :model-value="draft.state==='draft'?'':draft.state" label="报销进度" placeholder="待提交"
          :options="{submitted:'已提交',returned:'已退回',paid:'已到账'}" @update:model-value="progress"/></div>
        <label class="field">申请金额（元）<input v-model="requested" inputmode="decimal" :placeholder="formatFen(total)"></label>
        <label v-if="draft.state!=='draft'" class="field">提交日期<DateField v-model="draft.submittedOn" label="提交日期"/></label>
        <template v-if="draft.state==='paid'">
          <label class="field">到账日期<DateField v-model="draft.paidOn" label="到账日期"/></label>
          <label class="field">实际到账（元）<input v-model="received" inputmode="decimal"></label>
        </template>
      </div>
      <label class="field">备注<input v-model="draft.note" placeholder="例如，差额或退回原因"></label>
      <div class="line"><b>已选 {{draft.invoiceIds.length}} 张 · {{money(total)}}</b><button class="link" @click="requested=formatFen(total)">用所选合计</button></div>
      <small>合计包含整张票关联的所有账单。到账后整张票标为已报销，部分核销时保留差额。</small>
      <input v-if="options.length>4" v-model="query" type="search" placeholder="搜索发票或账单备注">
      <div class="claim-picker">
        <div v-for="g in shown" :key="g.invoice.id" class="line">
          <label class="grow"><input v-model="draft.invoiceIds" type="checkbox" :value="g.invoice.id">
            <span>{{g.invoice.fileName}}<small>{{g.bills[0].date}} · {{money(g.amountFen)}}</small></span>
          </label>
          <button class="link" @click="preview=g.invoice">预览</button>
        </div>
        <small v-if="!shown.length">暂无可选发票，已报销或已关联其他报销单的发票不会重复列出。</small>
      </div>
    </template>
    <template #footer>
      <p v-if="error" class="error">{{error}}</p>
      <button v-if="original && !removing" class="danger bare" :disabled="busy" @click="removing=true">删除</button>
      <button :disabled="busy" @click="draft=undefined">取消</button>
      <button class="primary" :disabled="busy || !removing && (!draft.name.trim() || !draft.invoiceIds.length)" @click="save">{{removing?'确认删除':'保存报销单'}}</button>
    </template>
  </Sheet>
  <InvoicePreview v-if="preview" :file="preview" @close="preview=undefined"/>
</template>
