import { reactive, ref, type Ref } from "vue"
import { monthRange } from "../domain/bills/dates.ts"
import type { Status } from "../domain/invoices/register.ts"
import type { BillType, Category, Features } from "../domain/model.ts"

/** 账单和发票共用日期、行程与进度。图表跳转还要保留精确的类别与收支方向 */
export function useRecordFilters(month: Ref<string>) {
  const period = ref({ from: "", to: "" })
  const tripId = ref("")
  const status = ref<Status>("all")
  const showMissing = ref(false)
  const billFilter = reactive({ category: "", exact: false, type: "" as BillType | "", invoice: "" })

  function resetFilters(forMonth = false, filter: Status = "all", trip = "") {
    tripId.value = trip
    period.value = forMonth ? monthRange(month.value) : { from: "", to: "" }
    status.value = filter
    billFilter.category = billFilter.type = billFilter.invoice = ""
    billFilter.exact = false
  }

  // 同步可能移除当前选项。只清理失效条件，避免页面显示「全部」却仍在筛选
  function reconcile(flags: Features, trips: ReadonlySet<string>, categories: readonly Pick<Category, "id">[]) {
    if (!flags.trips || !trips.has(tripId.value)) tripId.value = ""
    if (!flags.invoices) {
      status.value = "all"
      billFilter.invoice = ""
    }
    if (!flags.invoices || !flags.matching) {
      showMissing.value = false
      if (billFilter.invoice === "missing") billFilter.invoice = ""
    }
    if (billFilter.category && !categories.some(c => c.id === billFilter.category)) {
      billFilter.category = ""
      billFilter.exact = false
    }
  }

  return { fields: { period, tripId, status, showMissing, billFilter, resetFilters }, reconcile }
}
