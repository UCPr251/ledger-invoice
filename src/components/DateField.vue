<script setup lang="ts">
import Glyph from "./Glyph.vue"

defineProps<{ label: string, min?: string, max?: string }>()
const date = defineModel<string>({required:true})

// 空日期使用独立提示层，避免 Chromium 将“年/月/日”当成可选择的编辑段。
function open(event: MouseEvent) {
  if (date.value) return
  const field = event.currentTarget as HTMLInputElement
  if (!field.showPicker) return
  try {
    field.showPicker()
    event.preventDefault()
  } catch {
    // 部分 WebView 只支持原生点击动作。
  }
}
</script>
<template>
  <span class="li-date" :class="{blank: !date}">
    <input v-model="date" type="date" :min="min" :max="max" :aria-label="label" @click="open">
    <span v-if="!date" class="date-placeholder" aria-hidden="true">年 / 月 / 日<Glyph name="calendar"/></span>
  </span>
</template>
