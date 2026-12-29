<script setup lang="ts">
import { computed, ref } from "vue"
import { money, useLedger } from "@/app/ledger.ts"
import type { InvoiceReview } from "@/app/invoice-review.ts"
import type { Bill } from "@/domain/model.ts"
import Glyph from "./Glyph.vue"

const props = defineProps<{
  review: InvoiceReview
  date: string
  matchedBy?: "file" | "number"
  openBill?: boolean
  locked?: boolean
}>()
const l = useLedger()
const expanded = ref(false)
const linked = computed(() => {
  const {linked, similarLinked} = props.review
  return similarLinked ? [similarLinked, ...linked.filter(b => b.id !== similarLinked.id)] : linked
})
function describe(b: Bill) {
  return [l.categoryMap.get(b.categoryId)?.name, b.remark, l.features.trips && l.tripMap.get(b.tripId || "")?.name]
    .filter(Boolean).join(" · ")
}
</script>

<template>
  <div v-if="matchedBy || review.repeatOf" class="duplicate-alert" role="status">
    <div class="risk-head">
      <Glyph name="alert"/>
      <b v-if="matchedBy">重复发票 · {{ linked.length ? "已入账" : "原件已保存" }}</b>
      <b v-else>本批重复发票</b>
      <span v-if="matchedBy">{{ matchedBy === "file" ? "文件相同" : "发票号码相同" }}</span>
    </div>
    <p v-if="review.similarLinked">已有相似账单，{{ review.similarLinked.date === date ? "日期、金额相同" : "金额和类别相同，日期相差一天" }}。</p>
    <p v-if="review.repeatOf">与第 {{ review.repeatOf }} 份是同一张发票。<template v-if="review.similarRepeat && !review.similarLinked">两笔账单相似，{{ review.similarRepeat === "sameDay" ? "日期、金额相同" : "金额和类别相同，日期相差一天" }}。</template></p>
    <div v-for="b in expanded ? linked : linked.slice(0,1)" :key="b.id" class="risk-bill">
      <div class="grow">
        <strong>{{ b.date }} · {{ b.type === 'expense' ? '支出' : '收入' }} {{ money(b.amountFen) }}</strong>
        <small v-if="describe(b)" :title="describe(b)">{{ describe(b) }}</small>
      </div>
      <button v-if="openBill" type="button" class="link" @click="l.edit(b)">查看账单<Glyph name="right"/></button>
    </div>
    <button v-if="linked.length>1" type="button" class="link" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? "收起" : "查看全部 " + linked.length + " 笔" }}
    </button>
    <p v-if="locked">发票已到账或已纳入报销单，不能再关联账单。</p>
  </div>
  <div v-if="review.similar.length || review.similarTo" class="warn similar-tip" role="status">
    <b v-if="review.similar.length">{{ matchedBy ? "另有" : "发现" }} {{ review.similar.length }} 笔相似账单</b>
    <p v-for="b in review.similar.slice(0,3)" :key="b.id">{{ b.date }} · {{ money(b.amountFen) }} · {{ b.remark || l.categoryMap.get(b.categoryId)?.name || "未分类" }}</p>
    <p v-if="review.similarTo">与本批第 {{ review.similarTo }} 份账单相似，请核对。</p>
  </div>
</template>
