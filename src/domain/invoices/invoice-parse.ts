import { MoneyError, parseYuanToFen } from "../money/money.ts"

export interface ParsedInvoice {
  invoiceNumber: string
  issueDate: string
  totalFen: number | null
}

export interface InvoiceSplitLine {
  date: string
  remark: string
  amountFen: number | null
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/**
 * 从 PDF 全文识别发票号码、开票日期与价税合计小写
 * 不认出的字段留空，totalFen 为 null 表示没抽到合法金额
 */
export function parseInvoiceText(text: string): ParsedInvoice {
  const norm = normalizeText(text)
  let invoiceNumber = ""
  const labeled = /发票号码[：:\s]*(\d{8,})/.exec(norm)
  if (labeled) invoiceNumber = labeled[1]
  else {
    const digits = norm.match(/\d{18,22}/g)
    if (digits && digits.length > 0) invoiceNumber = digits[0]
  }
  let issueDate = ""
  const dated = /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(norm)
  if (dated) {
    issueDate = `${dated[1]}-${dated[2].padStart(2, "0")}-${dated[3].padStart(2, "0")}`
  }
  let totalFen: number | null = null
  const totalMatch = /价税合计[^¥]*¥\s*(\d+\.\d{2})/.exec(norm)
    ?? /（小写）[^¥]*¥\s*(\d+\.\d{2})/.exec(norm)
  if (totalMatch) {
    try {
      totalFen = parseYuanToFen(totalMatch[1])
    } catch (caught) {
      if (!(caught instanceof MoneyError)) throw caught
    }
  }
  return { invoiceNumber, issueDate, totalFen }
}

interface TravelLeg {
  date: string
  remark: string
}

function travelLegs(text: string): TravelLeg[] {
  const norm = normalizeText(text)
  const fee = norm.indexOf("费")
  const slice = fee >= 0 ? norm.slice(fee) : norm
  const legs: TravelLeg[] = []
  const row = /(\d{4}-\d{2}-\d{2})\s+([^0-9*]+?)\s+([^0-9]+?)\s+无\s+其他/g
  let match: RegExpExecArray | null
  while ((match = row.exec(slice)) !== null) {
    const from = match[2].trim()
    const to = match[3].trim()
    legs.push({ date: match[1], remark: from && to ? `${from} → ${to}` : from || to })
  }
  return legs
}

function productLineCount(text: string): number {
  const norm = normalizeText(text)
  return (norm.match(/\*[^*]+\*[^¥]*?\d+\.\d{2}\s+\d+%/g) ?? []).length
}

/**
 * 按票面明细拆成多行草稿
 * 多段旅客运输只保留日期与备注，不写分段金额
 * 只有一条货物明细且没有多段行程时不拆多行
 */
export function splitInvoiceLines(text: string, totalFen: number): InvoiceSplitLine[] {
  const legs = travelLegs(text)
  if (legs.length > 1) {
    return legs.map((leg) => ({
      date: leg.date,
      remark: leg.remark,
      amountFen: null,
    }))
  }
  const lines = productLineCount(text)
  if (lines > 1) {
    const norm = normalizeText(text)
    const chunks: InvoiceSplitLine[] = []
    const row = /\*([^*]+)\*[^¥]*?(\d+\.\d{2})\s+\d+%/g
    let match: RegExpExecArray | null
    while ((match = row.exec(norm)) !== null) {
      try {
        chunks.push({
          date: "",
          remark: match[1].trim(),
          amountFen: parseYuanToFen(match[2]),
        })
      } catch (caught) {
        if (!(caught instanceof MoneyError)) throw caught
        chunks.push({
          date: "",
          remark: match[1].trim(),
          amountFen: null,
        })
      }
    }
    if (chunks.length > 1) return chunks
  }
  return [{ date: "", remark: "", amountFen: totalFen }]
}
