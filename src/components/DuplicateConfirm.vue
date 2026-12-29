<script setup lang="ts">
import Sheet from "./Sheet.vue"

defineEmits<{back: [], confirm: []}>()
</script>

<template>
  <Sheet class="duplicate-confirm" title="核对重复发票" @close="$emit('back')">
    <slot/>
    <small>同一张发票只存一份原件，关联账单共用报销进度。每笔新增账单都会单独计入收支。</small>
    <template #footer>
      <button class="danger" @click="$emit('confirm')">仍要保存</button>
      <button class="primary" autofocus @click="$emit('back')">返回核对</button>
    </template>
  </Sheet>
</template>
