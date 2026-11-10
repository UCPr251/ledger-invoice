<script setup lang="ts">
import { computed } from "vue"
import { builtinIconList } from "@/domain/icons/builtin-icons.ts"
import { classifyCategoryIcon, sanitizeSvg } from "@/domain/icons/svg.ts"

const props = defineProps<{
  icon: string
  customIcons: readonly { name: string, svg: string }[]
}>()

const builtinSvg = new Map(builtinIconList.map((item) => [item.name, item.svg]))
const fallbackSvg = builtinSvg.get("other") ?? ""

const view = computed(() => {
  const names = props.customIcons.map((item) => item.name)
  const kind = classifyCategoryIcon(props.icon, names)
  if (kind === "glyph") return { glyph: props.icon, svg: "", missing: false }
  if (kind === "named") {
    const source = builtinSvg.get(props.icon)
      ?? props.customIcons.find((item) => item.name === props.icon)?.svg
      ?? ""
    const cleaned = sanitizeSvg(source)
    if (cleaned.ok) return { glyph: "", svg: cleaned.svg, missing: false }
    return { glyph: "", svg: fallbackSvg, missing: true }
  }
  if (kind === "missing") return { glyph: "", svg: fallbackSvg, missing: true }
  return { glyph: "", svg: fallbackSvg, missing: false }
})
</script>

<template>
  <span class="mark">
    <span class="mark__art" aria-hidden="true">
      <span v-if="view.glyph" class="mark__glyph">{{ view.glyph }}</span>
      <span v-else class="mark__svg" v-html="view.svg" />
    </span>
    <span v-if="view.missing" class="mark__miss">缺失</span>
  </span>
</template>
