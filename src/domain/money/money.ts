// 金额一律是非负整数分；解析、相加、展示失败都抛 MoneyError，不返回可忽略的失败值

const FEN_PER_YUAN = 100

export class MoneyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MoneyError"
  }

}

/**
 * 把元字符串换成整数分
 * 只接受字符串，去掉空白和 ￥ ¥ 后按小数点拆段逐位累加，避免 parseFloat 或 Number(小数) 再乘 100
 */
export function parseYuanToFen(raw: string): number {
  if (typeof raw !== "string") {
    throw new MoneyError("金额必须是字符串")
  }
  const cleaned = raw.replace(/[\s\u3000￥¥]/g, "")
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) {
    throw new MoneyError("金额格式非法")
  }
  const yuan = digitsToInt(match[1])
  const fraction = match[2] ?? ""
  const fractionFen = fraction.length === 0
    ? 0
    : fraction.length === 1
      ? digitsToInt(fraction) * 10
      : digitsToInt(fraction)
  if (yuan > Math.floor(Number.MAX_SAFE_INTEGER / FEN_PER_YUAN)) {
    throw new MoneyError("金额超出安全整数范围")
  }
  const fen = yuan * FEN_PER_YUAN + fractionFen
  if (!Number.isSafeInteger(fen)) {
    throw new MoneyError("金额超出安全整数范围")
  }
  return fen
}

/** 整数分相加，结果不是安全整数时拒绝 */
export function addFen(left: number, right: number): number {
  assertFen(left)
  assertFen(right)
  const sum = left + right
  if (!Number.isSafeInteger(sum)) {
    throw new MoneyError("金额相加超出安全整数范围")
  }
  return sum
}

/**
 * 用整除和余数拼出两位小数
 * 入参已是安全整数，商和余数不再走除以 100 后的 toFixed
 */
export function formatFen(fen: number): string {
  assertFen(fen)
  const yuan = Math.trunc(fen / FEN_PER_YUAN)
  const rest = fen % FEN_PER_YUAN
  return `${yuan}.${String(rest).padStart(2, "0")}`
}

export function assertFen(fen: number): void {
  if (typeof fen !== "number" || !Number.isSafeInteger(fen) || fen < 0) {
    throw new MoneyError("金额必须是非负整数分")
  }
}

function digitsToInt(digits: string): number {
  let value = 0
  for (let index = 0; index < digits.length; index += 1) {
    value = value * 10 + (digits.charCodeAt(index) - 48)
    if (!Number.isSafeInteger(value)) {
      throw new MoneyError("金额超出安全整数范围")
    }
  }
  return value
}
