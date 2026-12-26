<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue"
import Glyph from "./Glyph.vue"

const props = defineProps<{ title: string, busy?: boolean, preventEscape?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLElement>()
const previous = document.activeElement
let press: PointerEvent | undefined
function start(event: PointerEvent) {
  press = event.target === event.currentTarget && event.isPrimary && event.button === 0 && !props.busy
    ? event : undefined
}
function move(event: PointerEvent) {
  if (press && (event.pointerId !== press.pointerId ||
    Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 6)) press = undefined
}
function finish(event: PointerEvent) {
  move(event)
  if (event.target !== event.currentTarget) press = undefined
}
function dismiss() {
  if (press && !props.busy) emit("close")
  press = undefined
}
onMounted(() => {
  const el = dialog.value!
  ;(el.querySelector<HTMLElement>("[autofocus]") ?? el).focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
})
function key(event: KeyboardEvent) {
  if (event.key === "Escape" && !props.busy && !props.preventEscape) emit("close")
  if (event.key !== "Tab") return
  const nodes = dialog.value!.querySelectorAll<HTMLElement>("button:enabled,input:enabled:not([hidden]),select:enabled,textarea:enabled")
  const first = nodes[0], last = nodes[nodes.length - 1]
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.value)) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}
</script>
<template>
  <div class="li-mask" @keydown.stop="key" @pointerdown.capture="start" @pointermove.capture="move"
    @pointerup.capture="finish" @pointercancel="press = undefined" @click.self="dismiss">
    <section ref="dialog" class="li-sheet" tabindex="-1" role="dialog" aria-modal="true" :aria-label="title">
      <header class="line"><h2>{{ title }}</h2><button type="button" class="bare square" :disabled="busy" aria-label="关闭" @click="emit('close')"><Glyph name="close" /></button></header>
      <div class="sheet-content stack"><slot /></div>
      <footer v-if="$slots.footer" class="actions"><slot name="footer" /></footer>
    </section>
  </div>
</template>
