<script setup lang="ts">
import {computed} from "vue"
import {money,useLedger} from "@/app/ledger.ts"
import {stages} from "@/domain/bills/workflow.ts"
import Glyph from "./Glyph.vue"

const props=defineProps<{id:string,bare?:boolean,hideStage?:boolean}>()
const emit=defineEmits<{open:[]}>()
const l=useLedger()
const claim=computed(()=>l.claiming ? (props.bare ? l.expenseClaims : l.claimMap).get(props.id) : undefined)
// 有未保存的账单或报销单时保留草稿，直接在原处展示关联信息。
const canOpen=computed(()=>!l.peekClaimId && !l.batchFiles && !l.claimEditor && (!!l.editor || l.claimId!==claim.value?.id))
function open() {
  if (!canOpen.value || !claim.value) return
  l.showClaim(claim.value.id)
  emit("open")
}
</script>
<template>
  <component :is="canOpen?'button':'div'" v-if="claim" class="invoice-claim" @click="open">
    <Glyph name="claims"/>
    <span class="grow">关联报销单 · <b>{{claim.name}}</b>
      <small v-if="!canOpen">申请 {{money(claim.requestedFen)}}{{claim.paidOn?' · '+claim.paidOn+' 到账':''}}</small>
    </span>
    <span v-if="!hideStage" class="tag" :data-stage="claim.state">{{stages[claim.state]}}</span>
    <Glyph v-if="canOpen" name="right"/>
  </component>
</template>
