import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ref } from "vue"
import { useRecordFilters } from "../../src/app/record-filters.ts"
import { defaults } from "../../src/domain/model.ts"

describe("跨页面筛选", () => {
  const routes = new Set(["trip"])
  const categories = [{ id: "meal" }]

  it("同步关闭待补票匹配后取消隐藏的筛选，保留有效条件", () => {
    const { fields: f, reconcile } = useRecordFilters(ref("2024-02"))
    f.resetFilters(true, "draft", "trip")
    Object.assign(f.billFilter, { category: "meal", exact: true, type: "expense", invoice: "missing" })
    f.showMissing.value = true
    reconcile({ ...defaults, matching: false }, routes, categories)
    assert.deepEqual(f.period.value, { from: "2024-02-01", to: "2024-02-29" })
    assert.equal(f.tripId.value, "trip")
    assert.equal(f.status.value, "draft")
    assert.equal(f.showMissing.value, false)
    assert.deepEqual(f.billFilter, { category: "meal", exact: true, type: "expense", invoice: "" })
  })

  it("发票总开关关闭时清除票据和报销进度限制，删除行程和类别后取消对应筛选", () => {
    const { fields: f, reconcile } = useRecordFilters(ref("2026-12"))
    f.resetFilters(false, "submitted", "trip")
    Object.assign(f.billFilter, { category: "meal", exact: true, invoice: "yes" })
    reconcile({ ...defaults, matching: false }, routes, categories)
    assert.equal(f.billFilter.invoice, "yes")
    reconcile({ ...defaults, invoices: false }, new Set(), [])
    assert.equal(f.status.value, "all")
    assert.equal(f.tripId.value, "")
    assert.deepEqual(f.billFilter, { category: "", exact: false, type: "", invoice: "" })
  })

  it("未分类图例仍可精确筛选，重置不切换发票页签", () => {
    const { fields: f, reconcile } = useRecordFilters(ref("2026-12"))
    f.billFilter.exact = true
    reconcile(defaults, routes, categories)
    assert.equal(f.billFilter.exact, true)
    f.showMissing.value = true
    f.resetFilters()
    assert.equal(f.billFilter.exact, false)
    assert.equal(f.showMissing.value, true)
  })
})
