<script setup lang="ts">
import { ref, shallowRef } from "vue"
import { localToday } from "@/domain/bills/dates.ts"
import { message, useLedger } from "@/app/ledger.ts"
import { unzipLibrary, zipLibrary, type BackupEntry } from "@/domain/invoices/export-pack.ts"
import Sheet from "@/components/Sheet.vue"
import Glyph from "@/components/Glyph.vue"
import { validateBackup } from "@/storage/backup.ts"

const l = useLedger()
const input = ref<HTMLInputElement>()
const backup = shallowRef<BackupEntry[]>()
const name = ref(""), busy = ref(false), error = ref("")
async function download() {
  busy.value = true
  error.value = ""
  try {
    const entries = await l.repo.readLibraryEntries()
    validateBackup(entries)
    const safeName = l.bookName.replace(/[\\/:*?"<>|]/g,"_")
    await l.download(zipLibrary(entries), "ledger-backup-" + safeName + "-" + localToday() + ".zip","application/zip")
    l.notify("已生成整库备份")
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
async function open(event: Event) {
  const el = event.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ""
  if (!file) return
  busy.value = true
  error.value = ""
  try {
    name.value = file.name
    const entries = unzipLibrary(new Uint8Array(await file.arrayBuffer()))
    validateBackup(entries)
    backup.value = entries
  } catch (e) { error.value = "无法读取备份，" + message(e) }
  finally { busy.value = false }
}
async function restore() {
  if (!backup.value || busy.value) return
  busy.value = true
  try {
    await l.repo.restoreLibrary(backup.value)
    backup.value = undefined
    await l.refresh()
    l.notify("整库恢复完成")
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <section class="card stack">
    <h2>整库备份</h2>
    <p>「{{ l.bookName }}」有 {{ l.bills.length }} 笔账单、{{ l.invoices.length }} 张发票。仅备份本账本的全部收支、报销状态、发票原件、预算、类别、图标和规则。</p>
    <div><button class="primary" :disabled="busy" @click="download"><Glyph name="export"/>导出备份 ZIP</button></div>
  </section>
  <section class="card stack">
    <h2>整库恢复</h2>
    <p>恢复仅替换「{{ l.bookName }}」的数据。建议先导出一份备份，并等待其他设备同步完成。</p>
    <input ref="input" type="file" hidden accept=".zip,application/zip" @change="open">
    <div><button :disabled="busy" @click="input?.click()">选择备份</button></div>
  </section>
  <p v-if="!backup && error" role="alert" class="error">{{ error }}</p>
  <Sheet v-if="backup" title="确认替换当前账本？" :busy="busy" @close="backup = undefined">
    <strong>{{ name }}</strong>
    <p class="warn">将 {{ backup.length }} 个文件恢复到「{{ l.bookName }}」。此账本中未包含在备份里的数据和发票原件将被删除，其他账本不受影响。</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template #footer>
      <button :disabled="busy" @click="backup = undefined">取消</button>
      <button class="danger" :disabled="busy" @click="restore">{{ busy ? '正在恢复…' : '确认整库恢复' }}</button>
    </template>
  </Sheet>
</template>
