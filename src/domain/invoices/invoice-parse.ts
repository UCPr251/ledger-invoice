import { addFen, MoneyError, parseYuanToFen } from "../money/money.ts"
import type { InvoiceDatePreference } from "../model.ts"

export interface InvoiceActivity {
  date: string
  label: string
  lastDate?: string
}

export interface ParsedInvoice {
  invoiceNumber: string
  issueDate: string
  totalFen: number | null
  activity?: InvoiceActivity
  railFare?: boolean
  multiple?: boolean
}

export interface InvoiceSplitLine {
  date: string
  remark: string
  amountFen: number | null
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

function calendarDate(match: RegExpMatchArray | null) {
  if (!match) return ""
  const date = [match[1], match[2].padStart(2,"0"), match[3].padStart(2,"0")].join("-")
  const time = new Date(date + "T00:00:00Z")
  return Number.isFinite(time.getTime()) && time.toISOString().startsWith(date) ? date : ""
}

/** 支付凭据优先于服务日期。只在客运表格中读取无标签的逐段行程日期。 */
function findActivity(norm: string, compact: string): InvoiceActivity | undefined {
  const fields = [
    ["支付|付款|收款|实付|扣款", "支付日"], ["缴费|交费|充值", "缴费日"],
    ["交易", "交易日"], ["消费|发生|用餐", "消费日"], ["乘车|出行|上车", "出行日"],
    ["乘机|起飞", "乘机日"], ["寄件|收寄|揽收", "寄件日"], ["入住", "入住日"],
  ]
  for (const [field, label] of fields) {
    const regex = new RegExp("(?:" + field + ")(?:成功)?(?:日期|时间|日)[：:]?(\\d{4})[年./-](\\d{1,2})[月./-](\\d{1,2})")
    const date = calendarDate(regex.exec(compact))
    if (date) return { date, label }
  }
  if (compact.includes("铁路电子客票")) {
    // PDF 文本层有时将客票标题插在乘车日期与发车时刻之间。先排除明确标注的开票日期。
    const boarding = compact.replace(/电子发票[（(]铁路电子客票[）)]/g, "")
      .replace(/开票日期[：:]?\d{4}年\d{1,2}月\d{1,2}日/g, " ")
    const date = calendarDate(/(\d{4})年(\d{1,2})月(\d{1,2})日\d{1,2}[:：]\d{2}开/.exec(boarding))
    if (date) return { date, label: "乘车日" }
  }
  if (compact.includes("出行日期") && /旅客运输|交通运输|客运服务/.test(compact)) {
    const dates = [...norm.matchAll(/(?:^|\s)(\d{4})-(\d{2})-(\d{2})(?=\s|$)/g)]
      .filter(m => !/开\s*票\s*日\s*期\s*[:：]?\s*$/.test(norm.slice(0, m.index)))
      .map(calendarDate).filter(Boolean).sort()
    const date = dates[0], lastDate = dates.at(-1)
    if (date) return date === lastDate ? {date, label:"出行日"} : {date, label:"最早出行日", lastDate}
  }
}

export function preferredInvoiceDate(parsed: ParsedInvoice, preference: InvoiceDatePreference) {
  const actual = parsed.activity?.date ?? ""
  return preference === "issue" ? parsed.issueDate || actual : actual || parsed.issueDate
}

/**
 * 从 PDF 全文识别发票号码、开票日期与价税合计
 * 不认出的字段留空，totalFen 为 null 表示没抽到合法金额
 */
export function parseInvoiceText(text: string): ParsedInvoice {
  if (text.includes("\f")) {
    const pages = text.split("\f").map(parseInvoiceText)
    const numbers = new Set(pages.map(page => page.invoiceNumber).filter(Boolean))
    if (numbers.size > 1) {
      // 多张发票不能将第一页的号码与其他页的总额组合成一张。
      return { invoiceNumber: "", issueDate: "", totalFen: null, multiple: true }
    }
  }
  const norm = normalizeText(text)
  let invoiceNumber = ""
  const labeled = /发\s*票\s*号\s*码[：:\s]*(\d{8,})/.exec(norm)
  if (labeled) invoiceNumber = labeled[1]
  else {
    // 数电票常把字段名和对应值分开输出，避免将 18 位税号当作票号。
    invoiceNumber = /(?:^|\D)(\d{20})(?!\d)/.exec(norm)?.[1] ?? ""
  }
  const compact = norm.replace(/\s/g, "")
  const activity = findActivity(norm, compact)
  const dated = /开票日期[：:]?(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})/.exec(compact)
  const issueDate = calendarDate(dated ?? (activity && !compact.includes("开票日期")
    ? null : /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(compact)))
  const result: ParsedInvoice = { invoiceNumber, issueDate, totalFen: totalFenFromText(norm) }
  if (activity) result.activity = activity
  if (compact.includes("铁路电子客票") && compact.includes("票价") && !compact.includes("价税合计")) {
    result.railFare = true
    // 铁路电子客票的金额可能在整页文本末尾，与“票价”标签相隔很远。
    const prices = currencyAmounts(compact.replace(/(\d)[,，](?=\d{3}[.,，])/g, "$1"))
    if (prices.length === 1) result.totalFen = prices[0]
  }
  return result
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
  const compact = norm.replace(/ /g, "").replace(/(\d)[,，](?=\d{3}(?:[,.，]))/g, "$1")
  const amounts = currencyAmounts(compact)
  const capital = capitalTotalFen(compact, amounts)
  if (capital !== null) return capital
  // 没有可核对的大写金额时，只接受紧邻标签的金额。不能跨过合计栏猜测。
  const totalMatch = /[（(]小写[）)][：:]?[¥￥](\d+\.\d{2})(?![¥￥])/.exec(compact)
    ?? /价税合计[：:]?[¥￥](\d+\.\d{2})(?![¥￥])/.exec(compact)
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

/** 铁路电子客票中的站名和“站”常被拆成不同的 PDF 文本块。 */
export function invoiceRemark(text: string): string {
  const compact = text.replace(/\s+/g, "")
  if (compact.includes("铁路电子客票")) {
    const stations = compact.replace(/铁路电子客票|(?:出发|发)站[:：]?/g, " ")
    const route = /(?:^|[^\p{Script=Han}])([\p{Script=Han}·]{1,12}?站)(?:[-—→]+|[GDCZTKYS]\d{1,5}|至|到达站[:：]?|到站[:：]?)?([\p{Script=Han}·]{1,12}?站)/u.exec(stations)
    if (!route || route[1] === route[2]) return ""
    return route[1] + " → " + route[2]
  }
  const legs = travelLegs(text)
  if (legs.length) return legs.map(leg => leg.remark).join("；")
  if (compact.includes("交通运输")) {
    const note = /\d{1,2}月\d{1,2}日([^，。；;]{1,30}?)出发(?:前往|到|至)([^，。；;]{1,50})/.exec(compact)
    if (note) return note[1] + " → " + note[2]
  }
  return ""
}

function travelLegs(text: string): TravelLeg[] {
  const norm = normalizeText(text)
  const fee = norm.indexOf("费")
  const slice = fee >= 0 ? norm.slice(fee) : norm
  const legs: TravelLeg[] = []
  const row = /(\d{4}-\d{2}-\d{2})\s+(\S+)\s+(\S+)\s+\S{1,12}\s+(?:其他|出租车|网约车|小汽车|汽车|网络预约出租汽车)(?=\s|$)/g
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
    const row = /\*([^*]+)\*[^¥*]*?(\d+\.\d{2})\s+\d+(?:\.\d+)?%(?:\s+(\d+\.\d{2}))?/g
    let match: RegExpExecArray | null
    while ((match = row.exec(norm)) !== null) {
      try {
        chunks.push({
          date: "",
          remark: match[1].trim(),
          amountFen: match[3] ? addFen(parseYuanToFen(match[2]), parseYuanToFen(match[3])) : null,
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
