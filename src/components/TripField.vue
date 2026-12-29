<script setup lang="ts">
import { computed } from "vue"
import { useLedger } from "@/app/ledger.ts"
import { uniqueTripForDate } from "@/domain/bills/trip-days.ts"
import Glyph from "./Glyph.vue"
import LedgerSelect from "./LedgerSelect.vue"

const props = defineProps<{date: string, label?: string}>()
const tripId = defineModel<string>({required:true})
const l = useLedger()
const match = computed(() => uniqueTripForDate(l.trips, props.date, l.today))
</script>

<template>
  <div v-if="l.features.trips" class="field trip-field">
    <div class="line trip-caption">
      <span>所属行程</span>
      <button v-if="match && tripId !== match.id" type="button" class="trip-fill"
        :title="l.tripOptions[match.id]" @click="tripId = match.id">
        <Glyph name="trips"/><span>{{ tripId ? '改为' : '填入' }} {{ match.name }}</span>
      </button>
    </div>
    <LedgerSelect v-model="tripId" :label="label || '所属行程'" placeholder="不关联行程" :options="l.tripOptions"/>
  </div>
</template>
