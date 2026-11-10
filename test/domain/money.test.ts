import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  addFen,
  formatFen,
  MoneyError,
  parseYuanToFen,
} from "../../src/domain/money/money.ts"

describe("parseYuanToFen", () => {
  it("parses a non-negative yuan string into integer fen", () => {
    assert.equal(parseYuanToFen("30.10"), 3010)
    assert.equal(parseYuanToFen("0.1"), 10)
    assert.equal(parseYuanToFen("30"), 3000)
    assert.equal(parseYuanToFen(" ￥30.10 "), 3010)
    assert.equal(parseYuanToFen("¥0.10"), 10)
  })

  it("rejects three decimal places, negatives, empty text and illegal characters", () => {
    for (const raw of ["1.234", "30.100", "-1", "-0.01", "", "   ", "￥", "12a", "1.2.3", "+30", ".5"]) {
      assert.throws(() => parseYuanToFen(raw), MoneyError, raw)
    }
  })
})

describe("addFen", () => {
  it("adds 0.10 and 0.20 into 0.30", () => {
    const sum = addFen(parseYuanToFen("0.10"), parseYuanToFen("0.20"))
    assert.equal(sum, 30)
    assert.equal(formatFen(sum), "0.30")
  })

  it("rejects a sum that is not a safe integer", () => {
    assert.throws(() => addFen(Number.MAX_SAFE_INTEGER, 1), MoneyError)
  })
})

describe("formatFen", () => {
  it("always shows two decimal places", () => {
    assert.equal(formatFen(0), "0.00")
    assert.equal(formatFen(10), "0.10")
    assert.equal(formatFen(3010), "30.10")
    assert.equal(formatFen(parseYuanToFen("0.1")), "0.10")
  })
})
