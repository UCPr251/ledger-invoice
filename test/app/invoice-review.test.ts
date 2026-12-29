import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { billCandidate, indexReviewBills, reviewBatch, reviewBill } from "../../src/app/invoice-review.ts"
import { InvoiceMatches } from "../../src/domain/invoices/duplicates.ts"
import type { Bill } from "../../src/domain/model.ts"

const saved: Bill = {
  id:"old", date:"2026-03-18", amountFen:1234, type:"expense", categoryId:"taxi",
  categorySource:"auto", remark:"车站打车", invoiceId:"ticket",
}
const input = billCandidate("12.34", saved.date, saved.categoryId, saved.type, "new")!
const enabled = {matching:true, similar:true}
const index = indexReviewBills([saved])
const previous = {id:saved.invoiceId}
function item(index: number, first = index, checked = true) {
  return {index, group:{first}, checked, amount:"12.34", date:saved.date, type:saved.type, category:saved.categoryId}
}

describe("invoice warnings", () => {
  it("shows the existing bill once with both duplicate and similarity evidence", () => {
    const manual = reviewBill(input, index, [], enabled)
    assert.deepEqual(manual.similar, [saved])
    const attached = reviewBill(input, index, [saved], enabled)
    assert.equal(attached.similarLinked, saved)
    assert.deepEqual(attached.linked, [saved])
    assert.deepEqual(attached.similar, [])
    const again = {...item(1), group:{first:1, previous}, checked:false}
    const review = reviewBatch([again], index, enabled).get(1)!
    assert.deepEqual(review, attached)
  })

  it("keeps duplicate evidence when editing fields or disabling similarity alerts", () => {
    for (const draft of [undefined, {...input, amountFen:1235}, {...input, date:""}, {...input, type:"income" as const}]) {
      const advice = reviewBill(draft, index, [saved], enabled)
      assert.deepEqual(advice.linked, [saved])
      assert.equal(advice.similarLinked, undefined)
    }
    assert.equal(billCandidate("12.", saved.date, "taxi", "expense", "new"), undefined)
    const disabled = reviewBill(input, index, [saved], {...enabled, similar:false})
    assert.deepEqual(disabled.linked, [saved])
    assert.equal(disabled.similarLinked, undefined)
    assert.deepEqual(disabled.similar, [])
  })

  it("prioritizes exact matches across split lines, keeps independent similar bills and separates pending targets", () => {
    const adjacent = {...saved, id:"near", date:"2026-03-19"}
    const pending = {...saved, id:"pending", needsInvoice:true, invoiceId:""}
    const other = {...saved, id:"other", invoiceId:"other"}
    const data = indexReviewBills([adjacent, saved, pending, other])
    const linked = data.byInvoice.get("ticket")!
    const advice = reviewBill(input, data, linked, enabled)
    assert.equal(advice.similarLinked, saved)
    assert.deepEqual(advice.similar, [other])
    assert.deepEqual(advice.targets, [pending])
    assert.equal(reviewBill(input, data, [adjacent], enabled).similarLinked, adjacent)
    assert.equal(reviewBill({...input, categoryId:"meal"}, data, [adjacent], enabled).similarLinked, undefined)
    assert.deepEqual(reviewBill(input, data, linked, {...enabled, matching:false}).similar, [pending, other])
  })

  it("checks the same file and the same invoice number independently of filenames", () => {
    const matches = new InvoiceMatches<number>()
    const source = {contentHash:"hash", invoiceNumber:"12345678"}
    matches.add(source, 1)
    assert.equal(matches.find({...source, invoiceNumber:""}), 1)
    assert.equal(matches.find({...source, contentHash:"other"}), 1)
    assert.equal(matches.find({contentHash:"other", invoiceNumber:""}), undefined)
  })
})

describe("selected batch duplicates", () => {
  const empty = indexReviewBills([])

  it("marks a repeat even if it starts unchecked and the invoice is already in the book", () => {
    const group = {first:2, previous}
    const reviews = reviewBatch([{...item(2),group,checked:false}, {...item(4),group,checked:false}], index, enabled)
    assert.equal(reviews.get(2)?.repeatOf, undefined)
    assert.equal(reviews.get(4)?.repeatOf, 2)
    assert.equal(reviews.get(4)?.similarLinked, saved)
    assert.equal(reviews.get(4)?.similarRepeat, "sameDay")
    assert.ok(!reviews.get(4)?.needsConfirmation)
  })

  it("only deselects registered invoices and extra copies, retaining manual selections", () => {
    const rows = [
      {...item(1), group:{first:1,previous}}, item(2,2,false), item(3,2), item(4,2),
      item(5), item(6,6,false),
    ]
    const reviews = reviewBatch(rows, index, enabled)
    const duplicates = rows.filter(row => reviews.get(row.index)?.needsConfirmation)
    assert.deepEqual(duplicates.map(row => row.index), [1,4])
    for (const row of duplicates) row.checked = false
    assert.deepEqual(rows.filter(row => row.checked).map(row => row.index), [3,5])
    assert.ok(![...reviewBatch(rows, index, enabled).values()].some(r => r.needsConfirmation))
  })

  it("only warns on save about extra selected copies of a new invoice", () => {
    const rows = [item(1,1,false), item(2,1), item(3,1)]
    const result = reviewBatch(rows, empty, enabled)
    assert.equal(result.get(2)?.repeatOf, 1)
    assert.ok(!result.get(2)?.needsConfirmation)
    assert.equal(result.get(3)?.repeatOf, 2)
    assert.equal(result.get(3)?.needsConfirmation, true)
    assert.equal(result.get(3)?.similarTo, undefined)
    rows[1].checked = false
    assert.ok(!reviewBatch(rows, empty, enabled).get(3)?.needsConfirmation)
  })

  it("flags reused originals without valid amounts and with the optional similarity check off", () => {
    const rows = [{...item(1), amount:""}, item(2,1)]
    for (const similar of [true, false]) {
      const duplicate = reviewBatch(rows, empty, {...enabled, similar}).get(2)!
      assert.equal(duplicate.needsConfirmation, true)
      assert.equal(duplicate.similarRepeat, undefined)
    }
  })

  it("keeps similar entries on different invoices advisory and ignores deselected peers", () => {
    const rows = [item(1), item(2)]
    const advice = reviewBatch(rows, empty, enabled).get(2)!
    assert.equal(advice.similarTo, 1)
    assert.equal(advice.repeatOf, undefined)
    rows[0].checked = false
    assert.equal(reviewBatch(rows, empty, enabled).get(2)?.similarTo, undefined)
  })

  it("compares the original expense instead of the PDF draft when matching a pending bill", () => {
    const target = {...saved, id:"target", needsInvoice:true, invoiceId:""}
    const row = {...item(1), group:{first:1,previous}, target, amount:"200.00"}
    const advice = reviewBatch([row], indexReviewBills([saved,target]), enabled).get(1)!
    assert.equal(advice.similarLinked, saved)
    assert.deepEqual(advice.targets, [])
    assert.deepEqual(advice.similar, [])
  })
})
