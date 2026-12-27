<script setup lang="ts">
import { nextTick, onMounted, ref, shallowRef } from "vue"
import { message } from "@/app/ledger.ts"
import type { Book, BookLibrary } from "@/storage/books.ts"
import Sheet from "./Sheet.vue"
import Glyph from "./Glyph.vue"

const props = defineProps<{ library: BookLibrary, active: string, initial: Book[] }>()
const emit = defineEmits<{ select: [id:string, books:Book[]], updated: [books:Book[]], close: [] }>()
const books = shallowRef(props.initial)
const input = ref<HTMLInputElement>()
const removing = ref<Book>()
const draft = ref<{id:string, name:string}>()
const busy = ref(true), error = ref("")
onMounted(async () => {
  try {
    books.value = await props.library.list()
    if (books.value.some(b => b.id === props.active)) emit("updated",books.value)
    else emit("select",books.value[0].id,books.value)
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
})
async function edit(book?: Book) {
  draft.value = book ? {...book} : {id:"", name:""}
  error.value = ""
  await nextTick()
  input.value?.focus()
}
async function save() {
  if (!draft.value || busy.value) return
  busy.value = true
  error.value = ""
  const {id,name} = draft.value
  try {
    const result = id ? await props.library.rename(id,name) : await props.library.create(name)
    if (id) {
      books.value = result.books
      emit("updated",books.value)
      draft.value = undefined
    } else emit("select",result.changed.id,result.books)
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
async function remove() {
  if (!removing.value || busy.value) return
  busy.value = true
  error.value = ""
  try {
    books.value = await props.library.deleteBook(removing.value)
    removing.value = undefined
    if (!books.value.some(b => b.id === props.active)) emit("select",books.value[0].id,books.value)
    else emit("updated",books.value)
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <Sheet :title="removing ? '删除账本' : draft ? draft.id ? '重命名账本' : '新建账本' : '切换账本'" :busy="busy" @close="emit('close')">
    <div v-if="removing" class="error">
      确认永久删除「{{ removing.name }}」？其中的账单、发票原件和设置会一起删除，并同步到其他设备。此操作无法撤销。
    </div>
    <template v-else-if="draft">
      <label class="field">账本名称<input ref="input" v-model="draft.name" placeholder="例如，工作差旅、日常生活"
        maxlength="32" autocomplete="off" @keydown.enter.prevent="!$event.isComposing && save()"></label>
      <small>{{ draft.id ? '改名后原有账单和发票保持不变。' : '新账本从空白开始，使用内置类别和默认规则。账单、发票、预算和各项设置独立保存。' }}</small>
    </template>
    <template v-else>
      <small>选择要打开的账本。本设备会记住上次选择。</small>
      <div class="book-list">
        <div v-for="(item,i) in books" :key="item.id" class="book-item" :class="{selected: item.id === active}">
          <button class="book-choice" :aria-current="item.id === active ? 'true' : undefined" :disabled="busy"
            @click="emit('select',item.id,books)">
            <span class="book-symbol" :data-tone="i % 4"><Glyph name="book"/></span>
            <b class="grow">{{ item.name }}</b>
            <span v-if="item.id === active" class="current-book"><Glyph name="check"/>当前</span>
          </button>
          <button class="square bare" :disabled="busy" :aria-label="'重命名'+item.name" @click="edit(item)"><Glyph name="edit"/></button>
          <button class="square bare danger" :disabled="busy || books.length <= 1"
            :title="books.length <= 1 ? '至少保留一个账本' : '删除账本'" :aria-label="'删除'+item.name"
            @click="removing = item; error = ''"><Glyph name="trash"/></button>
        </div>
      </div>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template #footer>
      <template v-if="removing">
        <button :disabled="busy" @click="removing = undefined; error = ''">取消</button>
        <button class="danger" :disabled="busy" @click="remove">确认删除账本</button>
      </template>
      <template v-else-if="draft">
        <button :disabled="busy" @click="draft = undefined; error = ''">返回</button>
        <button class="primary" :disabled="busy || !draft.name.trim()" @click="save">{{ draft.id ? '保存名称' : '创建并切换' }}</button>
      </template>
      <button v-else class="primary book-add" :disabled="busy" @click="edit()"><Glyph name="plus"/>新建账本</button>
    </template>
  </Sheet>
</template>
