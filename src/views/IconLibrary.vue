<script setup lang="ts">
import { computed, ref } from "vue"
import { message, useLedger } from "@/app/ledger.ts"
import { prepareCustomIcon, sanitizeSvg } from "@/domain/icons/svg.ts"
import { builtinIconList } from "@/domain/icons/builtin-icons.ts"
import type { CustomIcon } from "@/domain/model.ts"
import IconMark from "@/components/IconMark.vue"
import Sheet from "@/components/Sheet.vue"
import Glyph from "@/components/Glyph.vue"
const l = useLedger()
const query = ref(""), error = ref(""), busy = ref(false), deleting = ref(false)
const original = ref(""), draft = ref<CustomIcon>()
const preview = computed(() => sanitizeSvg(draft.value?.svg || ""))
const filtered = computed(() => [...l.icons.map(i => ({...i,title:""})), ...builtinIconList]
  .filter(i => (i.name+i.title).toLowerCase().includes(query.value.trim().toLowerCase())))
function edit(icon?: CustomIcon) {
  error.value = ""
  deleting.value = false
  original.value = icon?.name || ""
  draft.value = icon ? {name:icon.name,svg:icon.svg} : {name:"",svg:""}
}
async function persist(remove = false) {
  if (busy.value || !draft.value) return
  busy.value = true
  const next = l.icons.filter(i => i.name !== original.value)
  const used = !!original.value && l.categories.some(c => c.icon === original.value)
  try {
    if (remove && used) throw new Error("类别仍在使用此图标，请先更换")
    if (!remove) {
      const result = prepareCustomIcon(draft.value.name,draft.value.svg,next.map(i => i.name))
      if (!result.ok) throw new Error(result.reason)
      next.push(result.icon)
    }
    await l.repo.saveIcons(next)
    const name = draft.value.name.trim()
    if (used && original.value !== name) {
      try {
        await l.repo.saveCategories(l.categories.map(c => c.icon === original.value ? {...c,icon:name} : c))
      } catch (e) {
        await l.repo.saveIcons(l.icons)
        throw e
      }
    }
    draft.value = undefined
    query.value = ""
    await l.refreshLocal()
    l.notify("图标库已更新")
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <section class="card stack">
    <div class="line">
      <label class="search"><Glyph name="search"/><input v-model="query" type="search" aria-label="搜索图标" placeholder="搜索图标"></label>
      <button class="primary" @click="edit()"><Glyph name="plus"/>添加图标</button>
    </div>
    <small>点击自定义图标即可编辑。内置图标只读。</small>
    <div class="library">
      <button v-for="item in filtered" :key="item.name" :disabled="!!item.title" @click="edit(item)">
        <IconMark :icon="item.name" :custom-icons="l.icons"/>
        <b>{{ item.title || item.name }}</b><small>{{ item.title ? item.name : '编辑' }}</small>
      </button>
    </div>
    <div v-if="!filtered.length" class="empty">没有匹配的图标<button @click="query = ''">清除筛选</button></div>
  </section>
  <Sheet v-if="draft" :title="original ? '编辑图标' : '添加图标'" :busy="busy" @close="draft = undefined">
    <label class="field">名称<input v-model="draft.name" autofocus></label>
    <label class="field">SVG 源码<textarea v-model="draft.svg" placeholder="粘贴带 viewBox 的 SVG" rows="6" spellcheck="false"/></label>
    <span v-if="preview.ok" class="mark__svg" v-html="preview.svg"/>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template #footer>
      <button v-if="original" :disabled="busy" class="bare danger" @click="deleting ? persist(true) : deleting = true">{{ deleting ? '确认删除' : '删除' }}</button>
      <button class="primary" :disabled="busy" @click="persist()">保存图标</button>
    </template>
  </Sheet>
</template>
