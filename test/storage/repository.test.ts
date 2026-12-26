import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Bill, Category, InvoiceMeta } from "../../src/domain/model.ts"
import { MoneyError } from "../../src/domain/money/money.ts"
import { MemoryStorage } from "../../src/storage/memory.ts"
import { LedgerRepository } from "../../src/storage/repository.ts"

const SAMPLE_IDS = ["meal", "breakfast", "lunch", "dinner", "travel", "intercity", "rail", "flight", "local", "taxi", "metro", "daily", "home", "wage", "hotel", "phone", "post", "allowance"]

describe("bill files", () => {
  it("limits known writes to touched months, and re-reads all months on external refresh", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    const october = bill("oct","expense","2026-10-03",300,"meal")
    const november = bill("nov","expense","2026-11-04",400,"meal")
    await repo.saveBill(october,null)
    port.reads.length = 0
    await repo.saveBill(november,null)
    assert.deepEqual(monthFiles(port.reads),["bills/2026-11.json"])
    const before = (await repo.loadBills()).value
    port.reads.length = 0
    await repo.saveBill({...november,amountFen:500},november)
    assert.deepEqual(monthFiles(port.reads),["bills/2026-11.json"])
    port.reads.length = 0
    const updated = await repo.loadBills(undefined,{bills:before,changed:new Set(["2026-11"])})
    assert.deepEqual(monthFiles(port.reads),["bills/2026-11.json"])
    assert.deepEqual(updated.value.map(b => b.amountFen),[300,500])
    await port.write("bills/2026-10.json",{bills:[{...october,amountFen:600}]})
    assert.equal((await repo.loadBills()).value[0].amountFen,600)
    await port.remove("bills/2026-11.json")
    await assert.rejects(repo.saveBill({...november,id:"new"},null),/月份文件缺失/)
    await assert.rejects(repo.saveSplit([november]),/月份文件缺失/)
  })
  it("writes only the bill month and drops the bill from the previous month", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    const kept = bill("kept", "expense", "2026-11-02", 100, "meal")
    const moved = bill("moved", "expense", "2026-11-08", 250, "meal")

    await repo.saveBill(kept)
    assert.deepEqual(port.writes, ["bills/2026-11.json", "bills/index.json"])

    port.writes.length = 0
    await repo.saveBill(moved)
    assert.deepEqual(port.writes, ["bills/2026-11.json"])

    port.writes.length = 0
    await repo.saveBill({ ...kept, remark: "改备注" })
    assert.deepEqual(port.writes, ["bills/2026-11.json"])

    port.writes.length = 0
    const writesBeforeReject = port.writes.length
    await assert.rejects(() => repo.saveBill(bill("bad-date", "expense", "2026-02-31", 1, "meal")))
    await assert.rejects(() => repo.saveBill(bill("bad-amount", "expense", "2026-11-01", -1, "meal")), MoneyError)
    assert.equal(port.writes.length, writesBeforeReject)

    await repo.saveBill({ ...moved, date: "2026-12-01", amountFen: 300 })
    assert.deepEqual(monthFiles(port.writes).sort(), ["bills/2026-11.json", "bills/2026-12.json"])

    const november = await repo.loadBills({ from: "2026-11-01", to: "2026-11-30" })
    assert.deepEqual(november.value.map((item) => item.id), ["kept"])
    assert.equal(november.value[0]?.remark, "改备注")
    const december = await repo.loadBills({ from: "2026-12-01", to: "2026-12-31" })
    assert.deepEqual(december.value.map((item) => item.id), ["moved"])
    assert.equal(december.value[0]?.amountFen, 300)

    const alone = new MemoryStorage()
    const aloneRepo = new LedgerRepository(alone)
    await aloneRepo.saveBill(bill("only", "expense", "2026-11-09", 1, "meal"))
    alone.removes.length = 0
    await aloneRepo.saveBill(bill("only", "expense", "2026-12-02", 1, "meal"))
    assert.deepEqual(alone.removes, ["bills/2026-11.json"])
    alone.reads.length = 0
    const left = await aloneRepo.loadBills()
    assert.deepEqual(left.value.map((item) => item.id), ["only"])
    assert.equal(left.value[0]?.date, "2026-12-02")
    assert.deepEqual(monthFiles(alone.reads), ["bills/2026-12.json"])
  })

  it("writes a missing month into the index before deleting or rewriting the old month file", async () => {
    const port = new MemoryStorage()
    const steps: { op: "read" | "write" | "remove", name: string, months?: string[] }[] = []
    const read = port.read.bind(port)
    const write = port.write.bind(port)
    const remove = port.remove.bind(port)
    port.read = async (name) => {
      steps.push({ op: "read", name })
      return read(name)
    }
    port.write = async (name, data) => {
      let months: string[] | undefined
      if (
        name === "bills/index.json"
        && typeof data === "object"
        && data !== null
        && "months" in data
        && Array.isArray(data.months)
      ) {
        months = data.months.filter((item): item is string => typeof item === "string")
      }
      steps.push({ op: "write", name, months })
      await write(name, data)
    }
    port.remove = async (name) => {
      steps.push({ op: "remove", name })
      await remove(name)
    }
    const repo = new LedgerRepository(port)
    await repo.saveBill(bill("kept", "expense", "2026-11-02", 100, "meal"))
    await repo.saveBill(bill("moved", "expense", "2026-11-08", 250, "meal"))

    steps.length = 0
    await repo.saveBill(bill("moved", "expense", "2026-12-01", 300, "meal"))
    const rewrittenAt = steps.findIndex((step) => step.name === "bills/2026-11.json" && step.op !== "read")
    const decemberAt = steps.findIndex((step) =>
      step.op === "write" && step.name === "bills/index.json" && step.months?.includes("2026-12"))
    assert.ok(rewrittenAt >= 0)
    assert.ok(decemberAt >= 0)
    assert.ok(decemberAt < rewrittenAt)
    assert.equal(steps[decemberAt]?.months?.includes("2026-11"), true)
    assert.equal(steps[rewrittenAt]?.op, "write")

    steps.length = 0
    await repo.saveBill(bill("kept", "expense", "2027-03-02", 100, "meal"))
    const removedAt = steps.findIndex((step) => step.name === "bills/2026-11.json" && step.op !== "read")
    const marchAt = steps.findIndex((step) =>
      step.op === "write" && step.name === "bills/index.json" && step.months?.includes("2027-03"))
    assert.ok(removedAt >= 0)
    assert.ok(marchAt >= 0)
    assert.ok(marchAt < removedAt)
    assert.equal(steps[marchAt]?.months?.includes("2026-11"), true)
    assert.equal(steps[removedAt]?.op, "remove")

    const left = await repo.loadBills()
    assert.deepEqual(left.value.map((item) => item.id), ["moved", "kept"])
    assert.equal(left.value[0]?.date, "2026-12-01")
    assert.equal(left.value[1]?.date, "2027-03-02")
  })

  it("does not change the old month when adding the new month to the index fails", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    await repo.saveBill(bill("only", "expense", "2026-11-09", 1, "meal"))
    const write = port.write.bind(port)
    port.write = async (name, data) => {
      if (name === "bills/index.json") throw new Error("index failed")
      await write(name, data)
    }
    port.writes.length = 0
    port.removes.length = 0
    await assert.rejects(
      () => repo.saveBill(bill("only", "expense", "2026-12-02", 2, "meal")),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.equal(error.message, "index failed")
        return true
      },
    )
    assert.deepEqual(port.writes, ["bills/2026-12.json"])
    assert.deepEqual(port.removes, [])
    const loaded = await repo.loadBills()
    assert.deepEqual(loaded.value.map((item) => item.date), ["2026-11-09"])
    assert.equal(loaded.value[0]?.amountFen, 1)
  })

  it("does not read month files outside the date range or an unindexed month", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    await repo.saveCategories([
      category("meal", "餐饮", null),
      category("breakfast", "早餐", "meal"),
      category("travel", "出行", null),
      category("wage", "工资", null),
    ])
    await repo.saveInvoice(invoice("inv-oct", "AB-10", "正文星巴克"))
    await repo.saveInvoice(invoice("inv-nov", "AB-11", ""))
    await repo.saveInvoice(invoice("inv-dec", "AB-12", ""))
    await repo.saveInvoice(invoice("unused", "AB-99", "星巴克"))
    await repo.saveBill(bill("oct-ride", "expense", "2026-10-02", 5, "travel", { invoiceIds: ["inv-oct"] }))
    await repo.saveBill(bill("nov-breakfast", "expense", "2026-11-03", 10, "breakfast", {
      remark: "星巴克",
      invoiceIds: ["inv-nov"],
    }))
    await repo.saveBill(bill("nov-wage", "income", "2026-11-20", 20, "wage"))
    await repo.saveBill(bill("dec-meal", "expense", "2026-12-01", 100, "meal", { invoiceIds: ["inv-dec"] }))
    await port.write("bills/2026-09.json", {
      version: 1,
      bills: [bill("hidden", "expense", "2026-09-01", 1, "meal")],
    })

    port.reads.length = 0
    const all = await repo.loadBills()
    assert.deepEqual(all.value.map((item) => item.id), ["oct-ride", "nov-breakfast", "nov-wage", "dec-meal"])
    assert.deepEqual(monthFiles(port.reads), ["bills/2026-10.json", "bills/2026-11.json", "bills/2026-12.json"])

    port.reads.length = 0
    const november = await repo.searchBills({ from: "2026-11-01", to: "2026-11-30", text: "ab-11" })
    assert.deepEqual(november.value.map((item) => item.id), ["nov-breakfast"])
    assert.deepEqual(monthFiles(port.reads), ["bills/2026-11.json"])
    assert.deepEqual(port.reads.filter(path => path.startsWith("invoices/")), ["invoices/index.json"])
    assert.equal(port.reads.includes("invoices/inv-oct.json"), false)
    assert.equal(port.reads.includes("invoices/inv-dec.json"), false)
    assert.equal(port.reads.includes("invoices/unused.json"), false)

    port.reads.length = 0
    const fromNovember = await repo.loadBills({ from: "2026-11-01" })
    assert.deepEqual(monthFiles(port.reads), ["bills/2026-11.json", "bills/2026-12.json"])
    assert.deepEqual(fromNovember.value.map((item) => item.id), ["nov-breakfast", "nov-wage", "dec-meal"])

    port.reads.length = 0
    const throughNovember = await repo.loadBills({ to: "2026-11-30" })
    assert.deepEqual(monthFiles(port.reads), ["bills/2026-10.json", "bills/2026-11.json"])
    assert.deepEqual(throughNovember.value.map((item) => item.id), ["oct-ride", "nov-breakfast", "nov-wage"])

    port.reads.length = 0
    const summary = await repo.summarize({ from: "2026-11-01", to: "2026-11-30" })
    assert.equal(summary.value.expenseFen, 10)
    assert.equal(summary.value.incomeFen, 20)
    assert.deepEqual(summary.value.byCategory, [
      { categoryId: "breakfast", expenseFen: 10, incomeFen: 0 },
      { categoryId: "wage", expenseFen: 0, incomeFen: 20 },
    ])
    assert.deepEqual(summary.value.byDate, [
      { date: "2026-11-03", expenseFen: 10, incomeFen: 0 },
      { date: "2026-11-20", expenseFen: 0, incomeFen: 20 },
    ])
    assert.deepEqual(monthFiles(port.reads), ["bills/2026-11.json"])
    assert.equal(port.reads.some((name) => name.startsWith("invoices/")), false)

    const byMeal = await repo.searchBills({ categoryId: "meal" })
    assert.deepEqual(byMeal.value.map((item) => item.id).sort(), ["dec-meal", "nov-breakfast"])
    const byText = await repo.searchBills({ text: "星巴克" })
    assert.deepEqual(byText.value.map((item) => item.id), ["nov-breakfast"])
    const byNumber = await repo.searchBills({ text: "ab-10" })
    assert.deepEqual(byNumber.value.map((item) => item.id), ["oct-ride"])
  })

  it("deletes a bill from its own month file", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    await repo.saveBill(bill("a", "expense", "2026-11-01", 1, "meal"))
    await repo.saveBill(bill("b", "expense", "2026-11-02", 1, "meal"))
    await repo.saveBill(bill("c", "income", "2026-12-03", 1, "wage"))

    port.writes.length = 0
    port.removes.length = 0
    await repo.deleteBill("a", "2026-11-01")
    assert.deepEqual(port.writes, ["bills/2026-11.json"])
    assert.deepEqual(port.removes, [])
    const november = await repo.loadBills({ from: "2026-11-01", to: "2026-11-30" })
    assert.deepEqual(november.value.map((item) => item.id), ["b"])

    port.writes.length = 0
    port.removes.length = 0
    await repo.deleteBill("b", "2026-11-02")
    assert.deepEqual(port.removes, ["bills/2026-11.json"])
    assert.deepEqual(port.writes, ["bills/index.json"])

    port.writes.length = 0
    port.removes.length = 0
    await repo.deleteBill("missing", "2026-12-03")
    assert.deepEqual(port.writes, [])
    assert.deepEqual(port.removes, [])
    const left = await repo.loadBills()
    assert.deepEqual(left.value.map((item) => item.id), ["c"])
  })
})

describe("categories and rules", () => {
  it("writes the sample tree and a sample rule when categories are missing or empty", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    const first = await repo.loadCategories()
    assert.deepEqual(first.value.slice(0,SAMPLE_IDS.length).map((item) => item.id), SAMPLE_IDS)
    const byId = new Map(first.value.map((item) => [item.id, item]))
    assert.equal(byId.get("meal")?.icon, "meal")
    assert.equal(byId.get("breakfast")?.parentId, "meal")
    assert.equal(byId.get("breakfast")?.icon, "meal")
    assert.equal(byId.get("lunch")?.parentId, "meal")
    assert.equal(byId.get("dinner")?.parentId, "meal")
    assert.equal(byId.get("daily")?.icon, "daily")
    assert.equal(byId.get("home")?.icon, "home")
    assert.equal(byId.get("wage")?.icon, "income")
    assert.equal(byId.get("travel")?.icon, "travel")
    assert.equal(byId.get("rail")?.parentId, "intercity")
    assert.equal(byId.get("taxi")?.parentId, "local")
    assert.ok(first.value.every(item => !!item.matchPattern))
    assert.equal(port.writes.includes("icons.json"), false)

    const rules = await repo.loadRules()
    assert.equal(rules.value.length, 1)
    assert.equal(rules.value[0]?.id, "rule-travel")
    assert.equal(rules.value[0]?.categoryId, "taxi")
    assert.equal(rules.value[0]?.enabled, true)
    assert.doesNotMatch("铁路旅客运输服务", new RegExp(rules.value[0].pattern))

    const writes = port.writes.length
    await repo.loadCategories()
    assert.equal(port.writes.length, writes)
    assert.equal((await repo.loadRules()).value.length, 1)

    const empty = new MemoryStorage()
    await empty.write("categories.json", { version: 1, categories: [] })
    await empty.write("rules.json", {
      version: 1,
      rules: [{ id: "mine", pattern: "咖啡", categoryId: "meal", enabled: false, sort: 4 }],
    })
    const emptyRepo = new LedgerRepository(empty)
    const seeded = await emptyRepo.loadCategories()
    assert.deepEqual(seeded.value,first.value)
    const seededRules = await emptyRepo.loadRules()
    assert.deepEqual(seededRules.value.map((item) => item.id), ["mine", "rule-travel"])
    assert.equal(seededRules.value[0]?.enabled, false)
  })

  it("does not overwrite categories that already exist", async () => {
    const port = new MemoryStorage()
    const custom = [category("custom", "自定", null)]
    await port.write("categories.json", { version: 1, categories: custom })
    await port.write("rules.json", {
      version: 1,
      rules: [{ id: "mine", pattern: "x", categoryId: "custom", enabled: true, sort: 1 }],
    })
    const repo = new LedgerRepository(port)
    const writes = port.writes.length
    const loaded = await repo.loadCategories()
    assert.deepEqual(loaded.value, custom)
    assert.equal(port.writes.length, writes)
    assert.equal((await repo.loadRules()).value[0]?.id, "mine")

    await repo.saveCategories([{ ...custom[0], name: "改过" }])
    const again = await repo.loadCategories()
    assert.equal(again.value.length, 1)
    assert.equal(again.value[0]?.name, "改过")

    const broken = new MemoryStorage()
    await broken.write("categories.json", "{")
    const brokenRepo = new LedgerRepository(broken)
    const brokenWrites = broken.writes.length
    const failed = await brokenRepo.loadCategories()
    assert.deepEqual(failed.value, [])
    assert.equal(failed.issues[0]?.file, "categories.json")
    assert.equal(broken.writes.length, brokenWrites)
  })

  it("upgrades only legacy defaults once and respects edits and subsequent deletions", async () => {
    const port = new MemoryStorage(), repo = new LedgerRepository(port)
    const old = "交通|客运|出租|打车"
    const meal = {...category("meal","餐饮",null),matchPattern:"自定义"}
    const custom = category("user","旅行险","travel")
    await port.write("categories.json",{version:1,categories:[
      meal, custom, {...category("travel","出行",null),matchPattern:old},
      {...category("rail","火车票","travel"),matchPattern:"铁路电子客票|铁路旅客"},
    ]})
    const rule = {id:"mine",categoryId:"user",enabled:true,pattern:"保险",sort:0}
    await repo.saveRules([rule,{id:"rule-travel",categoryId:"travel",enabled:true,pattern:old,sort:1}])
    const loaded = (await repo.loadCategories()).value
    assert.deepEqual(loaded.slice(0,2),[meal,custom])
    assert.equal(loaded.find(c => c.id === "rail")?.parentId,"intercity")
    assert.equal(loaded.find(c => c.id === "phone")?.name,"话费")
    assert.equal(loaded.find(c => c.id === "post")?.name,"快递")
    const rules = (await repo.loadRules()).value
    assert.deepEqual(rules[0],rule)
    assert.equal(rules[1].categoryId,"taxi")
    await repo.saveCategories(loaded.filter(c => c.id !== "post"))
    assert.ok(!(await repo.loadCategories()).value.some(c => c.id === "post"))
  })

  it("persists invoice date preference independently of budget changes", async () => {
    const port = new MemoryStorage(), repo = new LedgerRepository(port)
    await port.write("settings.json",{version:1,budgetFen:2500})
    assert.equal((await repo.loadSettings()).value.invoiceDate,"actual")
    await repo.saveSettings({invoiceDate:"issue"})
    assert.equal((await repo.loadSettings()).value.budgetFen,2500)
    await repo.saveSettings({budgetFen:null})
    assert.deepEqual((await repo.loadSettings()).value,{budgetFen:null,invoiceDate:"issue"})
  })

  it("extends v2 trees without bringing back deleted categories or overwriting custom data", async () => {
    const port = new MemoryStorage(), repo = new LedgerRepository(port)
    const old = [
      {...category("travel","差旅路费",null),matchPattern:"专门规则"},
      category("daily","日用",null),
      category("my-own","超市便利","daily"),
    ]
    await port.write("categories.json",{version:1,defaultsVersion:2,categories:old})
    const first = (await repo.loadCategories()).value
    assert.deepEqual(first.slice(0,old.length),old)
    assert.ok(first.some(c=>c.id==="parking"))
    assert.ok(!first.some(c=>["rail","phone","metro","market"].includes(c.id)))
    assert.equal(first.filter(c=>c.name==="超市便利").length,1)
    assert.ok(first.every(item => !item.parentId || first.some(parent => parent.id===item.parentId)))
    assert.equal(port.writes.filter(p=>p==="rules.json").length,0)
    await repo.saveCategories(first.filter(c=>c.id!=="parking"))
    assert.ok(!(await repo.loadCategories()).value.some(c=>c.id==="parking"))
  })

  it("replaces settings, icons and rules as whole files", async () => {
    const repo = new LedgerRepository(new MemoryStorage())
    await repo.saveSettings({ budgetFen: 0 })
    assert.equal((await repo.loadSettings()).value.budgetFen, 0)
    await repo.saveSettings({ budgetFen: null })
    assert.equal((await repo.loadSettings()).value.budgetFen, null)
    await assert.rejects(() => repo.saveSettings({ budgetFen: -5 }), MoneyError)

    await repo.saveIcons([{ name: "meal", svg: "<svg></svg>" }, { name: "old", svg: "" }])
    await repo.saveIcons([{ name: "home", svg: "" }])
    assert.deepEqual((await repo.loadIcons()).value, [{ name: "home", svg: "" }])

    await repo.saveRules([
      { id: "a", pattern: "a", categoryId: "meal", enabled: true, sort: 0 },
      { id: "b", pattern: "b", categoryId: "meal", enabled: false, sort: 1 },
    ])
    await repo.saveRules([{ id: "b", pattern: "b", categoryId: "meal", enabled: false, sort: 1 }])
    const rules = await repo.loadRules()
    assert.deepEqual(rules.value.map((item) => item.id), ["b"])
    assert.equal(rules.value[0]?.enabled, false)
  })
})

describe("library restore", () => {
  it("rejects path traversal before changing the library", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    await repo.saveSettings({ budgetFen: null })
    const before = await port.read("settings.json")
    port.removes.length = 0
    port.writes.length = 0
    await assert.rejects(
      () => repo.restoreLibrary([{ path: "../evil.json", kind: "json", payload: { version: 1 } }]),
      /非法存储路径/,
    )
    assert.deepEqual(await port.read("settings.json"), before)
    assert.equal(port.removes.length, 0)
    assert.equal(port.writes.length, 0)
  })
})

describe("partial files", () => {
  it("fills missing fields from objects and JSON strings", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    await port.write("settings.json", JSON.stringify({ version: 1 }))
    await port.write("categories.json", {
      version: 1,
      categories: [{ id: "c1", name: "只剩名字" }],
    })
    await port.write("rules.json", { version: 1, rules: [{ id: "r1" }] })
    await port.write("icons.json", JSON.stringify({ version: 1, icons: [{ name: "star" }] }))
    await port.write("bills/index.json", JSON.stringify({ version: 1, months: ["2026-11"] }))
    await port.write("bills/2026-11.json", JSON.stringify({
      version: 1,
      bills: [
        { id: "partial", type: "expense" },
        { id: "auto", type: "income", categorySource: "auto", invoiceIds: ["a"] },
      ],
    }))
    await port.write("invoices/inv-1.json", { version: 1 })

    assert.equal((await repo.loadSettings()).value.budgetFen, null)
    assert.deepEqual((await repo.loadCategories()).value, [{
      id: "c1",
      parentId: null,
      name: "只剩名字",
      icon: "",
      matchPattern: "",
      sort: 0,
    }])
    assert.deepEqual((await repo.loadRules()).value, [{
      id: "r1",
      pattern: "",
      categoryId: "",
      enabled: true,
      sort: 0,
    }])
    assert.deepEqual((await repo.loadIcons()).value, [{ name: "star", svg: "" }])
    assert.deepEqual((await repo.loadBills()).value, [
      {
        id: "partial",
        type: "expense",
        date: "",
        amountFen: 0,
        categoryId: "",
        remark: "",
        invoiceIds: [],
        categorySource: "manual",
      },
      {
        id: "auto",
        type: "income",
        date: "",
        amountFen: 0,
        categoryId: "",
        remark: "",
        invoiceIds: ["a"],
        categorySource: "auto",
      },
    ])
    assert.deepEqual((await repo.loadInvoice("inv-1")).value, {
      id: "",
      fileName: "",
      mime: "",
      contentHash: "",
      invoiceNumber: "",
      text: "",
    })
  })

  it("drops illegal bills and keeps reading the rest of the library", async () => {
    const port = new MemoryStorage()
    const repo = new LedgerRepository(port)
    await port.write("bills/index.json", { version: 1, months: ["2026-11", "2026-12"] })
    await port.write("bills/2026-11.json", "{")
    await port.write("bills/2026-12.json", {
      version: 1,
      bills: [
        bill("ok", "expense", "2026-12-01", 15, "meal"),
        { id: "bad-type", type: "transfer", amountFen: 5 },
        { id: "bad-amount", type: "expense", amountFen: "10" },
      ],
    })

    const loaded = await repo.loadBills()
    assert.deepEqual(loaded.value.map((item) => item.id), ["ok"])
    assert.ok(loaded.issues.some((issue) => issue.file === "bills/2026-11.json"))
    assert.ok(loaded.issues.some((issue) => issue.file === "bills/2026-12.json" && issue.reason.includes("类型")))
    assert.ok(loaded.issues.some((issue) => issue.file === "bills/2026-12.json" && issue.reason.includes("金额")))

    await port.write("bills/index.json", "{")
    port.reads.length = 0
    const blocked = await repo.loadBills()
    assert.deepEqual(blocked.value, [])
    assert.equal(blocked.issues[0]?.file, "bills/index.json")
    assert.equal(port.reads.includes("bills/2026-12.json"), false)
  })
})

function monthFiles(names: readonly string[]): string[] {
  return names.filter((name) => /^bills\/\d{4}-\d{2}\.json$/.test(name))
}

function category(id: string, name: string, parentId: string | null): Category {
  return { id, parentId, name, icon: id === "custom" ? "daily" : "", matchPattern: "", sort: 0 }
}

function invoice(id: string, invoiceNumber: string, text: string): InvoiceMeta {
  return {
    id,
    fileName: `${id}.pdf`,
    mime: "application/pdf",
    contentHash: id,
    invoiceNumber,
    text,
  }
}

function bill(
  id: string,
  type: Bill["type"],
  date: string,
  amountFen: number,
  categoryId: string,
  extra: Partial<Pick<Bill, "remark" | "invoiceIds">> = {},
): Bill {
  return {
    id,
    type,
    date,
    amountFen,
    categoryId,
    remark: extra.remark ?? "",
    invoiceIds: extra.invoiceIds ?? [],
    categorySource: "manual",
  }
}
