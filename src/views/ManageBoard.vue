<script setup lang="ts">
import { ref, watch } from "vue"
import FeatureBoard from "./FeatureBoard.vue"
import CategoryBoard from "./CategoryBoard.vue"
import IconLibrary from "./IconLibrary.vue"
import TryMatch from "./TryMatch.vue"
import DataBoard from "./DataBoard.vue"
import Glyph from "@/components/Glyph.vue"
import { useLedger } from "@/app/ledger.ts"
const l = useLedger()
const tabs = { features: "功能", categories: "类别", rules: "识别规则", icons: "图标库", data: "数据" }
const tab = ref<keyof typeof tabs>("features")
watch(() => l.features.invoices, enabled => {
  if (!enabled && tab.value === "rules") tab.value = "features"
})
</script>
<template>
  <header class="line page-heading management">
    <h1>账本管理</h1>
    <div class="switches settings-tabs" role="group" aria-label="管理项目">
      <button v-for="(label, key) in tabs" :key="key" :disabled="key === 'rules' && !l.features.invoices"
        :aria-pressed="tab === key" @click="tab = key">{{ label }}</button>
    </div>
    <button class="bare" @click="l.refresh().then(() => !l.error && l.notify('已重新读取账本'))"><Glyph name="refresh"/>刷新数据</button>
  </header>
  <FeatureBoard v-if="tab === 'features'"/>
  <CategoryBoard v-else-if="tab === 'categories'"/>
  <TryMatch v-else-if="tab === 'rules'"/>
  <IconLibrary v-else-if="tab === 'icons'"/>
  <DataBoard v-else/>
</template>
