<script setup lang="ts">
import { ref } from "vue"
import FeatureBoard from "./FeatureBoard.vue"
import CategoryBoard from "./CategoryBoard.vue"
import IconLibrary from "./IconLibrary.vue"
import TryMatch from "./TryMatch.vue"
import DataBoard from "./DataBoard.vue"
import Glyph from "@/components/Glyph.vue"
import { useLedger } from "@/app/ledger.ts"
const l = useLedger()
const tabs = ["功能","类别","识别规则","图标库","数据"]
const tab = ref(0)
</script>
<template>
  <div class="line"><h1>账本管理</h1><button class="bare" @click="l.refresh().then(() => !l.error && l.notify('已重新读取账本'))"><Glyph name="refresh"/>刷新数据</button></div>
  <div class="switches settings-tabs"><button v-for="(s,i) in tabs" :key="s" :disabled="i===2 && !l.features.invoices" :aria-pressed="tab === i" @click="tab = i">{{ s }}</button></div>
  <FeatureBoard v-if="tab===0"/>
  <CategoryBoard v-else-if="tab===1"/>
  <TryMatch v-else-if="tab===2 && l.features.invoices"/>
  <IconLibrary v-else-if="tab===3"/>
  <DataBoard v-else/>
</template>
