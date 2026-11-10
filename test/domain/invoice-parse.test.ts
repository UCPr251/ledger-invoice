import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs"
import { matchText } from "../../src/domain/categories/match.ts"
import { parseYuanToFen } from "../../src/domain/money/money.ts"
import { parseInvoiceText, splitInvoiceLines } from "../../src/domain/invoices/invoice-parse.ts"
import { sampleCategories, sampleTravelRule } from "../../src/storage/sample.ts"

const RIDE_PDF = "test/fixtures/ride.pdf"
const DELIVERY_PDF = "test/fixtures/delivery.pdf"

async function pdfText(path: string): Promise<string> {
  const data = new Uint8Array(readFileSync(path))
  const doc = await getDocument({ data, useSystemFonts: true }).promise
  const parts: string[] = []
  for (let page = 1; page <= doc.numPages; page += 1) {
    const sheet = await doc.getPage(page)
    const content = await sheet.getTextContent()
    parts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "))
  }
  return parts.join("\n")
}

describe("invoice pdf samples", () => {
  it("parses a ride invoice when the file exists", async () => {
    if (!existsSync(RIDE_PDF)) return
    const text = await pdfText(RIDE_PDF)
    const parsed = parseInvoiceText(text)
    assert.equal(parsed.totalFen, 3650)
    assert.equal(parsed.issueDate, "2026-04-03")
    assert.equal(parsed.invoiceNumber, "00000000000000000001")
    const matched = matchText(text, [sampleTravelRule()], sampleCategories())
    assert.equal(matched.categoryId, "travel")
    const lines = splitInvoiceLines(text, parsed.totalFen ?? 0)
    assert.equal(lines.length, 3)
    for (const line of lines) assert.equal(line.amountFen, null)
  })

  it("parses a delivery invoice as a single total line when the file exists", async () => {
    if (!existsSync(DELIVERY_PDF)) return
    const text = await pdfText(DELIVERY_PDF)
    const parsed = parseInvoiceText(text)
    assert.ok(parsed.totalFen !== null)
    assert.equal(parsed.issueDate, "2026-04-05")
    assert.equal(parsed.invoiceNumber, "00000000000000000002")
    const lines = splitInvoiceLines(text, parsed.totalFen ?? 0)
    assert.equal(lines.length, 1)
    assert.equal(lines[0]?.amountFen, parsed.totalFen)
  })
})

describe("invoice text parser", () => {
  it("reads totals from body text not file names", () => {
    const parsed = parseInvoiceText("价税合计（大写）（小写） ¥ 12.34 发票号码：12345678901234567890 2026年01月02日")
    assert.equal(parsed.totalFen, parseYuanToFen("12.34"))
    assert.equal(parsed.invoiceNumber, "12345678901234567890")
    assert.equal(parsed.issueDate, "2026-01-02")
  })
})
