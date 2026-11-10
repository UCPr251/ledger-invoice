import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Category } from "../../src/domain/model.ts"
import { rollupExpenseFen } from "../../src/domain/bills/rollup.ts"

const tree: Category[] = [
  { id: "meal", parentId: null, name: "餐饮", icon: "meal", matchPattern: "", sort: 0 },
  { id: "breakfast", parentId: "meal", name: "早餐", icon: "meal", matchPattern: "", sort: 0 },
  { id: "lunch", parentId: "meal", name: "午餐", icon: "meal", matchPattern: "", sort: 1 },
  { id: "travel", parentId: null, name: "出行", icon: "travel", matchPattern: "", sort: 1 },
]

describe("rollupExpenseFen", () => {
  it("rolls parent self plus two children", () => {
    const self = new Map<string, number>([
      ["meal", 100],
      ["breakfast", 200],
      ["lunch", 300],
    ])
    const rolled = rollupExpenseFen(tree, self)
    assert.equal(rolled.get("meal"), 600)
    assert.equal(rolled.get("breakfast"), 200)
    assert.equal(rolled.get("lunch"), 300)
  })

  it("does not mix sibling branches", () => {
    const self = new Map<string, number>([
      ["breakfast", 50],
      ["travel", 80],
    ])
    const rolled = rollupExpenseFen(tree, self)
    assert.equal(rolled.get("meal"), 50)
    assert.equal(rolled.get("travel"), 80)
  })

  it("returns zero when a node has no bills", () => {
    const rolled = rollupExpenseFen(tree, new Map())
    assert.equal(rolled.get("daily"), undefined)
    assert.equal(rolled.get("meal"), 0)
    assert.equal(rolled.get("breakfast"), 0)
  })
})
