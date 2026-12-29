import { PDFDocument } from "pdf-lib"
import { BookLibrary } from "../../src/storage/books.ts"
import { MemoryStorage } from "../../src/storage/memory.ts"
import { defaultAllowance, expenseLine, sumLines } from "../../src/domain/bills/allowance.ts"
import { withPeriod } from "../../src/domain/bills/claim-period.ts"
import { planAllowances } from "../../src/domain/bills/trip-days.ts"
import { draftProgress } from "../../src/domain/bills/workflow.ts"
import { sha256Hex } from "../../src/domain/invoices/hash.ts"
import { addFen } from "../../src/domain/money/money.ts"
import { defaults, type Bill, type Trip } from "../../src/domain/model.ts"

/** 演示与截图只在内存里写入虚构行程。每次刷新重新生成，可安全试用导出、补票和到账 */
export async function demoLibrary(month: string) {
  const library = new BookLibrary(new MemoryStorage())
  const work = library.repository((await library.create("工作差旅")).changed.id)
  const life = library.repository((await library.create("日常生活")).changed.id)
  await life.saveSettings({ features: { ...defaults, invoices: false, trips: false } })
  await work.saveSettings({ budgetFen: 400000 })
  const date = (day: number) => month + "-" + String(day).padStart(2, "0")
  const visit = { id: "visit", name: "客户回访", from: date(2), to: date(6), origin: "杭州", destination: "南京", note: "门店走访" }
  const survey = { id: "survey", name: "园区调研", from: date(6), to: date(9), origin: "南京", destination: "苏州", note: "" }
  const fair = { id: "fair", name: "新品巡展", from: date(15), origin: "杭州", destination: "上海", note: "展台布置与现场接待" }
  for (const trip of [visit, survey, fair]) await work.changeTrip(trip)

  const bills: Bill[] = []
  const files = new Map<string, string>()
  async function spend(day: number, trip: Trip, categoryId: string, remark: string, amountFen: number,
    options: { file?: string, bare?: boolean, missing?: boolean } = {}) {
    const name = options.file
    if (name && !files.has(name)) {
      const id = "ticket-" + (files.size + 1)
      const fileName = name + ".pdf"
      const mime = "application/pdf"
      const pdf = await PDFDocument.create()
      pdf.addPage([460, 220]).drawText("Demo document / " + id + "\nFor preview only", { x: 38, y: 148, size: 18, lineHeight: 32 })
      const bytes = await pdf.save()
      await work.saveInvoice({ id, fileName, mime, text: "", invoiceNumber: "DEMO-" + String(files.size + 1).padStart(3, "0"), contentHash: await sha256Hex(bytes) })
      await work.saveInvoiceBytes(id, fileName, mime, bytes)
      files.set(name, id)
    }
    const bill: Bill = {
      id: "bill-" + bills.length, date: date(day), type: "expense", categorySource: "manual",
      categoryId, amountFen, remark, tripId: trip.id, invoiceId: name ? files.get(name)! : "",
      ...(options.bare ? { progress: draftProgress() } : {}),
      ...(options.missing ? { needsInvoice: true } : {}),
    }
    bills.push(bill)
    await work.saveBill(bill)
    return bill
  }

  await spend(2, visit, "rail", "杭州东 → 南京南", 13650, { file: "杭州东至南京南 · 铁路客票" })
  await spend(3, visit, "hotel", "南京住宿", 53600, { file: "南京住宿费" })
  await spend(4, visit, "taxi", "会展中心 → 酒店", 2860, { file: "南京网约车" })
  await spend(5, visit, "meal", "工作午餐", 4800)
  await spend(6, survey, "rail", "南京南 → 苏州", 7850, { file: "南京南至苏州 · 铁路客票" })
  await spend(7, survey, "hotel", "园区附近住宿", 32800, { file: "苏州住宿费" })
  await spend(8, survey, "metro", "园区 → 火车站", 600, { bare: true })
  await spend(9, survey, "meal", "晚餐", 6800)
  await spend(15, fair, "rail", "杭州东 → 上海虹桥", 9700, { file: "杭州东至上海虹桥 · 铁路客票" })
  await spend(16, fair, "hotel", "展馆附近住宿", 92800, { file: "上海住宿费" })
  await spend(17, fair, "taxi", "酒店 → 展馆", 2250, { file: "网约车 · 两段行程" })
  await spend(18, fair, "taxi", "展馆 → 酒店", 1980, { file: "网约车 · 两段行程" })
  await spend(19, fair, "meal", "工作晚餐", 9500)
  await spend(20, fair, "office", "印制展板", 26800, { missing: true })
  const parcel = await spend(21, fair, "post", "寄回样品", 2850, { file: "快递服务费" })
  await spend(22, fair, "meal", "展会工作餐", 18600, { file: "展会餐饮费" })
  await spend(23, fair, "taxi", "展馆 → 仓库", 6540, { missing: true })
  await spend(24, fair, "hotel", "续住两晚", 69800, { file: "酒店住宿费" })
  await work.setProgress([parcel.invoiceId], { ...draftProgress(), state: "returned", submittedOn: date(22), note: "请补充寄件凭证" })

  // 同一天转场只算一天差补，共用一张发票的两段行程只关联一次原件
  const settled = [visit, survey].map(t => withPeriod(t, { from: t.from, to: t.to }))
  const submitted = [withPeriod(fair, { from: fair.from, to: date(18) }, date(19))]
  for (const trips of [settled, submitted]) {
    const paid = trips === settled
    const rows = bills.filter(b => trips.some(t => t.id === b.tripId && b.date <= t.period!.to))
    const invoiced = rows.filter(b => b.invoiceId)
    const lines = [
      ...rows.filter(b => b.progress).map(b => expenseLine(b, "地铁")),
      ...planAllowances(trips, defaultAllowance().rates, new Map()),
    ]
    const { allowance, total } = sumLines(lines)
    const requestedFen = invoiced.reduce((sum, b) => addFen(sum, b.amountFen), total)
    await work.changeClaim({
      id: paid ? "east" : "exhibition", name: paid ? "南京、苏州差旅费" : "新品巡展 · 第一期",
      trips, invoiceIds: [...new Set(invoiced.map(b => b.invoiceId))], lines,
      state: paid ? "paid" : "submitted", submittedOn: date(paid ? 10 : 19), paidOn: paid ? date(12) : "",
      requestedFen, paidFen: paid ? requestedFen : 0, allowancePaidFen: paid ? allowance : 0,
      recordIncome: paid, note: "",
    })
  }
  return library
}
