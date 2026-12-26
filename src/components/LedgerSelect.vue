<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from "vue"
import { placeCategories } from "@/domain/categories/match.ts"
import { useLedger } from "@/app/ledger.ts"
import IconMark from "./IconMark.vue"
import Glyph from "./Glyph.vue"

const props = defineProps<{ label: string, placeholder: string, options?: Record<string,string> }>()
const model = defineModel<string>({ required: true })
const ledger = useLedger()
const trigger = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const layer = shallowRef<HTMLElement>()
const id = "li-select-" + crypto.randomUUID()
const active = ref(0)
const choices = computed(() => [
  { value: "", name: props.placeholder, icon: "", depth: 0 },
  ...(props.options
    ? Object.entries(props.options).map(([value,name]) => ({value, name, icon: "", depth: 0}))
    : placeCategories(ledger.categories).map(({category,depth}) =>
      ({value: category.id, name: category.name, icon: category.icon, depth}))),
])
const selected = computed(() => choices.value.find(item => item.value === model.value))

// 浮层放在插件根节点，避免被抽屉的滚动区域裁剪，同时不遮住思源的其他面板。
function position(event?: Event) {
  const panel = menu.value, host = layer.value, button = trigger.value
  if (!host || !panel || !button || event?.target === panel) return
  const box = button.getBoundingClientRect(), area = host.getBoundingClientRect()
  const clip = button.closest(".sheet-content,main")?.getBoundingClientRect() ?? area
  if (box.bottom <= clip.top || box.top >= clip.bottom) return close()
  const above = box.top - area.top - 14, below = area.bottom - box.bottom - 14
  const up = below < Math.min(320, panel.scrollHeight + 2) && above > below
  const width = Math.min(area.width - 16, Math.max(box.width, props.options ? 148 : 226))
  Object.assign(panel.style, {
    left: Math.max(8, Math.min(box.left - area.left, area.width - width - 8)) + "px",
    width: width + "px", maxHeight: Math.min(340, up ? above : below) + "px",
    top: up ? "auto" : box.bottom - area.top + 6 + "px",
    bottom: up ? area.bottom - box.top + 6 + "px" : "auto",
  })
}
function reveal() {
  const list = menu.value, row = list?.children[active.value] as HTMLElement | undefined
  if (!list || !row) return
  if (row.offsetTop < list.scrollTop + 6) list.scrollTop = row.offsetTop - 6
  else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight - 6) {
    list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight + 6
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
}
function close() {
  layer.value = undefined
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
  if (e.key === "Tab") return close()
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
    <div :id="id" ref="menu" class="li-options" role="listbox" :aria-label="label" @mousedown.prevent>
      <div v-for="(choice,i) in choices" :id="id+'-'+i" :key="choice.value" role="option"
        :aria-selected="model === choice.value" :class="{current: active === i, rootOption: !options && !choice.depth && choice.value}"
        :style="{paddingLeft: (10 + Math.min(6,choice.depth)*15)+'px'}"
        @pointermove="active = i" @click="choose(i)">
        <IconMark v-if="choice.icon" :icon="choice.icon" :custom-icons="ledger.icons"/>
        <span class="grow">{{ choice.name }}</span>
        <Glyph v-if="model === choice.value" name="check"/>
      </div>
    </div>
  </Teleport>
</template>
