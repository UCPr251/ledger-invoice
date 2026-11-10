<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue"
import { builtinIconList } from "@/domain/icons/builtin-icons.ts"
import { isValidPattern, placeCategories } from "@/domain/categories/match.ts"
import { classifyCategoryIcon } from "@/domain/icons/svg.ts"
import type { Category, CustomIcon, Rule } from "@/domain/model.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import IconMark from "@/components/IconMark.vue"

const props = defineProps<{
  repo: LedgerRepository
  mobile: boolean
}>()

const categories = ref<Category[]>([])
const rules = ref<Rule[]>([])
const icons = ref<CustomIcon[]>([])
const savedRules = ref<Rule[]>([])
const query = ref("")
const expanded = ref<Set<string>>(new Set())
const selectedId = ref("")
const draft = ref<Category | null>(null)
const pendingDelete = ref(false)
const error = ref("")
const ruleError = ref("")
const status = ref("")
const readIssues = ref<string[]>([])
const ready = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)
let ruleEpoch = 0

const placed = computed(() => placeCategories(categories.value))
const iconNames = computed(() => [
  ...builtinIconList.map((item) => item.name),
  ...icons.value.map((item) => item.name),
])
const rows = computed(() => {
  const childIds = new Map<string, string[]>()
  const roots: string[] = []
  const byId = new Map(placed.value.map((item) => [item.category.id, item]))
  for (const item of placed.value) {
    const parentId = item.category.parentId
    if (parentId && byId.has(parentId)) {
      const list = childIds.get(parentId)
      if (list) list.push(item.category.id)
      else childIds.set(parentId, [item.category.id])
    } else {
      roots.push(item.category.id)
    }
  }
  const needle = query.value.trim().toLowerCase()
  const matched = new Set<string>()
  const selfMatched = new Set<string>()
  if (needle) {
    for (const item of placed.value) {
      if (!item.category.name.toLowerCase().includes(needle)) continue
      selfMatched.add(item.category.id)
      matched.add(item.category.id)
      let parentId = item.category.parentId
      const seen = new Set<string>()
      while (parentId && byId.has(parentId) && !seen.has(parentId)) {
        seen.add(parentId)
        matched.add(parentId)
        parentId = byId.get(parentId)?.category.parentId ?? null
      }
    }
  }
  const visible: { category: Category, depth: number, hasChildren: boolean }[] = []
  const walk = (id: string, underMatch: boolean) => {
    if (needle && !underMatch && !matched.has(id)) return
    const item = byId.get(id)
    if (!item) return
    const kids = childIds.get(id) ?? []
    visible.push({ category: item.category, depth: item.depth, hasChildren: kids.length > 0 })
    const open = needle ? true : expanded.value.has(id)
    if (!open) return
    const nextUnder = underMatch || selfMatched.has(id)
    for (const child of kids) walk(child, nextUnder)
  }
  for (const id of roots) walk(id, false)
  return visible
})
const orderedRules = computed(() =>
  rules.value.slice().sort((left, right) => left.sort - right.sort || left.id.localeCompare(right.id)),
)

onMounted(() => {
  void load()
})

async function load() {
  error.value = ""
  try {
    const [loadedCategories, loadedRules, loadedIcons] = await Promise.all([
      props.repo.loadCategories(),
      props.repo.loadRules(),
      props.repo.loadIcons(),
    ])
    categories.value = loadedCategories.value
    rules.value = loadedRules.value
    savedRules.value = loadedRules.value.map((rule) => ({ ...rule }))
    icons.value = loadedIcons.value
    readIssues.value = [...loadedCategories.issues, ...loadedRules.issues, ...loadedIcons.issues]
      .map((issue) => `${issue.file} ${issue.reason}`)
    openParents(categories.value)
    ready.value = true
  } catch (caught) {
    error.value = errorText(caught)
  }
}

function openParents(list: readonly Category[]) {
  const next = new Set<string>()
  for (const category of list) {
    if (list.some((item) => item.parentId === category.id)) next.add(category.id)
  }
  expanded.value = next
}

function toggle(id: string) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}

function select(id: string) {
  selectedId.value = id
  pendingDelete.value = false
  status.value = ""
  error.value = ""
  const found = categories.value.find((item) => item.id === id) ?? null
  draft.value = found ? { ...found } : null
}

async function addCategory(parentId: string | null) {
  error.value = ""
  status.value = ""
  const siblings = categories.value.filter((item) => item.parentId === parentId)
  let sort = 0
  for (const item of siblings) {
    if (item.sort >= sort) sort = item.sort + 1
  }
  const category: Category = {
    id: crypto.randomUUID(),
    parentId,
    name: "新类别",
    icon: "",
    matchPattern: "",
    sort,
  }
  const next = [...categories.value, category]
  try {
    await props.repo.saveCategories(next)
  } catch (caught) {
    error.value = errorText(caught)
    return
  }
  categories.value = next
  if (parentId) {
    const open = new Set(expanded.value)
    open.add(parentId)
    expanded.value = open
  }
  select(category.id)
  status.value = "已添加"
  await nextTick()
  nameInput.value?.focus()
}

async function saveCategory(): Promise<boolean> {
  const current = draft.value
  if (!current) return true
  error.value = ""
  const name = current.name.trim()
  if (!name) {
    error.value = "名称不能为空"
    return false
  }
  const icon = current.icon.trim()
  const kind = classifyCategoryIcon(icon, icons.value.map((item) => item.name))
  if (kind === "missing") {
    error.value = "图标要填一个 emoji，或已有的图标名"
    return false
  }
  const sort = typeof current.sort === "number" ? current.sort : Number(current.sort)
  if (!Number.isSafeInteger(sort)) {
    error.value = "排序要是整数"
    return false
  }
  const next = categories.value.map((item) => item.id === current.id
    ? { ...item, name, icon, matchPattern: current.matchPattern, sort }
    : item)
  try {
    await props.repo.saveCategories(next)
  } catch (caught) {
    error.value = errorText(caught)
    return false
  }
  categories.value = next
  draft.value = next.find((item) => item.id === current.id) ?? null
  status.value = "已保存"
  return true
}

/** 节点或子孙还有账单时不删；没有账单才删掉整棵子树 */
async function confirmDelete() {
  const id = selectedId.value
  if (!id) return
  error.value = ""
  status.value = ""
  let found: Awaited<ReturnType<LedgerRepository["searchBills"]>>
  try {
    found = await props.repo.searchBills({ categoryId: id })
  } catch (caught) {
    error.value = errorText(caught)
    return
  }
  if (found.value.length > 0) {
    error.value = "该类别或其下级仍有账单，请先改记到其他类别"
    pendingDelete.value = false
    return
  }
  if (found.issues.length > 0) {
    error.value = "暂时读不到账单，没有删除"
    pendingDelete.value = false
    return
  }
  if (!pendingDelete.value) {
    pendingDelete.value = true
    return
  }
  const drop = subtreeIds(id, categories.value)
  const next = categories.value.filter((item) => !drop.has(item.id))
  try {
    await props.repo.saveCategories(next)
  } catch (caught) {
    error.value = errorText(caught)
    return
  }
  categories.value = next
  selectedId.value = ""
  draft.value = null
  pendingDelete.value = false
  status.value = "已删除"
}

async function saveAll() {
  const saved = await saveCategory()
  if (!saved) return
  await persistRules()
}

function addRule() {
  const categoryId = placed.value[0]?.category.id ?? ""
  const rule: Rule = {
    id: crypto.randomUUID(),
    pattern: "",
    categoryId,
    enabled: false,
    sort: orderedRules.value.length,
  }
  rules.value = [...orderedRules.value, rule]
  void persistRules()
}

function moveRule(id: string, direction: -1 | 1) {
  const ordered = orderedRules.value
  const index = ordered.findIndex((rule) => rule.id === id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= ordered.length) return
  const next = ordered.slice()
  const [item] = next.splice(index, 1)
  if (!item) return
  next.splice(target, 0, item)
  rules.value = next.map((rule, sort) => ({ ...rule, sort }))
  void persistRules()
}

function removeRule(id: string) {
  rules.value = orderedRules.value
    .filter((rule) => rule.id !== id)
    .map((rule, sort) => ({ ...rule, sort }))
  void persistRules()
}

async function persistRules() {
  const epoch = ++ruleEpoch
  ruleError.value = ""
  const snapshot = rules.value.map((rule) => ({ ...rule }))
  try {
    await props.repo.saveRules(snapshot)
  } catch (caught) {
    if (epoch !== ruleEpoch) return
    rules.value = savedRules.value.map((rule) => ({ ...rule }))
    ruleError.value = errorText(caught)
    return
  }
  if (epoch !== ruleEpoch) return
  savedRules.value = snapshot
}

function orphan(categoryId: string): boolean {
  return categoryId !== "" && !categories.value.some((item) => item.id === categoryId)
}

function isOpen(id: string): boolean {
  return query.value.trim() !== "" || expanded.value.has(id)
}

function setEnabled(id: string, event: Event) {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  const rule = rules.value.find((item) => item.id === id)
  if (!rule) return
  rule.enabled = target.checked
  void persistRules()
}

function setPattern(id: string, event: Event) {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  const rule = rules.value.find((item) => item.id === id)
  if (!rule) return
  rule.pattern = target.value
}

function setRuleCategory(id: string, event: Event) {
  const target = event.target
  if (!(target instanceof HTMLSelectElement)) return
  const rule = rules.value.find((item) => item.id === id)
  if (!rule) return
  rule.categoryId = target.value
  void persistRules()
}

function subtreeIds(rootId: string, list: readonly Category[]): Set<string> {
  const children = new Map<string, string[]>()
  for (const category of list) {
    if (!category.parentId) continue
    const bucket = children.get(category.parentId)
    if (bucket) bucket.push(category.id)
    else children.set(category.parentId, [category.id])
  }
  const drop = new Set<string>()
  const stack = [rootId]
  while (stack.length > 0) {
    const id = stack.pop()
    if (!id || drop.has(id)) continue
    drop.add(id)
    const next = children.get(id)
    if (!next) continue
    for (const child of next) stack.push(child)
  }
  return drop
}

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught)
}
</script>

<template>
  <section class="board">
    <div class="board__scroll">
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-else-if="status" class="status" role="status">{{ status }}</p>
      <ul v-if="readIssues.length" class="issues">
        <li v-for="(issue, index) in readIssues" :key="index">{{ issue }}</li>
      </ul>
      <div class="split">
        <div class="pane">
          <header class="pane__bar">
            <h1>类别</h1>
            <button v-if="!mobile" type="button" class="b3-button" @click="addCategory(null)">添加类别</button>
          </header>
          <label class="field">
            搜索
            <input v-model="query" type="search" class="b3-text-field" />
          </label>
          <p v-if="ready && rows.length === 0" class="hint">没有匹配的类别</p>
          <ul class="tree">
            <li v-for="row in rows" :key="row.category.id">
              <div class="tree__row" :class="{ 'is-selected': row.category.id === selectedId }" :style="{ paddingLeft: `${row.depth * 16}px` }">
                <button
                  v-if="row.hasChildren"
                  type="button"
                  class="b3-button b3-button--text tree__twist"
                  :aria-expanded="isOpen(row.category.id)"
                  :aria-label="isOpen(row.category.id) ? '折叠' : '展开'"
                  @click="toggle(row.category.id)"
                >{{ isOpen(row.category.id) ? "▾" : "▸" }}</button>
                <span v-else class="tree__spacer" aria-hidden="true" />
                <button
                  type="button"
                  class="tree__name"
                  :aria-current="row.category.id === selectedId ? 'true' : undefined"
                  @click="select(row.category.id)"
                >
                  <IconMark :icon="row.category.icon" :custom-icons="icons" />
                  <span>{{ row.category.name }}</span>
                </button>
                <button type="button" class="b3-button b3-button--text" @click="addCategory(row.category.id)">子级</button>
              </div>
            </li>
          </ul>
          <form v-if="draft" class="editor" @submit.prevent="saveCategory">
            <h2>编辑</h2>
            <label class="field">
              名称
              <input ref="nameInput" v-model="draft.name" class="b3-text-field" required />
            </label>
            <label class="field">
              图标
              <span class="icon-line">
                <IconMark :icon="draft.icon.trim()" :custom-icons="icons" />
                <input v-model="draft.icon" class="b3-text-field" list="category-icon-names" placeholder="一个 emoji，或 meal 这类图标名" />
              </span>
            </label>
            <datalist id="category-icon-names">
              <option v-for="name in iconNames" :key="name" :value="name" />
            </datalist>
            <label class="field">
              匹配正则
              <input
                v-model="draft.matchPattern"
                class="b3-text-field"
                :class="{ 'is-invalid': !isValidPattern(draft.matchPattern) }"
                :aria-invalid="!isValidPattern(draft.matchPattern)"
              />
            </label>
            <p v-if="!isValidPattern(draft.matchPattern)" class="error">正则无法解析</p>
            <label class="field">
              排序
              <input v-model.number="draft.sort" class="b3-text-field" type="number" step="1" />
            </label>
            <div class="editor__actions">
              <button type="submit" class="b3-button">保存</button>
              <button type="button" class="b3-button b3-button--text" @click="addCategory(draft.id)">添加子级</button>
              <button type="button" class="b3-button b3-button--remove" @click="confirmDelete">{{ pendingDelete ? "确认删除" : "删除" }}</button>
              <button v-if="pendingDelete" type="button" class="b3-button b3-button--cancel" @click="pendingDelete = false">取消</button>
            </div>
            <p v-if="pendingDelete" class="hint">会删掉这个类别和它的全部下级</p>
          </form>
        </div>
        <div class="pane">
          <header class="pane__bar">
            <h2>规则</h2>
            <button v-if="!mobile" type="button" class="b3-button b3-button--outline" @click="addRule">添加规则</button>
          </header>
          <p v-if="ruleError" class="error" role="alert">{{ ruleError }}</p>
          <ul class="rules">
            <li v-for="(rule, index) in orderedRules" :key="rule.id" class="rule">
              <label class="check">
                <input
                  type="checkbox"
                  :checked="rule.enabled"
                  :aria-label="`启用 ${rule.pattern || '未填写'}`"
                  @change="setEnabled(rule.id, $event)"
                />
                启用
              </label>
              <label class="field">
                正则
                <input
                  :value="rule.pattern"
                  class="b3-text-field"
                  :class="{ 'is-invalid': !isValidPattern(rule.pattern) }"
                  :aria-invalid="!isValidPattern(rule.pattern)"
                  @input="setPattern(rule.id, $event)"
                  @change="setPattern(rule.id, $event); persistRules()"
                />
              </label>
              <p v-if="!isValidPattern(rule.pattern)" class="error">正则无法解析</p>
              <p v-else-if="rule.pattern === ''" class="hint">空正则会匹配任意文本</p>
              <label class="field">
                类别
                <select class="b3-text-field" :value="rule.categoryId" @change="setRuleCategory(rule.id, $event)">
                  <option v-if="orphan(rule.categoryId)" :value="rule.categoryId">{{ rule.categoryId }}</option>
                  <option v-for="item in placed" :key="item.category.id" :value="item.category.id">
                    {{ `${"　".repeat(item.depth)}${item.category.name || item.category.id}` }}
                  </option>
                </select>
              </label>
              <div class="rule__actions">
                <button type="button" class="b3-button b3-button--text" :disabled="index === 0" @click="moveRule(rule.id, -1)">上移</button>
                <button type="button" class="b3-button b3-button--text" :disabled="index === orderedRules.length - 1" @click="moveRule(rule.id, 1)">下移</button>
                <button type="button" class="b3-button b3-button--remove" @click="removeRule(rule.id)">删除</button>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>
    <div v-if="mobile" class="thumb">
      <button type="button" class="b3-button" @click="addCategory(null)">添加类别</button>
      <button type="button" class="b3-button b3-button--outline" @click="addRule">添加规则</button>
      <button type="button" class="b3-button" @click="saveAll">保存</button>
    </div>
  </section>
</template>
