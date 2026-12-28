<script setup lang="ts">
import {computed,ref,watch} from "vue"
import {message,money,useLedger} from "@/app/ledger.ts"
import {allocate,expenseTotal} from "@/domain/bills/accounting.ts"
import type {Bill,Claim} from "@/domain/model.ts"
import {localToday} from "@/domain/bills/dates.ts"
import {expenseLine,lineInput,paidAllowance,parseLine,sumLines,tripDays,tripDefaults,type LineInput} from "@/domain/bills/allowance.ts"
import {addFen,formatFen,parseYuanToFen} from "@/domain/money/money.ts"
import {sumGroups} from "@/domain/invoices/register.ts"
import type {InvoiceIndexRow} from "@/storage/normalize.ts"
import LedgerSelect from "./LedgerSelect.vue"
import Glyph from "./Glyph.vue"
import BillSheet from "./BillSheet.vue"
import Sheet from "./Sheet.vue"
import DateField from "./DateField.vue"
import InvoicePreview from "./InvoicePreview.vue"
import ClaimLines from "./ClaimLines.vue"

const props=defineProps<{original?:Claim,tripId?:string,invoiceIds?:string[]}>()
const emit=defineEmits<{close:[]}>()
const l=useLedger(), original=props.original
const creating=ref(false)
const preview=ref<InvoiceIndexRow>(), error=ref(""), busy=ref(false), removing=ref(false)
const query=ref(""), allTrips=ref(false), expanded=ref(false)
const originalIds=new Set(original?.invoiceIds)
const options=computed(()=>l.groups.filter(g=>{
  const id=g.invoice.id
  return originalIds.has(id) || (g.invoice.progress && g.invoice.progress.state!=="paid" && !l.claimMap.has(id) && g.bills.every(b=>b.type==="expense"))
}))
const draft=ref<Claim>(original ? {...original,invoiceIds:[...original.invoiceIds]} : {
  id:crypto.randomUUID(),name:"",state:"draft",tripId:"",invoiceIds:[],lines:[],
  requestedFen:0,paidFen:0,allowancePaidFen:0,recordIncome:false,paidOn:"",submittedOn:"",note:"",
})
const trip=computed(()=>l.tripMap.get(draft.value.tripId))
const lines=ref<LineInput[]>(original?.lines.map(lineInput) ?? [])
function bareLine(b:Bill) {
  return lineInput(expenseLine(b,l.categoryMap.get(b.categoryId)?.name || "未分类"))
}
function created(b:Bill) {
  lines.value.push(bareLine(b))
  creating.value=false
}
const selectedIds=computed(()=>new Set(draft.value.invoiceIds))
const selected=computed(()=>options.value.filter(g=>selectedIds.value.has(g.invoice.id)))
const invoiceAmount=computed(()=>sumGroups(selected.value))
const shown=computed(()=>options.value.filter(g=>{
  if (trip.value && !allTrips.value && !selectedIds.value.has(g.invoice.id) && !g.bills.some(b=>b.tripId===draft.value.tripId)) return false
  return [g.invoice.fileName,g.invoice.invoiceNumber,...g.bills.map(b=>b.remark)].join(" ").includes(query.value.trim())
}))
const totals=computed(()=>{
  try {
    const sums=sumLines(lines.value.map(parseLine))
    return {...sums,requested:addFen(invoiceAmount.value,sums.total)}
  } catch { return null }
})
const requested=ref(""), received=ref(original?.paidFen ? formatFen(original.paidFen) : "")
const subsidy=ref(original?.state==="paid" && sumLines(original.lines).allowance ? formatFen(original.allowancePaidFen) : "")
let lastSeed="", lastName=""
function composition() { return JSON.stringify([draft.value.invoiceIds,lines.value]) }
function pickTrip(id:string) {
  const c=draft.value
  const refill=!original && (!lastSeed || lastSeed===composition())
  c.tripId=id
  if (refill) {
    const seed=trip.value ? tripDefaults(trip.value,l.allowance,l.claimIndex.byTrip,l.pendingInvoices) : {invoices:[],lines:[]}
    c.invoiceIds=props.invoiceIds ? [...props.invoiceIds] : seed.invoices.map(g=>g.invoice.id)
    lines.value=props.invoiceIds ? [] : [...seed.lines.map(lineInput),...(l.pendingBare.get(id) ?? []).map(bareLine)]
    lastSeed=composition()
    expanded.value=!c.invoiceIds.length && !trip.value
  } else {
    l.notify("已保留原费用，请核对行程和天数")
  }
  if (!c.name || c.name===lastName) {
    c.name=lastName=trip.value ? trip.value.name+"差旅费" : ""
  }
  allTrips.value=false
  query.value=""
}
if (!original) pickTrip(props.tripId || "")
else if (original.requestedFen!==totals.value?.requested) requested.value=formatFen(original.requestedFen)

const existing=computed(()=>(l.claimBills.allowances.get(draft.value.tripId) ?? []).filter(b=>b.claimId!==draft.value.id))
const repeatedRates=computed(()=>{
  const names=new Set((l.claimIndex.byTrip.get(draft.value.tripId) ?? []).filter(c=>c.id!==draft.value.id)
    .flatMap(c=>c.lines.filter(r=>r.kind==="allowance").map(r=>r.name)))
  return lines.value.some(row=>{
    if (row.kind!=="allowance") return false
    if (names.has(row.name.trim())) return true
    names.add(row.name.trim())
    return false
  })
})
const record=ref(original?.state==="paid" && original.allowancePaidFen ? original.recordIncome : l.allowance.autoIncome && !existing.value.length)
watch(()=>[draft.value.tripId,existing.value.map(b=>b.id).join(",")].join("/"),()=>{
  if (existing.value.length || original?.state!=="paid") record.value=l.allowance.autoIncome && !existing.value.length
})
function progress(value:string) {
  const c=draft.value
  c.state=(value || "draft") as Claim["state"]
  if (c.state!=="draft") c.submittedOn ||= localToday()
  if (c.state==="paid") c.paidOn ||= localToday()
}
function amountOr(text:string,fallback:number) {return text.trim()?parseYuanToFen(text):fallback}
const payable=computed(()=>{
  try {return amountOr(requested.value,totals.value?.requested ?? 0)} catch {return null}
})
const needSplit=computed(()=>{
  if (!totals.value || !totals.value.allowance || !payable.value) return false
  try {
    const paid=amountOr(received.value,payable.value)
    return paid!==payable.value || paid!==totals.value.requested
  } catch {return true}
})
const expenseRows=computed(()=>{
  const ids=new Set(lines.value.map(r=>r.billId))
  return l.bills.filter(b=>ids.has(b.id) || selectedIds.value.has(b.invoiceId))
})
const paidExpenses=computed(()=>{
  if (draft.value.state!=="paid" || !payable.value || !totals.value) return
  try {
    const amount=amountOr(received.value,payable.value)
    return amount-paidAllowance(subsidy.value,amount,payable.value,totals.value.allowance,totals.value.requested)
  } catch { return }
})
const manual=ref(!!original?.allocations)
const shares=ref<Record<string,string>>(Object.fromEntries((original?.allocations ?? []).map(a=>[a.billId,formatFen(a.amountFen)])))
const automatic=computed(()=>{
  if (paidExpenses.value===undefined || paidExpenses.value>expenseTotal(expenseRows.value)) return
  return new Map(allocate(expenseRows.value,paidExpenses.value).map(a=>[a.billId,formatFen(a.amountFen)]))
})
function custom() {
  if (!manual.value) shares.value=Object.fromEntries(automatic.value ?? [])
  manual.value=!manual.value
}
function buildClaim():Claim {
  const c=draft.value
  if (selected.value.length!==c.invoiceIds.length) throw new Error("所选发票已变化，请重新核对")
  const rows=lines.value.map(parseLine)
  const sums=sumLines(rows)
  const total=addFen(invoiceAmount.value,sums.total)
  const requestedFen=amountOr(requested.value,total)
  const paid=c.state==="paid"
  const paidFen=paid ? amountOr(received.value,requestedFen) : 0
  const allowancePaidFen=paid ? paidAllowance(subsidy.value,paidFen,requestedFen,sums.allowance,total) : 0
  const result={...c,name:c.name.trim(),note:c.note.trim(),lines:rows,requestedFen,paidFen,
    paidOn:paid?c.paidOn:"",submittedOn:c.state==="draft"?"":c.submittedOn,
    allowancePaidFen,recordIncome:allowancePaidFen>0 && record.value}
  delete result.allocations
  if (paid && manual.value && paidFen-allowancePaidFen<expenseTotal(expenseRows.value)) {
    result.allocations=expenseRows.value.map(b=>({billId:b.id,amountFen:parseYuanToFen(shares.value[b.id] ?? "")}))
  }
  return result
}
async function save() {
  if (busy.value) return
  busy.value=true
  try {
    const next=removing.value ? null : buildClaim()
    await l.repo.changeClaim(next,original)
    await l.refreshLocal()
    emit("close")
    if (next && !original) l.showClaim(next.id)
    l.notify(next?.recordIncome ? "已记差补收入 "+money(next.allowancePaidFen) : next?"报销单已保存":"已删除报销单")
  } catch(e) {error.value=message(e)}
  finally {busy.value=false}
}
</script>
<template>
  <BillSheet v-if="creating" :claim-trip="draft.tripId" @cancel="creating=false" @created="created"/>
  <Sheet v-show="!preview && !creating" class="claim-editor" :title="removing?'删除报销单':original?'更新报销单':'新建报销单'" :busy="busy" @close="emit('close')">
    <p v-if="removing">确认删除「{{draft.name}}」？{{ original?.recordIncome?'对应的差补收入将一并撤销。':'' }}保留账单与发票，恢复各笔独立进度。</p>
    <template v-else>
      <div v-if="l.features.trips" class="field">关联行程
        <LedgerSelect :model-value="draft.tripId" label="关联行程" placeholder="不关联行程" :options="l.tripOptions" @update:model-value="pickTrip"/>
        <small v-if="trip">{{trip.from}} 至 {{trip.to}} · {{tripDays(trip)}} 天</small>
      </div>
      <label class="field">报销单名称<input v-model="draft.name" maxlength="96" placeholder="例如，12 月重庆差旅费"></label>
      <div class="work-figures">
        <div>发票费用<b>{{money(invoiceAmount)}}</b></div>
        <div>无票费用<b>{{totals?money(totals.total):'待填写'}}</b></div>
      </div>
      <div class="pair">
        <div class="field">报销进度<LedgerSelect :model-value="draft.state==='draft'?'':draft.state" label="报销进度" placeholder="待提交"
          :options="{submitted:'已提交',returned:'已退回',paid:'已到账'}" @update:model-value="progress"/></div>
        <label class="field">申请金额（元）<input v-model="requested" inputmode="decimal" :placeholder="totals?formatFen(totals.requested):'费用合计'"></label>
        <label v-if="draft.state!=='draft'" class="field">提交日期<DateField v-model="draft.submittedOn" label="提交日期"/></label>
        <template v-if="draft.state==='paid'">
          <label class="field">到账日期<DateField v-model="draft.paidOn" label="到账日期"/></label>
          <label class="field">实际到账（元）<input v-model="received" inputmode="decimal" :placeholder="payable?formatFen(payable):'申请金额'"></label>
          <label v-if="totals?.allowance" class="field">实收补贴（元）<input v-model="subsidy" inputmode="decimal" :placeholder="needSplit?'请核对填写':formatFen(totals.allowance)"></label>
        </template>
      </div>
      <small v-if="original?.state==='paid'" class="hint">删除或调整关联费用前，请先将进度改回已提交并保存，原回款会同步撤销。</small>
      <div v-if="draft.state==='paid' && totals?.allowance" class="settlement stack">
        <small v-if="needSplit">实收、申请或费用合计有差额，请确认实收补贴。未收到补贴时填 0。</small>
        <p v-if="existing.length" class="warn">此行程已有 {{existing.length}} 笔差补收入，合计 {{money(existing.reduce((n,b)=>addFen(n,b.amountFen),0))}}。请避免重复入账。</p>
        <label class="check-line"><input v-model="record" type="checkbox">本次将实收补贴记为收入</label>
        <small>本单申请补贴 {{money(totals.allowance)}}，垫付款另计报销回款。</small>
      </div>
      <div v-if="paidExpenses!==undefined && expenseRows.length" class="settlement stack">
        <div class="line"><b>实收垫付款 {{money(paidExpenses)}}</b>
          <button v-if="automatic && expenseRows.length>1 && paidExpenses<expenseTotal(expenseRows)" class="link" @click="custom">{{manual?'恢复按比例':'逐笔调整'}}</button>
        </div>
        <small v-if="!automatic" class="warn">实收垫付款超过支出，请核对实收补贴。</small>
        <template v-else-if="paidExpenses<expenseTotal(expenseRows)">
          <small>自付 {{money(expenseTotal(expenseRows)-paidExpenses)}}，{{manual?'每笔回款请填写实际金额。':'按各笔支出比例分配回款。'}}</small>
          <label v-for="b in expenseRows" :key="b.id" class="line allocation-row">
            <span class="grow">{{b.date}} {{b.remark || l.categoryMap.get(b.categoryId)?.name}} · {{money(b.amountFen)}}</span>
            <input v-if="manual" v-model="shares[b.id]" inputmode="decimal" aria-label="逐笔回款">
            <strong v-else>¥{{automatic.get(b.id)}}</strong>
          </label>
        </template>
      </div>
      <small v-if="original?.recordIncome && (draft.state!=='paid' || !record || !totals?.allowance)" class="warn">保存后将撤销本单生成的差补收入。</small>
      <div v-if="requested && totals && payable!==totals.requested" class="line">
        <small>费用合计 {{money(totals.requested)}}</small><button class="link" @click="requested=''">用费用合计</button>
      </div>
      <div class="line claim-heading">
        <b>发票 · 已选 {{draft.invoiceIds.length}} 张</b>
        <button class="link" :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起':'选择与核对'}}<Glyph name="down"/></button>
      </div>
      <template v-if="expanded">
        <label v-if="trip" class="check-line"><input type="checkbox" v-model="allTrips">也显示行程外的发票</label>
        <input v-if="options.length>4" v-model="query" type="search" placeholder="搜索发票或账单备注">
        <div class="claim-picker">
          <div v-for="g in shown" :key="g.invoice.id" class="line">
            <label class="grow"><input v-model="draft.invoiceIds" type="checkbox" :value="g.invoice.id">
              <span>{{g.invoice.fileName}}<small>{{g.bills[0].date}} · 整张票 {{money(g.amountFen)}}{{g.invoice.progress?.state==='submitted'?' · 已单独提交，注意勿重复申请':''}}</small></span>
            </label>
            <button class="link" @click="preview=g.invoice">预览</button>
          </div>
          <small v-if="!shown.length">暂无可选的支出发票。可以单独申请无票费用。</small>
        </div>
      </template>
      <small v-if="repeatedRates" class="warn">同名补贴已在本单或该行程其他报销单中出现，请确认天数没有重复。</small>
      <ClaimLines @create="creating=true" v-model="lines" :days="trip?tripDays(trip):1" :trip-id="draft.tripId" :claim-id="draft.id"/>
      <label class="field">报销单备注<input v-model="draft.note" placeholder="例如，差额或退回原因"></label>
    </template>
    <template #footer>
      <p v-if="error" class="error" role="alert">{{error}}</p>
      <div v-if="!removing" class="claim-total">
        <span>申请金额</span><b>{{payable===null?'待核对':money(payable)}}</b>
      </div>
      <button v-if="original && original.state!=='paid' && !removing" class="danger bare" :disabled="busy" @click="removing=true;error=''">删除</button>
      <button :disabled="busy" @click="removing?removing=false:emit('close')">取消</button>
      <button class="primary" :disabled="busy || !removing && (!draft.name.trim() || !draft.invoiceIds.length && !lines.length)" @click="save">{{removing?'确认删除':'保存报销单'}}</button>
    </template>
  </Sheet>
  <InvoicePreview v-if="preview" :file="preview" @close="preview=undefined"/>
</template>
