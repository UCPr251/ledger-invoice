import assert from "node:assert/strict"
import { PDFDocument, PDFHexString, PDFName, beginText, endText, setFontAndSize, showText, moveText } from "pdf-lib"
import { describe, it } from "node:test"
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs"
import { matchText } from "../../src/domain/categories/match.ts"
import { pageText } from "../../src/domain/invoices/pdf-layout.ts"
import { parseYuanToFen } from "../../src/domain/money/money.ts"
import { invoiceRemark, parseInvoiceText, preferredInvoiceDate, splitInvoiceLines } from "../../src/domain/invoices/invoice-parse.ts"
import { sampleCategories, sampleTravelRule } from "../../src/storage/sample.ts"

// 只构造测试用的文本层，字符代码直接映射到 Unicode，无需外部字体或个人票据
async function pdfText(...rows: string[]) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage()
  const ctx = pdf.context
  const unicode = ctx.register(ctx.flateStream(`
    begincmap
    1 begincodespacerange <0000> <ffff> endcodespacerange
    1 beginbfrange <0000> <ffff> <0000> endbfrange
    endcmap`))
  const face = ctx.register(ctx.obj({
    Type: "Font", Subtype: "Type0", BaseFont: "STSong-Light", Encoding: "Identity-H", ToUnicode: unicode,
    DescendantFonts: [ctx.obj({ Type: "Font", Subtype: "CIDFontType0", BaseFont: "STSong-Light" })],
  }))
  const name = PDFName.of("Fixture")
  page.node.setFontDictionary(name, face)
  for (const [i, row] of rows.entries()) {
    const glyphs = Buffer.from(row, "utf16le").swap16().toString("hex")
    page.pushOperators(beginText(), setFontAndSize(name, 10), moveText(12, 800 - i * 17),
      showText(PDFHexString.of(glyphs)), endText())
  }
  const task = getDocument({ data: await pdf.save(), useSystemFonts: false })
  try {
    const doc = await task.promise
    const content = await (await doc.getPage(1)).getTextContent()
    return pageText(content.items)
  } finally {
    await task.destroy()
  }
}

describe("invoice PDF samples", () => {
  it("reads three rides sharing a single tax-inclusive fare", async () => {
    const text = await pdfText(
      "发票号码：12345678901234567890 开票日期 2026年11月06日",
      "*旅客运输服务*网约车客运服务费 价税合计（小写）¥30.10",
      "出行日期 出发地 到达地 座位等级 交通工具类型",
      "2026-11-04 火车站 展馆 无 其他",
      "2026-11-04 展馆 酒店 无 其他",
      "2026-11-05 酒店 火车站 无 其他",
    )
    const parsed = parseInvoiceText(text)
    assert.equal(parsed.totalFen, 3010)
    assert.equal(parsed.issueDate, "2026-11-06")
    assert.equal(parsed.invoiceNumber, "12345678901234567890")
    assert.equal(preferredInvoiceDate(parsed, "actual"), "2026-11-04")
    assert.equal(matchText(text, [sampleTravelRule()], sampleCategories()).categoryId, "taxi")
    const lines = splitInvoiceLines(text, parsed.totalFen)
    assert.deepEqual(lines.map(line => line.remark), ["火车站 → 展馆", "展馆 → 酒店", "酒店 → 火车站"])
    for (const line of lines) assert.equal(line.amountFen, null)
  })

  it("reads a delivery charge as a single entry", async () => {
    const text = await pdfText(
      "发票号码：23456789012345678901 开票日期 2026年10月31日",
      "*物流辅助服务*快递服务费 价税合计（小写）¥15.90",
    )
    const parsed = parseInvoiceText(text)
    assert.equal(parsed.totalFen, 1590)
    assert.equal(parsed.issueDate, "2026-10-31")
    assert.equal(parsed.invoiceNumber, "23456789012345678901")
    assert.equal(matchText(text, [sampleTravelRule()], sampleCategories()).categoryId, "post")
    const lines = splitInvoiceLines(text, parsed.totalFen)
    assert.equal(lines.length, 1)
    assert.equal(lines[0]?.amountFen, parsed.totalFen)
  })

  it("keeps the tax-inclusive total when the amount and tax appear before it", async () => {
    const text = await pdfText("*维修服务*空调维修", "合 计 ¥69.31 ¥0.69", "价税合计（大写）柒拾圆整 （小写）¥70.00")
    assert.equal(parseInvoiceText(text).totalFen, 7000)
  })
})

describe("invoice text parser", () => {
  it("reassembles wrapped addresses in either column without taking text from the next row", () => {
    const cell = (str:string,x:number,y:number) => ({str,width:40,height:9,transform:[9,0,0,9,x,y]})
    const trip = (y:number,tail:number) => [
      cell("2026-05-06",0,y),cell("车站",60,y),cell("园区",120,y),
      cell("无",180,y),cell("其他",220,y),cell("2号门",tail,y-12),
    ]
    const text = pageText([...trip(220,120),...trip(195,60)])
    assert.deepEqual(splitInvoiceLines(text,500).map(r => r.remark),["车站 → 园区2号门","车站2号门 → 园区"])
  })
  it("keeps boarding and issue dates separate and recovers a detached railway fare", () => {
    const ticket = "开票日期:2026年10月31日 发票号码:12345678901234567890 2026年08月20日 11:19开 票价: 二等座 铁 路 电 子 客 票 ￥ 381.00"
    assert.deepEqual(parseInvoiceText(ticket), {
      invoiceNumber:"12345678901234567890", issueDate:"2026-10-31", activity:{ date:"2026-08-20", label:"乘车日" }, railFare:true, totalFen:38100,
    })
    assert.equal(parseInvoiceText(ticket + " ¥10.00").totalFen, null)
    assert.equal(parseInvoiceText("票价：其他项目 ¥100.00").totalFen, null)
    assert.equal(parseInvoiceText("纳税人识别号 123456789012345678").invoiceNumber, "")
  })
  it("recognizes a railway date interrupted by the ticket heading without treating issue dates as travel", () => {
    for (const title of ["电子发票（铁路电子客票）", "电子发票 ( 铁 路 电 子 客 票 )"]) {
      const parsed = parseInvoiceText(`D123 2026 年 12 月 31 日 ${title} 15:01 开 票价 ￥29.00 开票日期：2027年01月02日`)
      assert.deepEqual(parsed.activity, {date:"2026-12-31", label:"乘车日"})
      assert.equal(preferredInvoiceDate(parsed,"actual"),"2026-12-31")
      assert.equal(preferredInvoiceDate(parsed,"issue"),"2027-01-02")
      assert.equal(parseInvoiceText(`开票日期：2027年01月02日 ${title} 15:01开`).activity, undefined)
    }
  })
  it("prefers a labelled payment over travel and supports either date priority", () => {
    const parsed = parseInvoiceText("开票日期：2026-12-21 乘车日期 2026年11月30日 支 付 时 间：2026/11/20 11:35")
    assert.equal(preferredInvoiceDate(parsed,"actual"),"2026-11-20")
    assert.equal(preferredInvoiceDate(parsed,"issue"),"2026-12-21")
    assert.equal(parsed.activity?.label,"支付日")
    const only = parseInvoiceText("缴费时间:2026年12月19日")
    assert.equal(only.issueDate,"")
    assert.equal(preferredInvoiceDate(only,"issue"),"2026-12-19")
    assert.equal(preferredInvoiceDate(parseInvoiceText("开票日期:2026年12月10日 账期 2026-11-01 至 2026-11-30"),"actual"),"2026-12-10")
    assert.equal(preferredInvoiceDate(parseInvoiceText("缴费时间：2026-02-30"),"actual"),"")
  })
  it("uses the earliest ride for one entry and keeps the dates of individual legs", () => {
    const text = "开票日期 2026-11-06 旅客运输服务 出行日期 客运服务费 2026-11-05 甲 乙 无 其他 2026-11-04 丙 丁 无 其他"
    const parsed = parseInvoiceText(text)
    assert.equal(preferredInvoiceDate(parsed,"actual"),"2026-11-04")
    assert.equal(parsed.activity?.lastDate,"2026-11-05")
    assert.equal(preferredInvoiceDate(parsed,"issue"),"2026-11-06")
    assert.deepEqual(splitInvoiceLines(text,100).map(r => r.date),["2026-11-05","2026-11-04"])
  })
  it("never constructs a single invoice from several distinct pages", () => {
    const page = "发票号码：12345678901234567890 价税合计（小写）¥15.50"
    assert.equal(parseInvoiceText(page + "\f" + page).totalFen, 1550)
    assert.deepEqual(parseInvoiceText(page + "\f发票号码：23456789012345678901 价税合计（小写）¥8.00"),
      { multiple:true, invoiceNumber:"", issueDate:"", totalFen:null })
  })
  it("does not guess from ambiguous before-tax amounts", () => {
    assert.equal(parseInvoiceText("价税合计（大写）（小写）合计 ¥69.31 ¥0.69").totalFen, null)
    assert.equal(parseInvoiceText("价税合计（小写）¥69.31 ¥0.69").totalFen, null)
    assert.equal(parseInvoiceText("金额 ¥69.31 税额 ¥0.69").totalFen, null)
    const parsed = parseInvoiceText("2026年3月1日 开票日期：2026-03-02 价税合计（小写）￥1,234.50")
    assert.equal(parsed.totalFen, 123450)
    assert.equal(parsed.issueDate, "2026-03-02")
  })
  it("adds tax to split item amounts and leaves unverified lines empty", () => {
    const lines = splitInvoiceLines("*餐饮*午餐 10.00 6% 0.60 *餐饮*晚餐 20.00 6%", 3180)
    assert.deepEqual(lines.map(l => l.amountFen), [1060, null])
  })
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
})

describe("journey remarks", () => {
  it("recognizes separated railway stations and train numbers", () => {
    assert.equal(invoiceRemark("发票号码:123456 重庆西 站 昆明南 站 G2885 电子发票（铁路电子客票）"), "重庆西站 → 昆明南站")
    assert.equal(invoiceRemark("铁路电子客票 昆 明 南 站 D235 玉 溪 站"), "昆明南站 → 玉溪站")
    assert.equal(invoiceRemark("电子发票（铁路电子客票）玉溪站 → 昆明站"), "玉溪站 → 昆明站")
    assert.equal(invoiceRemark("铁路电子客票 发站：西安北站 到站：北京西站"), "西安北站 → 北京西站")
    assert.equal(invoiceRemark("铁路电子客票 单站 G235"), "")
    assert.equal(invoiceRemark("网约车 重庆西站 昆明南站"), "")
    assert.equal(invoiceRemark("车费 2026-10-01 车站 酒店 无 其他"), "车站 → 酒店")
  })
})

describe("wrapped taxi addresses", () => {
  const cell = (str:string,x:number,y=160,width=60) => ({str,width,height:9,transform:[9,0,0,9,x,y]})
  for (const [grade,vehicle] of [["特价车","出租车"],["普通","出租车"],["无","出租车"],["无","其他"]]) {
    it("joins both address columns for "+grade+vehicle, () => {
      const text=pageText([cell("2026-09-06",170),cell("车站-公交第三",228),cell("青年",342),cell(grade,461),cell(vehicle,524),
        cell("公司门口",228,148,36),cell("公寓",342,148,18),cell("合计",10,130)])
      assert.equal(invoiceRemark(text),"车站-公交第三公司门口 → 青年公寓")
    })
  }
  it("supports route notes without interpreting a seller address as a trip", () => {
    assert.equal(invoiceRemark("交通运输 销售方地址：测试路；9月25日甲地出发到乙地"),"甲地 → 乙地")
    assert.equal(invoiceRemark("交通运输 销售方地址：测试路"),"")
  })
})
