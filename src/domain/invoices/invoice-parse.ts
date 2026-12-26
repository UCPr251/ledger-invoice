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
 * 从 PDF 全文识别发票号码、开票日期与价税合计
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
  return { invoiceNumber, issueDate, totalFen: totalFenFromText(norm) }
}

const CAPITAL_DIGIT: Record<string, number> = {
  零: 0,
  壹: 1,
  贰: 2,
  叁: 3,
  肆: 4,
  伍: 5,
  陆: 6,
  柒: 7,
  捌: 8,
  玖: 9,
}

const CAPITAL_UNIT: Record<string, number> = {
  拾: 10,
  佰: 100,
  仟: 1000,
}

/**
 * 价税合计认大写，且必须和文中某个 ¥ 小写相等
 * 文本流常把不含税的合计金额、税额排在价税合计小写前面，不能取标签后第一个 ¥
 */
function totalFenFromText(norm: string): number | null {
  const compact = norm.replace(/ /g, "")
  const amounts = currencyAmounts(compact)
  const capital = capitalTotalFen(compact, amounts)
  if (capital !== null) return capital
  const totalMatch = /价税合计[^¥￥]*[¥￥](\d+\.\d{2})/.exec(compact)
    ?? /[（(]小写[）)][^¥￥]*[¥￥](\d+\.\d{2})/.exec(compact)
  if (!totalMatch) return null
  try {
    return parseYuanToFen(totalMatch[1])
  } catch (caught) {
    if (!(caught instanceof MoneyError)) throw caught
    return null
  }
}

function currencyAmounts(compact: string): number[] {
  const found: number[] = []
  const pattern = /[¥￥](\d+\.\d{2})/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(compact)) !== null) {
    try {
      found.push(parseYuanToFen(match[1]))
    } catch (caught) {
      if (!(caught instanceof MoneyError)) throw caught
    }
  }
  return found
}

function capitalTotalFen(compact: string, amounts: readonly number[]): number | null {
  const anchor = compact.indexOf("价税合计")
  if (anchor < 0) return null
  const pattern = /[零壹贰叁肆伍陆柒捌玖拾佰仟万亿]+[圆元][零壹贰叁肆伍陆柒捌玖角分整正]*/g
  let best: { fen: number, dist: number } | null = null
  let match: RegExpExecArray | null
  while ((match = pattern.exec(compact)) !== null) {
    const fen = parseChineseMoney(match[0])
    if (fen === null || !amounts.includes(fen)) continue
    const dist = Math.abs(match.index - anchor)
    if (!best || dist < best.dist) best = { fen, dist }
  }
  return best?.fen ?? null
}

function parseChineseMoney(raw: string): number | null {
  const match = /^([零壹贰叁肆伍陆柒捌玖拾佰仟万亿]+)([圆元])([零壹贰叁肆伍陆柒捌玖角分整正]*)$/.exec(raw)
  if (!match) return null
  const yuan = integerYuan(match[1])
  if (yuan === null) return null
  const fraction = fractionFen(match[3])
  if (fraction === null) return null
  if (yuan > Math.floor(Number.MAX_SAFE_INTEGER / 100)) return null
  const fen = yuan * 100 + fraction
  if (!Number.isSafeInteger(fen)) return null
  return fen
}

function integerYuan(text: string): number | null {
  if (!text.includes("亿")) return grouped(text, "万", 10_000)
  const parts = text.split("亿")
  if (parts.length !== 2) return null
  const high = parts[0] ? grouped(parts[0], "万", 10_000) : 1
  const low = parts[1] ? grouped(parts[1], "万", 10_000) : 0
  if (high === null || low === null) return null
  const value = high * 100_000_000 + low
  if (!Number.isSafeInteger(value)) return null
  return value
}

function grouped(text: string, mark: string, scale: number): number | null {
  if (!text.includes(mark)) return section(text)
  const parts = text.split(mark)
  if (parts.length !== 2) return null
  const high = parts[0] ? section(parts[0]) : 1
  const low = parts[1] ? section(parts[1]) : 0
  if (high === null || low === null) return null
  const value = high * scale + low
  if (!Number.isSafeInteger(value)) return null
  return value
}

function section(text: string): number | null {
  if (!text) return 0
  let total = 0
  let number: number | null = null
  for (const ch of text) {
    if (Object.hasOwn(CAPITAL_DIGIT, ch)) {
      number = CAPITAL_DIGIT[ch]
      continue
    }
    const unit = CAPITAL_UNIT[ch]
    if (!unit) return null
    if (number === null) {
      if (ch !== "拾") return null
      total += unit
      continue
    }
    if (number === 0) return null
    total += number * unit
    number = null
  }
  return total + (number ?? 0)
}

function fractionFen(raw: string): number | null {
  let text = raw.replace(/[整正]+$/g, "")
  if (text === "" || /^零+$/.test(text)) return 0
  let fen = 0
  if (text.includes("角")) {
    const jiao = /^零*([壹贰叁肆伍陆柒捌玖])角/.exec(text)
    if (!jiao || !Object.hasOwn(CAPITAL_DIGIT, jiao[1])) return null
    fen += CAPITAL_DIGIT[jiao[1]] * 10
    text = text.slice(jiao[0].length)
  } else if (text.startsWith("零")) {
    text = text.replace(/^零+/, "")
  }
  if (text === "" || /^零+$/.test(text)) return fen
  const fenPart = /^([壹贰叁肆伍陆柒捌玖])分$/.exec(text)
  if (!fenPart || !Object.hasOwn(CAPITAL_DIGIT, fenPart[1])) return null
  return fen + CAPITAL_DIGIT[fenPart[1]]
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
