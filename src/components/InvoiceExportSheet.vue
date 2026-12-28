<script setup lang="ts">
import {ref} from "vue"
import {message,useLedger} from "@/app/ledger.ts"
import {packageInvoices} from "@/domain/invoices/export-pack.ts"
import Sheet from "./Sheet.vue"

const props=defineProps<{ids:string[],filename:string,description:string}>()
const emit=defineEmits<{close:[]}>()
const l=useLedger()
const busy=ref(false), error=ref("")
async function pack(kind:"pdf"|"zip") {
  if (busy.value) return
  busy.value=true
  error.value=""
  try {
    const name=props.filename.replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_")
    const file=await packageInvoices(kind,props.ids,l.invoiceMap,meta=>
      l.repo.readInvoiceBytes(meta.id,meta.fileName,meta.mime))
    await l.download(file.bytes,name+"."+kind,file.mime)
    emit("close")
    l.notify("已生成 "+file.count+" 张发票的 "+kind.toUpperCase())
  } catch(e) {error.value=message(e)}
  finally {busy.value=false}
}
</script>
<template>
  <Sheet title="导出发票" :busy="busy" @close="emit('close')">
    <strong style="overflow-wrap:anywhere">{{description}}</strong>
    <p>PDF 按顺序合并票面，图片各占一页。ZIP 保留原件。导出后报销状态保持不变。</p>
    <p v-if="error" role="alert" class="error">{{error}}</p>
    <template #footer>
      <button :disabled="busy" @click="pack('zip')">打包 ZIP</button>
      <button class="primary" :disabled="busy" @click="pack('pdf')">合并 PDF</button>
    </template>
  </Sheet>
</template>
