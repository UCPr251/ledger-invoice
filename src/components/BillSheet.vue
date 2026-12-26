<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from "vue"
import { formatFen, parseYuanToFen } from "@/domain/money/money.ts"
import type { Bill, BillType } from "@/domain/model.ts"
import { sameBill } from "@/storage/repository.ts"
import { localToday } from "@/domain/bills/dates.ts"
import LedgerSelect from "./LedgerSelect.vue"
import DateField from "./DateField.vue"
import { dropPendingInvoice, importInvoiceFile, storePendingInvoice, type ImportInvoiceResult } from "@/services/invoice-flow.ts"
import { message, money, useLedger } from "@/app/ledger.ts"
import Sheet from "./Sheet.vue"
import Glyph from "./Glyph.vue"
import IconMark from "./IconMark.vue"
import BillSplitSheet from "./BillSplitSheet.vue"
import InvoicePreview from "./InvoicePreview.vue"

const props = defineProps<{ bill?: Bill, seed?: ImportInvoiceResult }>()
const l = useLedger()
const { bill, seed } = props
const initial = seed?.prefill
const id = bill?.id || crypto.randomUUID()
const type = ref<BillType>(bill?.type || "expense")
const amount = ref(bill ? formatFen(bill.amountFen) : initial?.amountYuan || "")
const date = ref(bill?.date || initial?.date || localToday())
const attached = shallowRef(seed)
const issueSelected = ref(!!initial?.issueDate && l.invoiceDate === "issue")
const dateOptions = computed(() => {
  if (attached.value !== seed || !initial?.activity || !initial.issueDate) return false
  return initial.activity.date !== initial.issueDate || !!initial.activity.lastDate
})
function pickDate(issue: boolean) {
  if (!initial?.activity) return
  issueSelected.value = issue
  date.value = issue ? initial.issueDate : initial.activity.date
}
const category = ref(bill?.categoryId || initial?.categoryId || "")
const remark = ref(bill?.remark || "")
const invoiceId = ref(bill?.invoiceIds[0] || initial?.invoiceId || "")
const fileInput = ref<HTMLInputElement>()
const error = ref(""), busy = ref(false), deleting = ref(false), splitting = ref(false)
const preview = ref(false)
const file = computed(() => l.invoiceMap.get(invoiceId.value) || attached.value?.invoice)
const draftStatus = ref<boolean>()
const reimbursed = computed(() => draftStatus.value ?? l.invoiceMap.get(invoiceId.value)?.reimbursed ?? false)
const shared = computed(() => l.bills.some(b => b.id !== id && b.invoiceIds.includes(invoiceId.value)))
const duplicates = computed(() => attached.value?.duplicateBills.filter(b => b.id !== id) || [])
const conflict = computed(() => !!bill && !sameBill(bill,l.bills.find(item => item.id === id)))
const quick = computed(() => {
  const ids = new Set([...l.bills.filter(b => b.type === type.value).map(b => b.categoryId),
    ...(type.value === "expense" ? ["travel","meal","hotel","phone","post"] : ["allowance","wage"])])
  return [...ids].map(key => l.categoryMap.get(key)).filter(c => !!c).slice(0,5)
})
function detach() {
  if (attached.value) dropPendingInvoice(l.repo, attached.value.invoice.id)
  attached.value = undefined
  draftStatus.value = undefined
  invoiceId.value = ""
}
onBeforeUnmount(detach)
async function attach(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = input.files?.[0]
  input.value = ""
  if (!picked) return
  busy.value = true
  error.value = ""
  try {
    const result = await importInvoiceFile(l.repo, picked, [], [], false)
    detach()
    attached.value = result
    invoiceId.value = result.invoice.id
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
async function save(rows?: Bill[]) {
  if (busy.value) return
  busy.value = true
  error.value = ""
  try {
    if (l.error) throw new Error("账本读取未完成，请稍后重试")
    if (!date.value) throw new Error("请选择日期")
    const next: Bill = {
      id, type: type.value, amountFen: parseYuanToFen(amount.value), date: date.value,
      categoryId: category.value, invoiceIds: invoiceId.value ? [invoiceId.value] : [],
      categorySource: category.value && category.value === (bill || initial)?.categoryId ? (bill || initial)!.categorySource : "manual",
      remark: remark.value.trim(),
    }
    if (category.value && !l.categoryMap.has(category.value)) throw new Error("类别已被移除，请重新选择")
    const unchanged = bill && sameBill(bill, next)
    if (bill && (unchanged || attached.value)) await l.repo.assertBillCurrent(bill)
    if (attached.value) await storePendingInvoice(l.repo, attached.value.invoice)
    if (rows) await l.repo.saveSplit(rows)
    else if (!unchanged) await l.repo.saveBill(next, bill ?? null)
    const dates = rows ? rows.map(row => row.date) : [next.date, ...(bill ? [bill.date] : [])]
    let feedback = rows ? "已保存 " + rows.length + " 笔账单" : "账单已保存"
    try {
      if (invoiceId.value && draftStatus.value !== undefined) {
        await l.repo.setReimbursed([invoiceId.value], draftStatus.value)
      }
    } catch (e) {
      if (unchanged) throw e
      feedback += "，报销状态未更新，请在发票页重试"
    }
    for (const old of bill?.invoiceIds ?? []) {
      if (next.invoiceIds.includes(old)) continue
      try { await l.repo.releaseInvoice(old) }
      catch { feedback += "，旧发票未清理" }
    }
    await l.saved(feedback, dates)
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
  <InvoicePreview v-if="preview && file" :file="file" @close="preview = false"/>
  <BillSplitSheet v-else-if="splitting && invoiceId" :type="type" :amount="amount" :date="date" :category="category"
    :invoice-id="invoiceId" :lines="attached?.splitLines || []" :use-issue="issueSelected && attached === seed && date === initial?.issueDate" :busy="busy" :error="error"
    @back="splitting = false; error = ''" @save="save"/>
  <Sheet v-else :title="deleting ? '删除账单' : bill ? '编辑账单' : seed ? '挂票记账' : '记一笔'" prevent-escape :busy="busy" @close="l.close">
    <template v-if="deleting">
      <p>确定删除 {{ date }} 的 {{ money(bill!.amountFen) }} 账单？若没有其他账单引用，发票原件也会删除。</p>
    </template>
    <template v-else>
      <div class="switches full">
        <button :aria-pressed="type==='expense'" @click="type='expense'">支出</button>
        <button :aria-pressed="type==='income'" @click="type='income'">收入</button>
      </div>
      <label class="money-input">¥<input v-model="amount" inputmode="decimal" aria-label="金额（元）" placeholder="0.00" autocomplete="off" autofocus></label>
      <p v-if="initial && attached === seed && file?.mime === 'application/pdf'" :class="initial.amountYuan ? 'hint' : 'warn'">
        <template v-if="initial.multiple">这份 PDF 含多张发票。请分别导入单张原件，或核对后手动填写整笔金额。</template>
        <template v-else>
          {{ initial.amountYuan ? (initial.railFare ? '票价' : '价税合计')+' ¥'+initial.amountYuan : '请核对票面并填写含税金额' }}
          <template v-if="dateOptions"> · {{ initial.activity?.lastDate ? '含多日行程，可按明细拆开' : '可为本笔切换日期' }}</template>
          <template v-else-if="initial.activity"> · {{ initial.activity.label }} {{ initial.activity.date }}</template>
          <template v-else-if="initial.issueDate"> · 仅识别到开票日 {{ initial.issueDate }}，请核对</template>
          <template v-else> · 未识别到日期，默认今天</template>
        </template>
      </p>
      <div v-if="dateOptions && initial?.activity" class="switches full date-options" role="group" aria-label="本笔日期来源">
        <button :aria-pressed="!issueSelected && date === initial.activity.date" @click="pickDate(false)">
          {{ initial.activity.label }} {{ initial.activity.date }}
        </button>
        <button :aria-pressed="issueSelected && date === initial.issueDate" @click="pickDate(true)">开票日 {{ initial.issueDate }}</button>
      </div>
      <div class="pair">
        <label class="field">日期<DateField v-model="date" label="日期"/></label>
        <div class="field">类别<LedgerSelect v-model="category" label="类别" placeholder="未分类"/></div>
      </div>
      <div class="quick">
        <button v-for="item in quick" :key="item.id" :aria-pressed="category === item.id" @click="category = item.id">
          <IconMark :icon="item.icon" :custom-icons="l.icons"/><span>{{ item.name }}</span>
        </button>
      </div>
      <label class="field">备注<input v-model="remark" placeholder="例如，车站 → 酒店" autocomplete="off"></label>
      <input ref="fileInput" type="file" hidden accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" @change="attach">
      <div v-if="invoiceId" class="attachment">
        <div class="line"><button class="file-link grow" :disabled="busy || !file" @click="preview = true"><Glyph name="file"/><span>{{ file?.fileName || '发票文件缺失' }}</span></button>
        </div>
        <div v-if="file" class="line claim-state">
          <span>报销状态</span>
          <div class="switches" role="group" aria-label="报销状态">
            <button :aria-pressed="!reimbursed" :disabled="busy" @click="draftStatus = false">待报销</button>
            <button :aria-pressed="reimbursed" :disabled="busy" @click="draftStatus = true">已报销</button>
          </div>
        </div>
        <small v-if="shared">保存后，所有关联这张发票的账单将共用该状态。</small>
        <div class="actions">
          <button v-if="file" class="link" :disabled="busy" @click="preview = true">预览</button>
          <button class="link" :disabled="busy" @click="fileInput?.click()">更换发票</button>
          <button class="link danger" :disabled="busy" @click="detach">移除发票</button>
          <button v-if="!bill" class="link" :disabled="busy" @click="splitting = true; error = ''">按明细拆开</button>
        </div>
      </div>
      <button v-else class="drop" :disabled="busy" @click="fileInput?.click()"><Glyph name="link"/>添加发票 <small>PDF、PNG、JPG</small></button>
      <small>在此添加或更换发票仅保存附件，不自动解析。</small>
      <div v-if="duplicates.length" class="warn">这张发票已入账，仍可保存。查看已有账单
        <button v-for="b in duplicates" :key="b.id" class="link" @click="l.edit(b)">{{ b.date }} · {{ money(b.amountFen) }}</button>
      </div>
    </template>
    <template #footer>
      <p v-if="conflict" class="warn" role="alert">这笔账单已在其他窗口或设备修改或删除。当前草稿已保留，请核对后重新打开账单。</p>
      <p v-else-if="error" class="error" role="alert">{{ error }}</p>
      <button v-if="conflict" @click="l.close">关闭草稿</button>
      <template v-else-if="deleting">
        <button :disabled="busy" @click="deleting = false">取消</button><button class="danger" :disabled="busy" @click="remove">确认删除</button>
      </template>
      <template v-else>
        <button v-if="bill" class="danger bare" :disabled="busy" @click="deleting = true"><Glyph name="trash"/>删除</button>
        <button :disabled="busy" @click="l.close">取消</button>
        <button class="primary" :disabled="busy" @click="save()">{{ busy ? '处理中…' : '保存' }}</button>
      </template>
    </template>
  </Sheet>
</template>
