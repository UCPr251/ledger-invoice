<script setup lang="ts">
import { computed, ref } from "vue"
import { message, useLedger } from "@/app/ledger.ts"
import { isValidPattern, matchText } from "@/domain/categories/match.ts"
import LedgerSelect from "@/components/LedgerSelect.vue"
import type { Rule, InvoiceDatePreference } from "@/domain/model.ts"
import Sheet from "@/components/Sheet.vue"
import Glyph from "@/components/Glyph.vue"
const l = useLedger()
const input = ref(""), error = ref(""), busy = ref(false), deleting = ref(false)
const draft = ref<Rule>()
const hit = computed(() => matchText(input.value,l.rules,l.categories))
const labels = { global:"全局规则",pattern:"类别正则",name:"类别名称",none:"未命中" }
async function setDatePreference(invoiceDate: InvoiceDatePreference) {
  if (busy.value || invoiceDate === l.invoiceDate) return
  busy.value = true
  try {
    await l.repo.saveSettings({invoiceDate})
    l.invoiceDate = invoiceDate
    l.notify("已更新挂票记账日期偏好")
  } catch (e) { l.notify(message(e)) }
  finally { busy.value = false }
}
function edit(rule?: Rule) {
  deleting.value = false
  error.value = ""
  draft.value = rule ? {...rule} : {id:crypto.randomUUID(), pattern:"", categoryId:"", enabled:true,sort:l.rules.length}
}
async function save(list: Rule[]) {
  if (busy.value) return
  busy.value = true
  try {
    await l.repo.saveRules(list.map((r,sort) => ({...r,sort})))
    draft.value = undefined
    error.value = ""
    await l.refreshLocal()
    l.notify("规则已更新")
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
function submit() {
  const r = draft.value!
  if (!r.pattern.trim() || !isValidPattern(r.pattern)) { error.value = "请输入有效的正则表达式"; return }
  if (!l.categoryMap.has(r.categoryId)) { error.value = "请选择类别"; return }
  const rows = [...l.rules]
  const i = rows.findIndex(item => item.id === r.id)
  rows[i < 0 ? rows.length : i] = r
  void save(rows)
}
function move(i:number, step:number) {
  const next = [...l.rules]
  const [item] = next.splice(i,1)
  next.splice(i+step,0,item)
  void save(next)
}
</script>
<template>
  <section class="card stack">
    <h2>挂票记账日期</h2>
    <div class="switches full" role="group" aria-label="挂票记账日期">
      <button :aria-pressed="l.invoiceDate === 'actual'" :disabled="busy" @click="setDatePreference('actual')">实际发生日优先</button>
      <button :aria-pressed="l.invoiceDate === 'issue'" :disabled="busy" @click="setDatePreference('issue')">开票日优先</button>
    </div>
    <small>实际发生日优先读取支付、交易或缴费日期，缺少时参考乘车、出行或消费日期。多日行程默认取最早一天，拆开后按每段日期填写。首选日期缺失时自动采用另一日期，仅影响新导入的发票。</small>
  </section>
  <section class="card stack">
    <header class="line"><h2>全局规则</h2><button class="primary" @click="edit()"><Glyph name="plus"/>添加规则</button></header>
    <small>从上往下匹配启用的全局规则，再试类别正则和类别名称。类别正则优先参考票面收费项目，再用全文细分。没有匹配时保持未分类。</small>
    <small v-if="!l.rules.length">尚未添加全局规则，当前使用类别正则和类别名称匹配。</small>
    <p v-if="error && !draft" class="error" role="alert">{{ error }}</p>
    <div v-for="(rule,i) in l.rules" :key="rule.id" class="line rule">
      <button class="rule-name" @click="edit(rule)">
        <b>{{ i+1 }}. {{ rule.pattern }}</b><small>{{ rule.enabled ? '启用' : '停用' }} · {{ l.categoryMap.get(rule.categoryId)?.name || '类别缺失' }}</small>
      </button>
      <button class="bare square" aria-label="上移" :disabled="busy || !i" @click="move(i,-1)">↑</button>
      <button class="bare square" aria-label="下移" :disabled="busy || i===l.rules.length-1" @click="move(i,1)">↓</button>
      <button class="link" @click="edit(rule)">编辑</button>
    </div>
  </section>
  <section class="card stack">
    <h2>试一试</h2>
    <textarea v-model="input" aria-label="测试发票文本" rows="4" placeholder="输入或粘贴票面文字，例如 出租汽车客运服务"></textarea>
    <div v-if="input" class="hint" role="status">{{ labels[hit.level] }} · {{ l.categoryMap.get(hit.categoryId)?.name || '类别留空' }}
      {{ l.rules.find(r => r.id===hit.ruleId)?.pattern }}
    </div>
  </section>
  <Sheet v-if="draft" title="全局规则" :busy="busy" @close="draft = undefined">
    <label class="field">正则表达式<input v-model="draft.pattern" autofocus></label>
    <div class="field">匹配类别<LedgerSelect v-model="draft.categoryId" label="匹配类别" placeholder="请选择"/></div>
    <label><input v-model="draft.enabled" type="checkbox"> 启用规则</label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template #footer>
      <button v-if="l.rules.some(r => r.id===draft!.id)" class="danger bare" :disabled="busy" @click="deleting ? save(l.rules.filter(r => r.id !== draft!.id)) : deleting = true">{{ deleting ? '确认删除' : '删除' }}</button>
      <button class="primary" :disabled="busy" @click="submit">保存规则</button>
    </template>
  </Sheet>
</template>
