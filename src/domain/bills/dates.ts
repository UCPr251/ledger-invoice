/** 本地日历的今天，格式 YYYY-MM-DD */
export function localToday(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** 本地日历的当前月，格式 YYYY-MM */
export function currentMonthKey(): string {
  return localToday().slice(0, 7)
}

/** 日历月份平移，不受当前日期（如 31 日）影响，越出可显示的四位年份则停在原月 */
export function shiftMonth(key: string, offset: number) {
  const [year, month] = key.split("-").map(Number)
  const date = new Date(year, month - 1 + offset, 1)
  if (date.getFullYear() < 1000 || date.getFullYear() > 9999) return key
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0")
}

/** 自然月闭区间的起止日期 */
export function monthRange(monthKey: string): { from: string, to: string } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey)
  if (!match) throw new Error("月份必须是 YYYY-MM")
  const year = Number(match[1])
  const month = Number(match[2])
  const last = new Date(year, month, 0).getDate()
  const day = String(last).padStart(2, "0")
  return { from: `${match[1]}-${match[2]}-01`, to: `${match[1]}-${match[2]}-${day}` }
}

export function validDate(date:string) {
  if (typeof date!=="string") return false
  const time = Date.parse(date + "T00:00:00Z")
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(time) && new Date(time).toISOString().startsWith(date)
}

/** 已校验的 ISO 日期加一天，不受本地时区和夏令时影响。 */
export function nextDate(day:string) {
  return new Date(Date.parse(day)+86400000).toISOString().slice(0,10)
}
