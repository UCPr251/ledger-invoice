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

const SERVICE_PDF = "test/fixtures/service.pdf"

describe("invoice text parser", () => {
  it("reads totals from body text not file names", () => {
    const parsed = parseInvoiceText("价税合计（大写）（小写） ¥ 12.34 发票号码：12345678901234567890 2026年01月02日")
    assert.equal(parsed.totalFen, parseYuanToFen("12.34"))
    assert.equal(parsed.invoiceNumber, "12345678901234567890")
    assert.equal(parsed.issueDate, "2026-01-02")
  })

  it("uses the tax-included total when the pretax sum appears first", () => {
    const text = "价税合计（大写） （小写） 合 计 ¥ 69.31 ¥ 0.69 柒拾圆整 ¥ 70.00"
    assert.equal(parseInvoiceText(text).totalFen, 7000)
  })

  it("reads uppercase jiao and fen that match the small-case total", () => {
    assert.equal(
      parseInvoiceText("合 计 ¥ 29.22 ¥ 0.88 价税合计（大写） 叁拾圆零壹角整 （小写） ¥ 30.10").totalFen,
      3010,
    )
    assert.equal(
      parseInvoiceText("合 计 ¥ 23.58 ¥ 1.42 价税合计（大写） 贰拾伍圆整 （小写） ¥ 25.00").totalFen,
      2500,
    )
    assert.equal(
      parseInvoiceText("价税合计（大写） 壹佰贰拾叁圆肆角伍分 （小写） ¥ 123.45").totalFen,
      12345,
    )
    assert.equal(
      parseInvoiceText("价税合计（大写） 壹万零壹佰圆整 （小写） ¥ 10100.00").totalFen,
      1_010_000,
    )
  })

  it("keeps the first small-case total when uppercase does not match any amount", () => {
    const parsed = parseInvoiceText("价税合计（小写） ¥ 12.34 壹圆整")
    assert.equal(parsed.totalFen, parseYuanToFen("12.34"))
  })

  it("parses a service invoice as 80.00 when the file exists", async () => {
    if (!existsSync(SERVICE_PDF)) return
    const text = await pdfText(SERVICE_PDF)
    assert.equal(parseInvoiceText(text).totalFen, 8000)
  })
})
