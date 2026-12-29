<script setup lang="ts">
import { computed, ref } from "vue"
import { message, useLedger } from "@/app/ledger.ts"
import { builtinIconList } from "@/domain/icons/builtin-icons.ts"
import { isValidPattern, placeCategories } from "@/domain/categories/match.ts"
import { classifyCategoryIcon } from "@/domain/icons/svg.ts"
import type { Category } from "@/domain/model.ts"
import IconMark from "@/components/IconMark.vue"
import Glyph from "@/components/Glyph.vue"
import Sheet from "@/components/Sheet.vue"

const l = useLedger()
const query = ref(""), error = ref(""), busy = ref(false), deleting = ref(false)
const draft = ref<Category>()
const existing = computed(() => draft.value && l.categoryMap.has(draft.value.id))
const branches = computed(() => new Set(l.categories.map(c => c.parentId).filter((id): id is string => !!id)))
const collapsed = ref(l.categories.length > 40 ? new Set(branches.value) : new Set<string>())
const iconQuery = ref("")
const icons = computed(() => {
  const key = iconQuery.value.trim().toLowerCase()
  const custom = l.icons.map(i => ({name:i.name,title:i.name}))
  return [...custom,...builtinIconList].filter(i => (i.title+" "+i.name).toLowerCase().includes(key))
})
const tree = computed(() => {
  const term = query.value.trim().toLowerCase()
  const parents = branches.value
  const placed = placeCategories(l.categories)
  const visible = new Set<string>()
  for (const {category} of placed) {
    if (!category.name.toLowerCase().includes(term)) continue
    let c: Category | undefined = category
    while (c && !visible.has(c.id)) {
      visible.add(c.id)
      c = l.categoryMap.get(c.parentId || "")
    }
  }
  const hidden = new Set<string>()
  return placed.filter(({category:c}) => {
    if (term) return visible.has(c.id)
    if (c.parentId && (hidden.has(c.parentId) || collapsed.value.has(c.parentId))) {
      hidden.add(c.id)
      return false
    }
    return true
  }).map(o => ({...o,branch:parents.has(o.category.id)}))
})
function open(parentId: string | null, category?: Category) {
  error.value = ""
  iconQuery.value = ""
  deleting.value = false
  const sort = Math.max(-1,...l.categories.filter(c => c.parentId === parentId).map(c => c.sort)) + 1
  draft.value = category ? {...category} : {id:crypto.randomUUID(),parentId,sort,name:"",icon:"",matchPattern:""}
}
async function persist(remove = false) {
  if (!draft.value || busy.value) return
  const c = {...draft.value, name:draft.value.name.trim(),icon:draft.value.icon.trim()}
  error.value = ""
  busy.value = true
  try {
    let next: Category[]
    if (remove) {
      if (c.id==="repayment") throw new Error("此类别用于统计报销回款，不能删除")
      if (c.id==="allowance" && l.claiming) throw new Error("报销单使用此类别记录差补收入，暂不能删除")
      if (l.categories.some(cat => cat.parentId === c.id)) throw new Error("请先移除子类别")
      if (l.rules.some(rule => rule.categoryId === c.id)) throw new Error("请先调整使用此类别的识别规则")
      const found = await l.repo.searchBills({categoryId:c.id})
      if (found.issues.length || found.value.length) throw new Error("此类别仍有账单或账单读取失败，无法删除")
      next = l.categories.filter(cat => cat.id !== c.id)
    } else {
      if (!c.name) throw new Error("请填写类别名称")
      if (l.categories.some(cat => cat.id !== c.id && cat.parentId === c.parentId && cat.name === c.name)) throw new Error("此层级已有同名类别")
      if (!Number.isSafeInteger(c.sort)) throw new Error("请填写整数排序值")
      if (!isValidPattern(c.matchPattern)) throw new Error("正则表达式无效")
      if (classifyCategoryIcon(c.icon,l.icons.map(item => item.name)) === "missing") throw new Error("请选择已有图标或输入一个 emoji")
      next = existing.value ? l.categories.map(cat => cat.id === c.id ? c : cat) : [...l.categories,c]
    }
    await l.repo.saveCategories(next)
    if (c.parentId) collapsed.value.delete(c.parentId)
    query.value = ""
    draft.value = undefined
    await l.refreshLocal()
    l.notify(remove ? "已删除类别" : "已保存类别")
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <section class="card stack">
    <div class="line">
      <label class="search"><Glyph name="search"/><input v-model="query" type="search" aria-label="搜索类别" placeholder="搜索类别"></label>
      <button class="primary" @click="open(null)"><Glyph name="plus"/>添加类别</button>
    </div>
    <div v-if="!query && branches.size" class="line">
      <small>{{ l.categories.length }} 个类别 · {{ branches.size }} 个含子类</small>
      <button class="link" @click="collapsed = collapsed.size ? new Set() : new Set(branches)">
        {{ collapsed.size ? '全部展开' : '全部折叠' }}
      </button>
    </div>
    <div>
      <div v-for="{category:c,depth,branch} in tree" :key="c.id" class="branch" :style="{paddingLeft:Math.min(6,depth)*14+'px'}">
        <button v-if="branch" class="bare square" :aria-label="collapsed.has(c.id)?'展开':'折叠'" :aria-expanded="!collapsed.has(c.id)"
          @click="collapsed.has(c.id) ? collapsed.delete(c.id) : collapsed.add(c.id)"><Glyph :name="collapsed.has(c.id) ? 'right':'down'"/></button>
        <span v-else class="twig"/>
        <button class="node" @click="open(c.parentId,c)"><IconMark :icon="c.icon" :custom-icons="l.icons"/><span>{{ c.name }}</span><Glyph name="edit"/></button>
        <button class="link" :aria-label="'为'+c.name+'添加子级'" @click="open(c.id)"><Glyph name="plus"/>子级</button>
      </div>
      <div v-if="!tree.length" class="empty">
        <template v-if="query">没有符合条件的类别<button @click="query = ''">清除筛选</button></template>
        <template v-else>还没有类别</template>
      </div>
    </div>
  </section>
  <Sheet v-if="draft" :title="existing ? '编辑类别' : '添加类别'" :busy="busy" @close="draft = undefined">
    <small v-if="draft.parentId">上级类别 · {{ l.categoryMap.get(draft.parentId)?.name }}</small>
    <label class="field">名称<input v-model="draft.name" autofocus></label>
    <label class="field">图标<input v-model="draft.icon" placeholder="输入 emoji 或选择下方图标"></label>
    <label class="search icon-search"><Glyph name="search"/><input v-model="iconQuery" type="search" aria-label="查找可选图标" placeholder="搜索图标，例如 停车、打印"></label>
    <div class="icons">
      <button v-for="item in icons" :key="item.name" :aria-pressed="draft.icon === item.name" :title="item.title" :aria-label="item.title" @click="draft.icon = item.name"><IconMark :icon="item.name" :custom-icons="l.icons"/></button>
    </div>
    <small v-if="!icons.length">没有匹配的图标</small>
    <label class="field">类别正则<input :disabled="!l.features.invoices" v-model="draft.matchPattern" placeholder="可选，例如 酒店|宾馆"></label>
    <label class="field">同级排序<input v-model.number="draft.sort" type="number" step="1"></label>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <template #footer>
      <button v-if="existing" class="danger bare" :disabled="busy" @click="deleting ? persist(true) : deleting = true">{{ deleting ? '确认删除' : '删除' }}</button>
      <button class="primary" :disabled="busy" @click="persist()">保存类别</button>
    </template>
  </Sheet>
</template>
