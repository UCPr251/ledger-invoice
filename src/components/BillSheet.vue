<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from "vue"
import { expenseTotal } from "@/domain/bills/accounting.ts"
import { addFen, formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import ProgressFields from "./ProgressFields.vue"
import {draftProgress,checkProgress,stages,describeFile} from "@/domain/bills/workflow.ts"
import type { Attachment, Bill, BillType, Progress } from "@/domain/model.ts"
import { sameBill } from "@/storage/repository.ts"
import { localToday } from "@/domain/bills/dates.ts"
import LedgerSelect from "./LedgerSelect.vue"
import DateField from "./DateField.vue"
import TripField from "./TripField.vue"
import { dropPendingInvoice, importInvoiceFile, storePendingInvoice, type ImportInvoiceResult } from "@/services/invoice-flow.ts"
import { message, money, useLedger } from "@/app/ledger.ts"
import Sheet from "./Sheet.vue"
import Glyph from "./Glyph.vue"
import IconMark from "./IconMark.vue"
import BillSplitSheet from "./BillSplitSheet.vue"
import { billCandidate, reviewBill } from "@/app/invoice-review.ts"
import DuplicateConfirm from "./DuplicateConfirm.vue"
import InvoiceWarning from "./InvoiceWarning.vue"
import InvoiceClaimLink from "./InvoiceClaimLink.vue"
import InvoicePreview from "./InvoicePreview.vue"

const props = defineProps<{ bill?: Bill, seed?: ImportInvoiceResult, claimTrip?:string, claimDate?:string }>()
const emit=defineEmits<{created:[Bill],cancel:[]}>()
const nested=props.claimTrip!==undefined
function cancel() { if (nested) emit("cancel"); else l.close() }
const l = useLedger()
const { bill, seed } = props
const touched = new Set<"amount" | "date" | "category" | "remark">()
const attached = shallowRef(seed)
const initial = computed(() => bill ? undefined : attached.value?.prefill)
const id = bill?.id || crypto.randomUUID()
const linked=computed(()=>l.expenseClaims.get(id))
const type = ref<BillType>(bill?.type || "expense")
const amount = ref(bill ? formatFen(bill.amountFen) : seed?.prefill.amountYuan || "")
const date = ref(bill?.date || seed?.prefill.date || props.claimDate || l.tripMap.get(props.claimTrip || "")?.from || localToday())
const issueSelected = ref(!!seed?.prefill.issueDate && l.invoiceDate === "issue")
const dateOptions = computed(() => {
  const info = initial.value
  return info?.activity && info.issueDate && (info.activity.date !== info.issueDate || !!info.activity.lastDate)
})
function pickDate(issue: boolean) {
  const info = initial.value
  if (!info?.activity) return
  touched.add("date")
  issueSelected.value = issue
  date.value = issue ? info.issueDate : info.activity.date
}
const category = ref(bill?.categoryId || seed?.prefill.categoryId || "")
const remark = ref(bill?.remark || seed?.prefill.remark || "")
const invoiceId = ref(bill?.invoiceId || seed?.invoice.id || "")
const tripId = ref(bill?.tripId || props.claimTrip || "")
const missing = ref(!!bill?.needsInvoice)
const attachments = ref<Attachment[]>([...(bill?.attachments ?? [])])
const sources = new Map<string,File>()
const otherInput = ref<HTMLInputElement>()
const otherPreview = ref<Attachment>()
const target = shallowRef<Bill>()
const claim = computed(()=>l.claimMap.get(invoiceId.value))
const matchedBy = computed(() => bill?.invoiceId === invoiceId.value ? undefined : attached.value?.matchedBy)
const review = computed(() => {
  const input = target.value ?? billCandidate(amount.value, date.value, category.value, type.value, id)
  const linkedBills = matchedBy.value ? attached.value!.duplicateBills.filter(b => b.id !== id) : []
  return reviewBill(input, bill || target.value ? undefined : l.reviewIndex, linkedBills, {
    matching: l.matching && !!invoiceId.value && !blocked.value, similar: l.features.similar,
  })
})
const options = computed(() => review.value.targets)
const confirming = shallowRef<{rows?: Bill[], total: number}>()
function confirmSave() {
  const pending = confirming.value
  if (!pending) return
  confirming.value = undefined
  return save(pending.rows, true)
}
function addFiles(event:Event) {
  const input=event.target as HTMLInputElement
  error.value=""
  for (const file of Array.from(input.files ?? [])) {
    if (!file.size) {error.value="已跳过空文件 "+file.name; continue}
    const meta=describeFile(file)
    attachments.value.push(meta)
    sources.set(meta.id,file)
  }
  input.value=""
}
const fileInput = ref<HTMLInputElement>()
const error = ref(""), busy = ref(false), deleting = ref(false), splitting = ref(false)
const preview = ref(false)
const file = computed(() => l.invoiceMap.get(invoiceId.value) || attached.value?.invoice)
const bare=ref<Progress|null>(bill?.progress ?? (nested ? draftProgress() : null))
const snapshot=shallowRef(l.invoiceMap.get(invoiceId.value))
const draftStatus=ref<Progress|null>(snapshot.value ? snapshot.value.progress : draftProgress())
const locked = computed(() => !!linked.value || !!bill && (l.claimMap.has(bill.invoiceId) ||
  l.invoiceMap.get(bill.invoiceId)?.progress?.state === "paid" || bill.progress?.state === "paid"))
function markMissing() {
  if (missing.value) bare.value=draftProgress()
}
const blocked = computed(() => !!matchedBy.value && (!!claim.value || snapshot.value?.progress?.state === "paid"))
const conflict = computed(() => !!bill && !sameBill(bill,l.bills.find(item => item.id === id)))
const quick = computed(() => {
  const ids = new Set([...l.bills.filter(b => b.type === type.value).map(b => b.categoryId),
    ...(type.value === "expense" ? ["travel","meal","hotel","phone","post"] : ["allowance","wage"])])
  return [...ids].map(key => l.categoryMap.get(key)).filter(c => !!c).slice(0,5)
})
function detach() {
  target.value = undefined
  if (attached.value) dropPendingInvoice(l.repo, attached.value.invoice.id)
  attached.value = undefined
  snapshot.value=undefined
  draftStatus.value=draftProgress()
  invoiceId.value = ""
}
let disposed = false
onBeforeUnmount(() => { disposed = true; detach() })
async function attach(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = input.files?.[0]
  input.value = ""
  if (!picked) return
  busy.value = true
  error.value = ""
  try {
    const result = await importInvoiceFile(l.repo, picked, l.categories, l.rules, !bill, l.invoiceDate)
    if (disposed) return dropPendingInvoice(l.repo, result.invoice.id)
    detach()
    attached.value = result
    snapshot.value=l.invoiceMap.get(result.invoice.id)
    draftStatus.value=snapshot.value ? snapshot.value.progress : bare.value ?? draftProgress()
    invoiceId.value = result.invoice.id
    if (matchedBy.value) input.closest(".sheet-content")?.scrollTo(0, 0)
    if (!bill && result.invoice.mime === "application/pdf") {
      const info = result.prefill
      if (!touched.has("amount")) amount.value = info.amountYuan
      if (!touched.has("category")) category.value = info.categoryId
      if (!touched.has("remark")) remark.value = info.remark
      if (!touched.has("date")) {
        date.value = info.date || localToday()
        issueSelected.value = !!info.issueDate && l.invoiceDate === "issue"
      }
    }
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
async function save(rows?: Bill[], confirmed = false) {
  if (busy.value || blocked.value) return
  busy.value = true
  error.value = ""
  try {
    if (l.error) throw new Error("账本读取未完成，请稍后重试")
    if (!date.value) throw new Error("请选择日期")
    const source = bill || initial.value
    const original = target.value ?? bill
    const allFiles = [...(target.value?.attachments ?? []),...attachments.value]
    const next: Bill = target.value ? {...target.value,invoiceId:invoiceId.value} : {
      id, type: type.value, amountFen: parseYuanToFen(amount.value), date: date.value,
      categoryId: category.value, invoiceId: invoiceId.value,
      categorySource: !touched.has("category") && category.value && category.value === source?.categoryId ? source.categorySource : "manual",
      remark: remark.value.trim(),
      ...(tripId.value ? {tripId:tripId.value} : {}),
      ...(missing.value && !invoiceId.value && type.value==="expense" ? {needsInvoice:true} : {}),
    }
    if ((rows ?? [next]).some(row => row.tripId && !l.tripMap.has(row.tripId))) throw new Error("行程已移除，请重新选择")
    if (target.value) {
      delete next.needsInvoice
      delete next.progress
    }
    if (!next.amountFen && !rows) throw new Error("金额须大于零")
    if (type.value==="expense" && !invoiceId.value && bare.value) next.progress=bare.value
    if (next.invoiceId && !claim.value && draftStatus.value && type.value==="expense") {
      checkProgress(draftStatus.value)
      const total=rows ? expenseTotal(rows) : next.amountFen
      const shared=l.bills.filter(b=>b.invoiceId===next.invoiceId && b.id!==next.id && b.type==="expense")
      if ((draftStatus.value.paidFen ?? 0)>addFen(expenseTotal(shared),total)) throw new Error("回款不能超过发票对应的支出")
    }
    if (allFiles.length) next.attachments=allFiles
    if (next.categoryId && !l.categoryMap.has(next.categoryId)) throw new Error("类别已被移除，请重新选择")
    if (matchedBy.value && !confirmed) {
      confirming.value = {rows, total:rows ? expenseTotal(rows) : next.amountFen}
      return
    }
    const unchanged = original && sameBill(original, next)
    if (original) await l.repo.assertBillCurrent(original)
    await l.repo.withAttachments(allFiles,sources,async ()=>{
      if (attached.value) await storePendingInvoice(l.repo, attached.value.invoice)
      if (rows) await l.repo.saveSplit(rows.map((row,i)=>({...row,
        ...(i===0 && allFiles.length ? {attachments:allFiles} : {}),
      })))
      else if (!unchanged) await l.repo.saveBill(next, original ?? null)
    })
    const dates = rows ? rows.map(row => row.date) : [next.date, ...(bill ? [bill.date] : [])]
    let feedback = rows ? "已保存 " + rows.length + " 笔账单" : target.value ? "已补票，未新增账单" : "账单已保存"
    try {
      const progress=type.value==="expense" ? draftStatus.value : null
      if (!claim.value && invoiceId.value && JSON.stringify(progress)!==JSON.stringify(snapshot.value ? snapshot.value.progress : draftProgress())) {
        await l.repo.setProgress([invoiceId.value],progress,snapshot.value ? [snapshot.value] : undefined)
      }
    } catch (e) {
      if (unchanged) throw e
      feedback += "，报销状态未更新，请在发票页重试"
    }
    if (bill?.invoiceId && bill.invoiceId !== next.invoiceId) {
      try { await l.repo.releaseInvoice(bill.invoiceId) }
      catch { feedback += "，旧发票未清理" }
    }
    for (const a of bill?.attachments ?? []) {
      if (!allFiles.some(item=>item.id===a.id)) {
        try { await l.repo.removeAttachment(a.id) }
        catch { feedback += "，旧附件未清理" }
      }
    }
    if (nested) { await l.refreshLocal(dates); emit("created",next) }
    else await l.saved(feedback, dates)
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
async function remove() {
  if (!bill || busy.value) return
  busy.value = true
  try {
    if (l.error) throw new Error("账本读取未完成，请稍后重试")
    await l.repo.deleteBill(id, bill.date, bill)
    await l.saved("账单已删除", [bill.date])
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <InvoicePreview v-if="otherPreview" attachment :file="otherPreview" :source="sources.get(otherPreview.id)" @close="otherPreview=undefined"/>
  <InvoicePreview v-else-if="preview && file" :file="file" @close="preview = false"/>
  <BillSplitSheet v-else-if="splitting && invoiceId" v-show="!confirming" :trip-id="tripId" :type="type" :amount="amount" :date="date" :category="category"
    :invoice-id="invoiceId" :lines="attached?.splitLines || []" :use-issue="issueSelected && date === initial?.issueDate" :busy="busy" :error="error"
    @back="splitting = false; error = ''" @save="save"/>
  <Sheet v-else v-show="!confirming" :title="nested ? '新增无票支出' : deleting ? '删除账单' : bill ? '编辑账单' : seed ? '挂票记账' : '记一笔'" prevent-escape :busy="busy" @close="cancel">
    <template v-if="deleting">
      <p>确定删除 {{ date }} 的 {{ money(bill!.amountFen) }} 账单及其附件？{{ l.features.invoices && invoiceId ? "若没有其他账单引用，发票原件也会删除。" : "" }}</p>
    </template>
    <template v-else>
      <InvoiceWarning v-if="matchedBy" :review="review" :date="target?.date ?? date" :matched-by="matchedBy" :locked="blocked" open-bill/>
      <div v-if="target" class="hint">
        <b>补到已有账单 · {{ money(target.amountFen) }}</b>
        <p>{{ target.date }} · {{l.categoryMap.get(target.categoryId)?.name || '未分类'}} {{target.remark}}</p>
        <small>保留原账单、所属行程和 {{target.attachments?.length || 0}} 个附件。</small>
        <button class="link" @click="target=undefined">改为新增</button>
      </div>
      <template v-else>
      <small v-if="nested" class="hint">保存后记入账本并选入本单。取消报销单仍保留这笔支出。</small>
      <div v-else class="switches full">
        <button :aria-pressed="type==='expense'" @click="type='expense'">支出</button>
        <button :disabled="locked" :aria-pressed="type==='income'" @click="type='income'">收入</button>
      </div>
      <label class="money-input">¥<input :readonly="locked" v-model="amount" @input="touched.add('amount')" inputmode="decimal" aria-label="金额（元）" placeholder="0.00" autocomplete="off" autofocus></label>
      <p v-if="initial && file?.mime === 'application/pdf'" :class="initial.amountYuan ? 'hint' : 'warn'">
        <template v-if="initial.multiple">这份 PDF 含多张发票。请分别导入单张原件，或核对后手动填写整笔金额。</template>
        <template v-else>
          {{ initial.amountYuan ? (initial.railFare ? '票价' : '价税合计')+' ¥'+initial.amountYuan : '请核对票面并填写含税金额' }}
          <template v-if="dateOptions"> · {{ initial.activity?.lastDate ? '含多日行程，可按明细拆开' : '可为本笔切换日期' }}</template>
          <template v-else-if="initial.activity"> · {{ initial.activity.label }} {{ initial.activity.date }}</template>
          <template v-else-if="initial.issueDate"> · 仅识别到开票日 {{ initial.issueDate }}，请核对</template>
          <template v-else> · 未识别到日期，请核对账单日</template>
        </template>
      </p>
      <div v-if="dateOptions && initial?.activity" class="switches full date-options" role="group" aria-label="本笔日期来源">
        <button :aria-pressed="!issueSelected && date === initial.activity.date" @click="pickDate(false)">
          {{ initial.activity.label }} {{ initial.activity.date }}
        </button>
        <button :aria-pressed="issueSelected && date === initial.issueDate" @click="pickDate(true)">开票日 {{ initial.issueDate }}</button>
      </div>
      <div class="pair">
        <label class="field">日期<DateField v-model="date" @update:model-value="touched.add('date')" label="日期"/></label>
        <div class="field">类别<LedgerSelect v-model="category" @update:model-value="touched.add('category')" label="类别" placeholder="未分类"/></div>
      </div>
      <div class="quick">
        <button v-for="item in quick" :key="item.id" :aria-pressed="category === item.id" @click="category = item.id; touched.add('category')">
          <IconMark :icon="item.icon" :custom-icons="l.icons"/><span>{{ item.name }}</span>
        </button>
      </div>
      <label class="field">备注<input v-model="remark" @input="touched.add('remark')" placeholder="例如，车站 → 酒店" autocomplete="off"></label>
      <TripField v-model="tripId" :date="date"/>
      <div v-if="options.length" class="hint match-list">
        <b>可能是以下待补票账单</b>
        <button v-for="b in options" :key="b.id" class="link" @click="target=b">
          <span>{{ b.date }} · {{ money(b.amountFen) }} · {{ b.remark || l.categoryMap.get(b.categoryId)?.name || '未分类' }}</span>补到此笔
        </button>
      </div>
      <InvoiceWarning v-if="!matchedBy" :review="review" :date="date"/>
      </template>
      <template v-if="linked && l.features.invoices">
        <InvoiceClaimLink :id="id" bare/>
        <small>已关联报销单，更改金额、补票或删除前请先解除关联。</small>
      </template>
      <template v-else-if="l.features.invoices && !nested">
      <input ref="fileInput" type="file" hidden accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" @change="attach">
      <div v-if="invoiceId" class="attachment">
        <div class="line"><button class="file-link grow" :disabled="busy || !file" @click="preview = true"><Glyph name="file"/><span>{{ file?.fileName || '发票文件缺失' }}</span></button>
        </div>
        <div class="line claim-state">
          <button v-if="file" class="link" :disabled="busy" @click="preview = true">预览</button>
          <button class="link" aria-label="更换发票" :disabled="busy || locked" @click="fileInput?.click()">更换<span>发票</span></button>
          <button class="link danger" aria-label="移除发票" :disabled="busy || locked" @click="detach">移除<span>发票</span></button>
          <span v-if="claim" class="tag" :data-stage="claim.state">{{stages[claim.state]}}</span>
          <ProgressFields v-else-if="type==='expense' && !blocked" v-model="draftStatus" :key="invoiceId" inline/>
        </div>
        <small v-if="!blocked && snapshot?.progress?.state==='paid'">要修改金额或更换发票，请先撤销到账并保存。</small>
        <InvoiceClaimLink v-if="claim" :id="invoiceId" hide-stage/>
        <button v-if="!bill && !target && !blocked" class="link" :disabled="busy" @click="splitting = true; error = ''">按明细拆开</button><small v-if="!bill && !target && !blocked && attachments.length">普通附件将保存在首笔明细。</small>
      </div>
      <button v-else class="drop" :disabled="busy || locked" @click="fileInput?.click()"><Glyph name="link"/>添加发票 <small>PDF、PNG、JPG</small></button>
      <label v-if="l.matching && !invoiceId && type==='expense'" class="check-line"><input type="checkbox" v-model="missing" :disabled="locked" @change="markMissing">标记为待补票</label>
      <ProgressFields v-if="l.claiming && !invoiceId && type==='expense' && !missing" v-model="bare" bare/>
      <small v-if="bill?.progress?.state==='paid'">要修改支出金额、补票或删除，请先撤销到账并保存。</small>
      <small v-if="missing && !invoiceId && type==='expense'">待补票支出暂不能选入报销单，补票后可按发票报销。</small>
      <small v-if="!bill && !invoiceId">添加 PDF 可自动补全信息，保留手动填写的内容。</small>
      </template>
      <div class="bill-files">
        <input ref="otherInput" type="file" hidden multiple @change="addFiles">
        <button class="link" :disabled="busy" @click="otherInput?.click()"><Glyph name="link"/>添加附件 <small>可多选</small></button>
        <div v-for="(a,i) in attachments" :key="a.id" class="line">
          <button class="file-link grow" @click="otherPreview=a"><Glyph name="file"/><span>{{a.fileName}}</span></button>
          <small>{{Math.ceil(a.size/1024)}} KB</small>
          <button class="bare danger square" :aria-label="'移除附件 '+a.fileName" :disabled="busy" @click="attachments.splice(i,1); sources.delete(a.id)"><Glyph name="close"/></button>
        </div>
      </div>
    </template>
    <template #footer>
      <p v-if="conflict" class="warn" role="alert">这笔账单已在其他窗口或设备修改或删除。当前草稿已保留，请核对后重新打开账单。</p>
      <p v-else-if="error" class="error" role="alert">{{ error }}</p>
      <button v-if="conflict" @click="cancel">关闭草稿</button>
      <template v-else-if="deleting">
        <button :disabled="busy" @click="deleting = false">取消</button><button class="danger" :disabled="busy" @click="remove">确认删除</button>
      </template>
      <template v-else>
        <button v-if="bill && !locked" class="danger bare" :disabled="busy" @click="deleting = true"><Glyph name="trash"/>删除</button>
        <button :disabled="busy" @click="cancel">取消</button>
        <button class="primary" :disabled="busy || blocked" @click="save()">{{ busy ? '处理中…' : blocked ? '不能追加' : matchedBy ? '核对重复票' : target ? '确认补票' : '保存' }}</button>
      </template>
    </template>
  </Sheet>
  <DuplicateConfirm v-if="confirming" @back="confirming=undefined" @confirm="confirmSave">
    <p v-if="bill || target">继续将把这张发票关联到当前账单，不新增账单。</p>
    <p v-else>继续将再记 <b>{{ confirming.rows?.length || 1 }} 笔{{ type === "expense" ? "支出" : "收入" }}，合计 {{ money(confirming.total) }}</b>。请确认没有重复记账。</p>
    <InvoiceWarning :review="review" :date="target?.date ?? date" :matched-by="matchedBy"/>
  </DuplicateConfirm>
</template>
