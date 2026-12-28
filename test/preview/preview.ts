import "@/styles/index.scss"
import { mountLedger } from "@/app/mount.ts"
import { currentMonthKey } from "@/domain/bills/dates.ts"
import { BookLibrary } from "@/storage/books.ts"
import { MemoryStorage } from "@/storage/memory.ts"

const library = new BookLibrary(new MemoryStorage())
const repo = library.repository((await library.list())[0].id)
const params = new URLSearchParams(location.search)
if (params.has("dark")) document.documentElement.dataset.themeMode = "dark"
if (!params.has("empty")) {
  await repo.saveSettings({ budgetFen: 500000 })
  const samples = [
    [1, "wage", "差旅补贴", 160000], [2, "travel", "高铁站 → 酒店", 4260],
    [4, "hotel", "酒店住宿", 68000], [6, "meal", "工作午餐", 3200],
    [8, "travel", "返程车票", 38400], [10, "daily", "办公用品", 5200],
    [12, "meal", "客户晚餐", 27500], [14, "wage", "出勤补贴", 40000],
    [15, "travel", "机场 → 酒店", 12500], [16, "hotel", "两晚住宿", 81200],
    [18, "meal", "项目组聚餐", 46800], [21, "phone", "通信费", 10000],
    [23, "travel", "酒店 → 园区", 1240], [23, "travel", "园区 → 酒店", 1510],
  ] as const
  for (const [i, [day, categoryId, remark, amountFen]] of samples.entries()) {
    let invoiceId = ""
    if ([1, 4, 9, 11, 12].includes(i)) {
      const id = "inv" + i
      invoiceId = id
      const fileName = ["出行", "铁路客票", "住宿", "通信", "网约车行程单"][[1,4,9,11,12].indexOf(i)] + "电子发票.pdf"
      await repo.saveInvoice({ id, fileName, invoiceNumber: "2026010000" + i, contentHash: id, mime: "application/pdf", text: "" })
      const { PDFDocument } = await import("pdf-lib")
      const pdf = await PDFDocument.create()
      pdf.addPage().drawText("Sample " + id)
      await repo.saveInvoiceBytes(id, fileName, "application/pdf", await pdf.save())
    }
    if (i === 13) invoiceId = "inv12"
    await repo.saveBill({id: String(i), categoryId, categorySource: "manual", amountFen, remark,
      date: currentMonthKey() + "-" + String(day).padStart(2, "0"), type: categoryId === "wage" ? "income" : "expense", invoiceId })
  }
  await repo.setProgress(["inv1","inv4"], {state:"paid",submittedOn:currentMonthKey()+"-12",paidOn:currentMonthKey()+"-18",paidFen:null,note:""})
}
mountLedger(document.querySelector("#preview")!, { mobile: params.has("mobile"), library })
