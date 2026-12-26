<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue"
import App from "@/App.vue"
import BookPicker from "@/components/BookPicker.vue"
import { DEFAULT_BOOK, type Book, type BookLibrary } from "@/storage/books.ts"
import { message, type SaveFile } from "./ledger.ts"

const props = defineProps<{ mobile: boolean, library: BookLibrary, saveFile?: SaveFile }>()
const app = ref<{ refresh: () => void }>()
const books = shallowRef<Book[]>([])
const active = ref("")
const picking = ref(false)
const failure = ref("")
const book = computed(() => books.value.find(item => item.id === active.value))
const repo = computed(() => active.value ? props.library.repository(active.value) : null)
const system = (window as Window & {siyuan?: {config?: {system?: {workspaceDir?:string}}}}).siyuan?.config?.system
const key = "ledger-invoice:book:" + (system?.workspaceDir || location.pathname)
let sequence = 0

function lastBook() {
  try { return localStorage.getItem(key) } catch { return null }
}
function select(id: string, updated: Book[]) {
  ++sequence
  books.value = updated
  active.value = id
  picking.value = false
  failure.value = ""
  try { localStorage.setItem(key,id) } catch { /* 禁止本地存储时只记住当前会话。 */ }
}
async function refresh() {
  const seq = ++sequence
  try {
    const list = await props.library.list()
    if (seq !== sequence) return
    if (!active.value) {
      const previous = lastBook()
      active.value = list.find(item => item.id === previous)?.id ?? DEFAULT_BOOK
    } else if (!list.some(item => item.id === active.value)) {
      throw new Error("当前账本尚未同步，请稍后刷新")
    }
    books.value = list
    failure.value = ""
    app.value?.refresh()
  } catch (e) {
    if (seq === sequence) failure.value = message(e)
  }
}
onMounted(refresh)
defineExpose({refresh})
</script>
<template>
  <App v-if="book && repo" :key="book.id" ref="app" :repo="repo" :book-name="book.name"
    :mobile="mobile" :save-file="saveFile" @books="picking = true">
    <div v-if="failure" class="error line" role="alert">{{ failure }}<button @click="refresh">刷新目录</button></div>
    <BookPicker v-if="picking" :library="library" :active="book.id" :initial="books"
      @select="select" @close="picking = false" @updated="books = $event"/>
  </App>
  <div v-else class="ledger">
    <div v-if="failure" class="error line" role="alert">{{ failure }}<button @click="refresh">重试</button></div>
    <div v-else class="skeleton" role="status">正在打开账本…</div>
  </div>
</template>
