<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue"
import type { InvoiceMeta } from "@/domain/model.ts"
import { invoiceBytes } from "@/services/invoice-flow.ts"
import { openPdf } from "@/domain/invoices/pdf-text.ts"
import { message, useLedger } from "@/app/ledger.ts"
import Glyph from "./Glyph.vue"
import InvoiceClaimLink from "./InvoiceClaimLink.vue"
import Sheet from "./Sheet.vue"

const { file, source, attachment, registeredId } = defineProps<{ attachment?:boolean, registeredId?:string, source?: File, file: Pick<InvoiceMeta,"id"|"fileName"|"mime"> }>()
const emit = defineEmits<{ close: [] }>()
const l = useLedger()
const canvas = ref<HTMLCanvasElement>()
const image = ref(""), error = ref(""), loading = ref(true), zoom = ref(false)
const page = ref(1), pages = ref(0), ready = ref(false)
let task: ReturnType<typeof openPdf> | undefined
let bytes: Uint8Array | null
let closed = false
async function render(n: number) {
  loading.value = true
  error.value = ""
  try {
    const doc = await task!.promise
    pages.value = doc.numPages
    const sheet = await doc.getPage(n)
    if (closed || !canvas.value) return
    const natural = sheet.getViewport({scale:1})
    const scale = Math.min(2400 / natural.width, 3200 / natural.height)
    const viewport = sheet.getViewport({scale})
    const target = canvas.value
    target.width = Math.ceil(viewport.width)
    target.height = Math.ceil(viewport.height)
    await sheet.render({canvas:target, viewport}).promise
    page.value = n
    sheet.cleanup()
  } catch { error.value = "此 PDF 无法预览，可保存原件后查看。" }
  finally { loading.value = false }
}
onMounted(async () => {
  try {
    bytes = source ? new Uint8Array(await source.arrayBuffer()) : attachment ? await l.repo.readAttachment(file.id) : await invoiceBytes(l.repo,file)
    if (closed) return
    if (!bytes?.length) throw new Error("未找到原件，请检查工作空间同步")
    ready.value = true
    if (file.mime === "application/pdf") {
      task = openPdf(bytes)
      await render(1)
    } else if (["image/jpeg","image/png","image/webp"].includes(file.mime)) {
      image.value = URL.createObjectURL(new Blob([bytes.slice()], {type:file.mime}))
    }
  } catch (e) { error.value = message(e) }
  finally { loading.value = false }
})
async function download() {
  if (!bytes) return
  const name = file.fileName.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").replace(/^\.+/,"")
  try { await l.download(bytes,name || "invoice",file.mime) }
  catch (e) { error.value = message(e) }
}
onBeforeUnmount(() => {
  closed = true
  if (image.value) URL.revokeObjectURL(image.value)
  void task?.destroy()
})
</script>
<template>
  <Sheet class="invoice-preview" :title="attachment ? '账单附件' : '发票原件'" @close="emit('close')">
    <small>{{ file.fileName }}</small>
    <InvoiceClaimLink v-if="!attachment" :id="registeredId || file.id" @open="emit('close')"/>
    <p v-if="loading" role="status">正在加载文件…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-show="!loading && !error" class="preview-frame" :class="{zoom}">
      <img v-if="image" :src="image" alt="发票原件" @error="error = '图片无法预览'">
      <canvas v-else-if="file.mime==='application/pdf'" ref="canvas" aria-label="PDF 预览"/>
      <p v-else>该文件可保存到本地后打开。</p>
    </div>
    <template #footer>
      <div v-if="pages > 1" class="preview-page">
        <button class="square" aria-label="上一页" :disabled="loading || page === 1" @click="render(page-1)"><Glyph name="left"/></button>
        <small>{{ page }}/{{ pages }}</small>
        <button class="square" aria-label="下一页" :disabled="loading || page === pages" @click="render(page+1)"><Glyph name="right"/></button>
      </div>
      <button v-if="!error && (image || file.mime==='application/pdf')" :disabled="loading" @click="zoom = !zoom">{{ zoom ? "适宽" : "放大" }}</button>
      <button class="primary" :disabled="!ready" @click="download">保存原件</button>
    </template>
  </Sheet>
</template>
