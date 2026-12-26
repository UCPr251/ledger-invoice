<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue"
import { placeCategories } from "@/domain/categories/match.ts"
import { useLedger } from "@/app/ledger.ts"
import IconMark from "./IconMark.vue"
import Glyph from "./Glyph.vue"

const props = defineProps<{ label: string, placeholder: string, options?: Record<string,string> }>()
const model = defineModel<string>({ required: true })
const ledger = useLedger()
const trigger = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const list = ref<HTMLElement>()
const search = ref<HTMLInputElement>()
const query = ref("")
const layer = shallowRef<HTMLElement>()
const id = "li-select-" + crypto.randomUUID()
const active = ref(0)
const all = computed(() => [
  { value: "", name: props.placeholder, icon: "", depth: 0 },
  ...(props.options
    ? Object.entries(props.options).map(([value,name]) => ({value, name, icon: "", depth: 0}))
    : placeCategories(ledger.categories).map(({category,depth}) =>
      ({value: category.id, name: category.name, icon: category.icon, depth}))),
])
const choices = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return all.value
  const byName = all.value.filter(item => item.name.toLowerCase().includes(term))
  const keywords = all.value.filter(item => !item.name.toLowerCase().includes(term)
    && ledger.categoryMap.get(item.value)?.matchPattern.toLowerCase().includes(term))
  return [...byName,...keywords]
})
const selected = computed(() => all.value.find(item => item.value === model.value))
watch(query, () => {
  active.value = 0
  if (list.value) list.value.scrollTop = 0
  return nextTick(() => position())
})

// 浮层放在插件根节点，避免被抽屉的滚动区域裁剪，同时不遮住思源的其他面板。
function position(event?: Event) {
  const panel = menu.value, host = layer.value, button = trigger.value
  if (!host || !panel || !button || event?.target === list.value) return
  const box = button.getBoundingClientRect(), area = host.getBoundingClientRect()
  const clip = button.closest(".sheet-content,main")?.getBoundingClientRect() ?? area
  if (box.bottom <= clip.top || box.top >= clip.bottom) return close()
  const above = box.top - area.top - 14, below = area.bottom - box.bottom - 14
  const up = below < (props.options ? panel.scrollHeight + 2 : 340) && above > below
  const width = Math.min(area.width - 16, Math.max(box.width, props.options ? 148 : 252))
  Object.assign(panel.style, {
    left: Math.max(8, Math.min(box.left - area.left, area.width - width - 8)) + "px",
    width: width + "px", maxHeight: Math.min(340, up ? above : below) + "px",
    top: up ? "auto" : box.bottom - area.top + 6 + "px",
    bottom: up ? area.bottom - box.top + 6 + "px" : "auto",
  })
}
function reveal() {
  const el = list.value, row = el?.children[active.value] as HTMLElement | undefined
  if (!el || !row) return
  if (row.offsetTop < el.scrollTop) el.scrollTop = row.offsetTop
  else if (row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight) {
    el.scrollTop = row.offsetTop + row.offsetHeight - el.clientHeight
  }
}
function outside(e: Event) {
  if (e.target instanceof Node && !trigger.value?.contains(e.target) && !menu.value?.contains(e.target)) close()
}
const resize = new ResizeObserver(() => position())
async function open() {
  const host = trigger.value?.closest<HTMLElement>(".ledger")
  if (!host) return
  layer.value = host
  active.value = Math.max(0, choices.value.findIndex(item => item.value === model.value))
  document.addEventListener("pointerdown", outside, true)
  document.addEventListener("focusin", outside, true)
  window.addEventListener("scroll", position, true)
  resize.observe(host)
  await nextTick()
  position()
  reveal()
  if (matchMedia("(pointer:fine)").matches) search.value?.focus({preventScroll:true})
}
function close() {
  layer.value = undefined
  query.value = ""
  resize.disconnect()
  document.removeEventListener("pointerdown", outside, true)
  document.removeEventListener("focusin", outside, true)
  window.removeEventListener("scroll", position, true)
}
onBeforeUnmount(close)
function choose(index: number) {
  if (choices.value[index]) model.value = choices.value[index].value
  close()
  trigger.value?.focus({preventScroll:true})
}
function key(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === "Tab" || (layer.value && e.key === "Escape")) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation() }
    trigger.value?.focus({preventScroll:true})
    return close()
  }
  if (e.target === search.value && [" ","Home","End"].includes(e.key)) return
  if (e.key === "Escape" && !layer.value) return
  if (!["ArrowUp","ArrowDown","Home","End","Enter"," ","Escape"].includes(e.key)) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === "Escape") return close()
  if (!layer.value) return void open()
  if (e.key === "Enter" || e.key === " ") return choose(active.value)
  const max = choices.value.length - 1
  if (e.key === "Home") active.value = 0
  else if (e.key === "End") active.value = max
  else active.value = Math.max(0,Math.min(max,active.value + (e.key === "ArrowUp" ? -1 : 1)))
  reveal()
}
</script>
<template>
  <button ref="trigger" type="button" class="li-picker" role="combobox" :aria-label="label"
    :aria-expanded="!!layer" aria-haspopup="listbox" :aria-controls="layer ? id : undefined"
    :aria-activedescendant="layer ? id+'-'+active : undefined"
    @keydown="key" @click="layer ? close() : open()">
    <IconMark v-if="selected?.icon" :icon="selected.icon" :custom-icons="ledger.icons"/>
    <span class="grow">{{ selected?.name ?? placeholder }}</span><Glyph name="down"/>
  </button>
  <Teleport v-if="layer" :to="layer">
    <div ref="menu" class="li-options">
      <label v-if="!options" class="search">
        <Glyph name="search"/>
        <input ref="search" v-model="query" type="search" placeholder="搜索类别或关键词" aria-label="搜索可选类别"
          :aria-controls="id" :aria-activedescendant="choices.length ? id+'-'+active : undefined" @keydown.stop="key">
      </label>
      <div :id="id" ref="list" role="listbox" :aria-label="label" @mousedown.prevent>
        <div v-for="(choice,i) in choices" :id="id+'-'+i" :key="choice.value" role="option"
          :aria-selected="model === choice.value" :class="{current: active === i, rootOption: !options && !choice.depth && choice.value}"
          :style="{paddingLeft: (10 + (query ? 0 : Math.min(6,choice.depth)*15))+'px'}"
          @pointermove="active = i" @click="choose(i)">
          <IconMark v-if="choice.icon" :icon="choice.icon" :custom-icons="ledger.icons"/>
          <span class="grow">{{ choice.name }}</span>
          <Glyph v-if="model === choice.value" name="check"/>
        </div>
        <p v-if="!choices.length" class="no-options">没有匹配的类别</p>
      </div>
    </div>
  </Teleport>
</template>
