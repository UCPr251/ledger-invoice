<script setup lang="ts">
import {computed,ref,shallowRef,watch} from "vue"
import {useClaimDraft,type ClaimEditorOptions} from "@/app/claim-draft.ts"
import {message,money,useLedger} from "@/app/ledger.ts"
import {allocate,expenseTotal} from "@/domain/bills/accounting.ts"
import type {Bill,Claim,ClaimTrip} from "@/domain/model.ts"
import {localToday} from "@/domain/bills/dates.ts"
import {applyCalendar,calendarPlan,type CalendarPlan,type CalendarExtension} from "@/domain/bills/allowance-calendar.ts"
import {inScope,periodTrip,withPeriod} from "@/domain/bills/claim-period.ts"
import {tripSpan} from "@/domain/bills/trip-days.ts"
import {describeCosts,invoiceTrips,type ClaimSelection} from "@/domain/bills/claim-costs.ts"
import {paidAllowance,parseLine,sumLines,type LineInput} from "@/domain/bills/allowance.ts"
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
import AllowanceCalendar from "./AllowanceCalendar.vue"
import ClaimRoutes from "./ClaimRoutes.vue"
import ClaimTripPicker from "./ClaimTripPicker.vue"
import ClaimAdditions from "./ClaimAdditions.vue"

const {options:props}=defineProps<{options:ClaimEditorOptions}>()
const emit=defineEmits<{close:[]}>()
const l=useLedger(), original=props.original
const {draft,lines,selected,selectedIds,selectedTrips,selectedBare,bills,additions,parents,usage,locked,
  invoice,bare,append,changeTrips,changePeriod,extendForAllowance,scope,until,metadata}=useClaimDraft(props)
const routesKey=ref(0)
const errors=ref(new Map<string,string>())
const periodIssue=computed(()=>draft.value.trips.find(t=>errors.value.get(t.id)))
function checkPeriod(id:string,error:string) {
  if (error) errors.value.set(id,error)
  else errors.value.delete(id)
}
const creating=ref(false), picking=ref(false), reviewing=ref(!!props.review)
const calendar=shallowRef<{row:LineInput,plan:CalendarPlan,adding:boolean,extension?:CalendarExtension}>()
const preview=ref<InvoiceIndexRow>(), error=ref(""), busy=ref(false), removing=ref(false)
const query=ref(""), allTrips=ref(false), expanded=ref(!draft.value.invoiceIds.length && !draft.value.trips.length)
const originalIds=new Set(original?.invoiceIds)
const options=computed(()=>l.groups.filter(g=>{
  const id=g.invoice.id
  return originalIds.has(id) || (g.invoice.progress && ["draft","returned"].includes(g.invoice.progress.state) &&
    !l.claimMap.has(id) && g.bills.every(b=>b.type==="expense"))
}))
// 原单上暂时移出的整票仍归原单占用，不能只按待申请池计算跨期提醒。
const mixedCount=computed(()=>scope.value.size ? options.value.filter(g=>
  !selectedIds.value.has(g.invoice.id) && g.bills.some(b=>inScope(scope.value,b)) && g.bills.some(b=>!inScope(scope.value,b))
).length : 0)
const span=computed(()=>tripSpan(draft.value.trips))
const invoiceAmount=computed(()=>sumGroups(selected.value))
const shown=computed(()=>{
  const groups=new Map<string,typeof options.value>()
  for (const g of options.value) {
    if (selectedTrips.value.size && !allTrips.value && !selectedIds.value.has(g.invoice.id) && !g.bills.some(b=>inScope(scope.value,b))) continue
    const ids=invoiceTrips(g)
    const route=ids.map(id=>l.tripOptions[id] || "无行程").join("、")
    const text=[g.invoice.fileName,g.invoice.invoiceNumber,route,...g.bills.flatMap(b=>[b.date,b.remark])].join(" ").toLowerCase()
    if (!text.includes(query.value.trim().toLowerCase())) continue
    const key=!l.features.trips ? "" : ids.length>1?"跨行程整票":route
    const list=groups.get(key) ?? []
    list.push(g)
    groups.set(key,list)
  }
  return groups
})
function chooseTrips(routes:ClaimTrip[]) {
  errors.value.clear()
  routesKey.value++
  changeTrips(routes)
  picking.value=false
  allTrips.value=false
  query.value=""
  expanded.value=!draft.value.trips.length && !draft.value.invoiceIds.length
}
function created(b:Bill) {
  creating.value=false
  if (b.tripId && scope.value.has(b.tripId) && !inScope(scope.value,b)) {
    l.notify("账单已保存，日期在本期之外，未自动选中")
    return
  }
  bare(b,true)
}
function adjust(row:LineInput) {
  if (!row.name.trim()) {error.value="请先填写差补名称";return}
  try {
    const trips=draft.value.trips
    const adding=!lines.value.some(r=>r.key===row.key)
    const plan=calendarPlan(trips,lines.value,row,usage.value)
    const open=trips.filter(t=>!t.to && !l.tripMap.get(t.id)?.to)
    const last=open[0]
    let extension:CalendarExtension|undefined
    if (adding && !parents.value.length && !periodIssue.value && open.length===1 && last.period &&
        trips.every(t=>periodTrip(t).to<=last.period!.to)) {
      const {from,to}=last.period
      extension={id:last.id,name:last.name,to,until:end=>calendarPlan(
        trips.map(t=>t.id===last.id?withPeriod(t,{from,to:end}):t),lines.value,row,usage.value,
      )}
    }
    calendar.value={row,plan,adding,extension}
    error.value=""
  } catch(e) {error.value=message(e)}
}
function confirmCalendar(plan:CalendarPlan,amount:string,end?:string) {
  const {row,extension}=calendar.value!
  try {
    const next=applyCalendar(lines.value,{...row,amount},plan.chosen)
    if (extension && end) extendForAllowance(extension.id,end)
    lines.value=next
  } catch(e) {error.value=message(e)}
  calendar.value=undefined
}
function addSelected(selection?:ClaimSelection) {
  append(selection)
  reviewing.value=false
}
const totals=computed(()=>{
  try {
    const sums=sumLines(lines.value.map(parseLine))
    return {...sums,requested:addFen(invoiceAmount.value,sums.total)}
  } catch { return null }
})
const requested=ref(""), received=ref(original?.paidFen ? formatFen(original.paidFen) : "")
const subsidy=ref(original?.state==="paid" && sumLines(original.lines).allowance ? formatFen(original.allowancePaidFen) : "")
if (original && original.requestedFen!==totals.value?.requested) requested.value=formatFen(original.requestedFen)
const existing=computed(()=>draft.value.trips.flatMap(t=>(l.claimBills.allowances.get(t.id) ?? []).filter(b=>!b.claimId)))
const record=ref(original?.state==="paid" && original.allowancePaidFen ? original.recordIncome : l.allowance.autoIncome && !existing.value.length)
watch(()=>existing.value.map(b=>b.id).join(","),()=>{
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
  const ids=new Set(lines.value.filter(r=>r.kind==="expense").map(r=>r.billId))
  return l.bills.filter(b=>ids.has(b.id) || selectedIds.value.has(b.invoiceId))
})
const outsideCount=computed(()=>expenseRows.value.filter(b=>b.tripId && !inScope(scope.value,b)).length)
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
  const rows=locked ? original!.lines : lines.value.map(parseLine)
  if (c.trips.length && rows.some(r=>r.kind==="allowance" && !r.dates)) throw new Error("请为手填差补选择日期")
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
  return metadata(result)
}
async function save() {
  if (busy.value || !removing.value && periodIssue.value) return
  busy.value=true
  try {
    const next=removing.value ? null : buildClaim()
    await l.repo.changeClaim(next,original)
    await l.refreshLocal()
    emit("close")
    if (next && (!original || props.review)) l.showClaim(next.id)
    l.notify(next?.recordIncome ? "已记差补收入 "+money(next.allowancePaidFen) : next?"报销单已保存":"已删除报销单")
  } catch(e) {error.value=message(e)}
  finally {busy.value=false}
}
</script>
<template>
  <BillSheet v-if="creating" :claim-trip="draft.trips.length===1?draft.trips[0].id:''" :claim-date="draft.trips.length===1?periodTrip(draft.trips[0]).from:undefined" @cancel="creating=false" @created="created"/>
  <ClaimTripPicker v-if="picking" :trips="draft.trips" :until="until" @close="picking=false" @apply="chooseTrips"/>
  <ClaimAdditions v-if="reviewing" :costs="additions" @close="reviewing=false" @apply="addSelected"/>
  <AllowanceCalendar v-if="calendar" v-bind="calendar" @apply="confirmCalendar" @close="calendar=undefined"/>
  <Sheet v-show="!preview && !creating && !picking && !reviewing && !calendar" class="claim-editor" :title="removing?'删除报销单':original?'更新报销单':parents.length?'新建补报单':'新建报销单'" :busy="busy" @close="emit('close')">
    <p v-if="removing">确认删除「{{draft.name}}」？{{ original?.recordIncome?'对应的差补收入将一并撤销。':'' }}保留账单与发票，恢复各笔独立进度。</p>
    <template v-else>
      <div v-if="l.features.trips" class="claim-scope stack">
        <div class="line">
          <b>关联行程{{draft.trips.length?' · '+draft.trips.length+' 个':''}}</b>
          <button v-if="!locked" class="link" @click="picking=true"><Glyph :name="draft.trips.length?'edit':'plus'"/>{{draft.trips.length?'调整行程':'选择行程'}}</button>
        </div>
        <ClaimRoutes :key="routesKey" :trips="draft.trips" :lines="lines" :options="options" :selected-ids="selectedIds" :selected-bare="selectedBare"
          :locked="locked" :claim-id="draft.id" :scope="scope" :until="until" :supplement="!!parents.length"
          @period="changePeriod" @error="checkPeriod" @invoice="invoice" @bare="bare" @preview="preview=$event"/>
        <small v-if="draft.trips.length">覆盖 {{span.days}} 天<span v-if="span.overlap"> · 重叠 {{span.overlap}} 天</span><span v-if="span.gaps"> · 间隔 {{span.gaps}} 天</span><span v-if="draft.trips.some(t=>t.period) && !locked && !parents.length"> · {{draft.trips.length>1?'展开行程可分别调整报销区间':'按账单日带入费用，差补含首尾两日'}}</span></small>
        <small v-if="outsideCount" class="warn">包含 {{outsideCount}} 笔区间外支出，请确认已手动选入整票或费用。</small>
        <small v-if="parents.length">原单 · {{parents.map(c=>c.name).join('、')}}。补报仅预选未申请的支出，可手动添加剩余差补。</small>
      </div>
      <div v-if="!locked && original?.state==='draft' && additions.count" class="claim-topup">
        <span class="grow">新增 {{describeCosts(additions)}}<b> · {{money(additions.amountFen)}}</b></span>
        <button class="link" @click="reviewing=true">逐项核对</button>
        <button @click="addSelected()">全部补入</button>
      </div>
      <label class="field">报销单名称<input v-model="draft.name" maxlength="96" placeholder="例如，12 月重庆差旅费"></label>
      <div class="work-figures">
        <div>发票费用<b>{{money(invoiceAmount)}}</b></div>
        <div>无票支出<b>{{totals?money(totals.expense):'待填写'}}</b></div>
        <div>补贴<b>{{totals?money(totals.allowance):'待填写'}}</b></div>
      </div>
      <div class="pair">
        <div class="field">报销进度<LedgerSelect :model-value="draft.state==='draft'?'':draft.state" label="报销进度" placeholder="待提交"
          :options="{submitted:'已提交',returned:'已退回',paid:'已到账'}" @update:model-value="progress"/></div>
        <label class="field">申请金额（元）<input v-model="requested" :disabled="locked" inputmode="decimal" :placeholder="totals?formatFen(totals.requested):'费用合计'"></label>
        <label v-if="draft.state!=='draft'" class="field">提交日期<DateField v-model="draft.submittedOn" label="提交日期"/></label>
        <template v-if="draft.state==='paid'">
          <label class="field">到账日期<DateField v-model="draft.paidOn" label="到账日期"/></label>
          <label class="field">实际到账（元）<input v-model="received" inputmode="decimal" :placeholder="payable?formatFen(payable):'申请金额'"></label>
          <label v-if="totals?.allowance" class="field">实收补贴（元）<input v-model="subsidy" inputmode="decimal" :placeholder="needSplit?'请核对填写':formatFen(totals.allowance)"></label>
        </template>
      </div>
      <small v-if="locked" class="hint">已固定行程和费用。调整前请先改回待提交或已退回并保存。{{original?.state==='paid'?'撤销到账会同步撤销本单回款。':''}}</small>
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
      <div v-if="!locked && requested && totals && payable!==totals.requested" class="line">
        <small>费用合计 {{money(totals.requested)}}</small><button class="link" @click="requested=''">用费用合计</button>
      </div>
      <template v-if="!locked">
        <div class="line claim-heading">
          <b>发票 · 已选 {{draft.invoiceIds.length}} 张</b>
          <button class="link" :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起':'选择与核对'}}<Glyph name="down"/></button>
        </div>
        <small v-if="mixedCount" class="warn">另有 {{mixedCount}} 张发票跨报销区间或行程，未自动带入。请展开核对，手选后会计入整张票。</small>
        <template v-if="expanded">
          <label v-if="draft.trips.length && l.features.trips" class="check-line"><input type="checkbox" v-model="allTrips">也显示报销区间或行程外的发票</label>
          <input v-if="options.length>4" v-model="query" type="search" placeholder="搜索发票、行程或账单备注">
          <div class="claim-picker">
            <template v-for="[label,groups] in shown" :key="label">
              <b v-if="label" class="receipt-route">{{label}}</b>
              <div v-for="g in groups" :key="g.invoice.id" class="line">
                <label class="grow"><input type="checkbox" :checked="selectedIds.has(g.invoice.id)" @change="invoice(g,!selectedIds.has(g.invoice.id))">
                  <span>{{g.invoice.fileName}}<small>{{g.bills[0].date}} · 整张票 {{money(g.amountFen)}}</small>
                    <small v-if="selectedTrips.size && g.bills.some(b=>!inScope(scope,b))" class="shared-note">含区间或行程外支出，勾选将带入整张票</small>
                    <small v-if="l.features.trips && invoiceTrips(g).length>1" class="shared-note">含 {{invoiceTrips(g).map(id=>l.tripMap.get(id)?.name || '无行程').join('、')}}，按整张票报销</small>
                  </span>
                </label>
                <button class="link" @click="preview=g.invoice">预览</button>
              </div>
            </template>
            <small v-if="!shown.size">暂无可选的支出发票。可以单独申请无票费用。</small>
          </div>
        </template>
        <ClaimLines @create="creating=true" @toggle="bare" @adjust="adjust" v-model="lines" :trips="draft.trips" :bill-map="bills" :claim-id="draft.id" :scope="scope"/>
      </template>
      <label class="field">报销单备注<input v-model="draft.note" placeholder="例如，差额或退回原因"></label>
    </template>
    <template #footer>
      <p v-if="periodIssue && !removing" class="error">{{periodIssue.name}} · 请核对报销区间</p>
      <p v-else-if="error" class="error" role="alert">{{error}}</p>
      <div v-if="!removing" class="claim-total">
        <span>申请金额</span><b>{{payable===null?'待核对':money(payable)}}</b>
      </div>
      <button v-if="original && original.state!=='paid' && !removing" class="danger bare" :disabled="busy" @click="removing=true;error='';errors.clear()">删除</button>
      <button :disabled="busy" @click="removing?removing=false:emit('close')">取消</button>
      <button class="primary" :disabled="busy || !removing && (!!periodIssue || !draft.name.trim() || !draft.invoiceIds.length && !lines.length)" @click="save">{{removing?'确认删除':'保存报销单'}}</button>
    </template>
  </Sheet>
  <InvoicePreview v-if="preview" :file="preview" @close="preview=undefined"/>
</template>
