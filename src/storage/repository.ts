import { accounting, metricBills, refundPrefix } from "../domain/bills/accounting.ts"
import { checkLinks, checkSettings, claimIncomes, defaultAllowance, incomePrefix } from "../domain/bills/allowance.ts"
import type {
  Bill,
  Attachment, Trip, Claim, Progress,
  Category,
  CustomIcon,
  InvoiceMeta,
  ReadIssue,
  Rule,
  Settings,
} from "../domain/model.ts"
import { InvoiceMatches } from "../domain/invoices/duplicates.ts"
import { assertFen } from "../domain/money/money.ts"
import { fileExt } from "../domain/invoices/invoice-export.ts"
import {
  normalizeBills,
  normalizeCategories,
  normalizeIcons,
  normalizeInvoice,
  normalizeInvoiceIndex,
  type InvoiceIndexRow,
  normalizeMonths,
  normalizeRules,
  normalizeSettings,
} from "./normalize.ts"
import {
  searchBills as filterBills,
  summarize as summarizeBills,
  type BillQuery,
  type BillSummary,
} from "../domain/bills/query.ts"
import type { StoragePort } from "./port.ts"
import { assertRelativeStoragePath } from "./paths.ts"
import { validateBackup } from "./backup.ts"
import { attachmentPath, tripsFrom, claimsFrom, checkProgress, draftProgress } from "../domain/bills/workflow.ts"
import { isAsset, type BackupEntry } from "../domain/invoices/export-pack.ts"

const SETTINGS_FILE = "settings.json"
const CATEGORIES_FILE = "categories.json"
const ICONS_FILE = "icons.json"
const RULES_FILE = "rules.json"
const BILL_INDEX_FILE = "bills/index.json"
const INVOICE_INDEX_FILE = "invoices/index.json"
const ROOT_JSON = [
  "settings.json",
  "trips.json",
  "categories.json",
  "icons.json",
  "rules.json",
  BILL_INDEX_FILE,
  INVOICE_INDEX_FILE,
] as const

export interface BatchEntry {
  original?: Bill
  bill: Bill
  invoice: InvoiceMeta
  previous?: InvoiceIndexRow
  progress: Progress|null
  source: Blob
}

interface Stored<T> {
  value: T
  issues: ReadIssue[]
}

interface DocumentRead {
  value: unknown
  issues: ReadIssue[]
  broken: boolean
}

/** 账票本仓库，只依赖存储端口，按月份文件保存账单 */
export class LedgerRepository {
  private readonly port: StoragePort
  private settingsQueue = Promise.resolve()

  constructor(port: StoragePort) {
    this.port = port
  }

  async loadSettings(): Promise<Stored<Settings>> {
    const parsed = await this.readDocument(SETTINGS_FILE)
    if (parsed.broken) return { value: { basis:"cash",budgetFen: null, invoiceDate: "actual", allowance:defaultAllowance() }, issues: parsed.issues }
    const normalized = normalizeSettings(parsed.value, SETTINGS_FILE)
    return { value: normalized.value, issues: [...parsed.issues, ...normalized.issues] }
  }

  saveSettings(changes: Partial<Settings>): Promise<void> {
    // 收支方式在后台保存。按顺序读、改、写，避免和预算、功能开关等相互覆盖。
    const result = this.settingsQueue.then(() => this.updateSettings(changes))
    this.settingsQueue = result.catch(() => {})
    return result
  }

  private async updateSettings(changes: Partial<Settings>) {
    const current = await this.loadSettings()
    if (current.issues.length) throw new Error("设置读取失败，无法保存")
    const settings = { ...current.value, ...changes }
    if (settings.budgetFen !== null) assertFen(settings.budgetFen)
    checkSettings(settings.allowance)
    await this.port.write(SETTINGS_FILE, { version: 3, ...settings })
  }

  async loadCategories(): Promise<Stored<Category[]>> {
    const parsed = await this.readDocument(CATEGORIES_FILE)
    if (parsed.broken) return { value: [], issues: parsed.issues }
    const normalized = normalizeCategories(parsed.value, CATEGORIES_FILE)
    if (normalized.broken) return { value: [], issues: [...parsed.issues, ...normalized.issues] }
    return normalized
  }

  async saveCategories(categories: readonly Category[]): Promise<void> {
    await this.port.write(CATEGORIES_FILE, { version: 1, categories })
  }

  async loadIcons(): Promise<Stored<CustomIcon[]>> {
    const parsed = await this.readDocument(ICONS_FILE)
    if (parsed.broken) return { value: [], issues: parsed.issues }
    const normalized = normalizeIcons(parsed.value, ICONS_FILE)
    if (normalized.broken) return { value: [], issues: [...parsed.issues, ...normalized.issues] }
    return { value: normalized.value, issues: [...parsed.issues, ...normalized.issues] }
  }

  async saveIcons(icons: readonly CustomIcon[]): Promise<void> {
    await this.port.write(ICONS_FILE, { version: 1, icons })
  }

  async loadRules(): Promise<Stored<Rule[]>> {
    const parsed = await this.readDocument(RULES_FILE)
    if (parsed.broken) return { value: [], issues: parsed.issues }
    const normalized = normalizeRules(parsed.value, RULES_FILE)
    if (normalized.broken) return { value: [], issues: [...parsed.issues, ...normalized.issues] }
    return { value: normalized.value, issues: [...parsed.issues, ...normalized.issues] }
  }

  async saveRules(rules: readonly Rule[]): Promise<void> {
    await this.port.write(RULES_FILE, { version: 1, rules })
  }

  /**
   * 只读索引里落在区间内的月份文件
   * 没有 from / to 时才读全部已知月份，不扫描目录
   */
  async loadBills(
    range?: { from?: string, to?: string },
    reuse?: { bills: readonly Bill[], changed: ReadonlySet<string> },
    register?: {claims:Claim[],issues:ReadIssue[]},
  ): Promise<Stored<Bill[]>> {
    const index = await this.readIndex()
    if (index.broken) return { value: [], issues: index.issues }
    const bills: Bill[] = []
    const issues = [...index.issues]
    // 闭区间覆盖到的月份，没有 from / to 时保留全部已知月份
    const from = range?.from ? range.from.slice(0, 7) : ""
    const to = range?.to ? range.to.slice(0, 7) : ""
    const covered = index.months.filter((month) => {
      if (from && month < from) return false
      if (to && month > to) return false
      return true
    })
    // 只有本窗口已知改动范围时才复用上次完整加载的月份，仍以最新索引为准。
    const byMonth = new Map<string, Bill[]>()
    if (reuse) {
      for (const bill of reuse.bills) {
        if (bill.claimId) continue
        const month = bill.date.slice(0, 7)
        if (reuse.changed.has(month)) continue
        const list = byMonth.get(month) ?? []
        list.push(bill)
        byMonth.set(month, list)
      }
    }
    const readMonth = async (month: string): Promise<Stored<Bill[]>> => {
      const cached = byMonth.get(month)
      if (cached) return { value: cached, issues: [] }
      const file = monthFile(month)
      const parsed = await this.readDocument(file)
      if (parsed.broken) return { value: [], issues: parsed.issues }
      if (parsed.value === undefined) {
        return { value: [], issues: [{file, reason: "月份文件缺失，请等待同步完成"}] }
      }
      return normalizeBills(parsed.value, file)
    }
    for (let i = 0; i < covered.length; i += 4) {
      const results = await Promise.all(covered.slice(i, i + 4).map(readMonth))
      for (const result of results) {
        bills.push(...result.value)
        issues.push(...result.issues)
      }
    }
    const source=register ?? await this.loadInvoiceIndex()
    issues.push(...source.issues)
    for (const claim of source.claims) for (const income of claimIncomes(claim)) {
      const month=income.date.slice(0,7)
      if ((!from || month>=from) && (!to || month<=to)) bills.push(income)
    }
    return { value: bills, issues }
  }

  private checkManual(bill:Pick<Bill,"id"|"claimId">) {
    if (bill.id.startsWith(refundPrefix)) throw new Error("请在原支出中修改回款")
    if (bill.claimId || bill.id.startsWith(incomePrefix)) throw new Error("请在报销单中修改差补收入")
  }

  private async checkExpenseLink(original: Bill, next?: Bill) {
    if (original.type!=="expense" || original.invoiceId || original.needsInvoice) return
    if (original.progress?.state==="paid" && (!next || next.invoiceId || next.needsInvoice || next.type!=="expense" || next.amountFen!==original.amountFen))
      throw new Error("请先撤销无票支出到账再修改")
    if (next && next.type==="expense" && !next.invoiceId && !next.needsInvoice && next.amountFen===original.amountFen &&
        next.tripId===original.tripId && next.date===original.date && JSON.stringify(next.progress)===JSON.stringify(original.progress)) return
    const {claims}=await this.requireRegister()
    if (claims.some(c=>c.lines.some(row=>row.kind==="expense" && row.billId===original.id))) {
      throw new Error("无票支出已关联报销单，请先在报销单中移除")
    }
  }

  private async checkTrips(rows:readonly Bill[]) {
    if (!rows.some(b=>b.tripId)) return
    const ids = new Set((await this.loadTrips()).map(t=>t.id))
    if (rows.some(b=>b.tripId && !ids.has(b.tripId))) throw new Error("关联行程已移除，请刷新后重试")
  }

  /** 用打开编辑面板时的快照检测另一端已保存的改动。 */
  async assertBillCurrent(original: Bill) {
    const file = monthFile(billMonth(original.date))
    checkOriginal(original, await this.requireBills(file, "无法核对原账单"))
  }

  /**
   * 先把账单写入目标月；目标月不在索引里时立刻写入索引，失败则不再改旧月
   * 同一 id 出现在其他月份时再从旧月删掉或改写；旧月因此变空才删除该月文件
   * 有空月份要从索引去掉时，最后再写一次索引
   */
  async saveBill(bill: Bill, original?: Bill | null): Promise<void> {
    assertFen(bill.amountFen)
    this.checkManual(bill)
    if (bill.progress || bill.refundOf) {
      const check=normalizeBills({bills:[bill]},"账单")
      if (check.issues.length) throw new Error(check.issues[0].reason)
    }
    if (original && original.id!==bill.id) throw new Error("原账单标识已改变")
    await this.checkTrips([bill])
    const month = billMonth(bill.date)
    const index = await this.readIndex()
    if (index.broken || index.issues.length) throw new Error("无法读取账单月份索引，已取消保存")
    const months = index.months
    const previous = original && billMonth(original.date)
    if (previous && !months.includes(previous)) throw new Error("原账单已移除，请刷新后重试")
    let remaining:Bill[] | undefined
    if (original && previous && previous !== month) {
      const old = await this.requireBills(monthFile(previous), "已取消保存")
      checkOriginal(original,old)
      remaining = old.filter(b=>b.id!==original.id)
    }
    const current = await this.requireBills(monthFile(month), "已取消保存", !months.includes(month))
    if (original && previous === month) checkOriginal(original, current)
    const next = current.slice()
    const at = next.findIndex((item) => item.id === bill.id)
    const source=original ?? current[at]
    if (source?.invoiceId && source.invoiceId!==bill.invoiceId) await this.checkUnlink(source)
    if (source) await this.checkExpenseLink(source,bill)
    if (bill.invoiceId && (source?.invoiceId!==bill.invoiceId || source.amountFen!==bill.amountFen || source.type!==bill.type ||
        source.tripId!==bill.tripId || source.date!==bill.date)) {
      const register=await this.requireRegister()
      if (register.claims.some(c=>c.invoiceIds.includes(bill.invoiceId)) ||
          register.value.find(i=>i.id===bill.invoiceId)?.progress?.state==="paid") throw new Error("请先解除报销单关联或撤销到账后再修改发票支出")
    }
    if (at >= 0) next[at] = bill
    else next.push(bill)
    await this.port.write(monthFile(month), { version: 1, bills: next })
    if (!months.includes(month)) {
      await this.port.write(BILL_INDEX_FILE, { version: 1, months: [...months, month].sort() })
    }
    if (previous && remaining) {
      if (remaining.length) await this.port.write(monthFile(previous), {version:1,bills:remaining})
      else {
        const kept = new Set([...months,month])
        kept.delete(previous)
        await this.port.write(BILL_INDEX_FILE,{version:1,months:[...kept].sort()})
        await this.port.remove(monthFile(previous))
      }
    }
  }

  /** 同批新票只写一份原件，旧票保留原件和元数据。核对期间发生变化则停止。 */
  async saveInvoiceBatch(entries: readonly BatchEntry[]) {
    if (!entries.length) throw new Error("请先选择发票")
    const {value:original,claims} = await this.requireRegister()
    const categories = await this.loadCategories()
    if (categories.issues.length) throw new Error("类别读取失败，请稍后重试")
    const known = new Set(categories.value.map(c => c.id))
    const matches = new InvoiceMatches<InvoiceIndexRow>()
    const index = original.map(item => ({...item}))
    for (const row of index) matches.add(row,row)
    const assets: BatchEntry[] = []
    const bills: Bill[] = []
    const ids = new Set(original.map(row => row.id))
    const states = new Map<string,string>()
    for (const entry of entries) {
      const {bill,invoice,previous,progress} = entry
      assertFen(bill.amountFen)
      billMonth(bill.date)
      if (bill.categoryId && !known.has(bill.categoryId)) throw new Error("类别已移除，请重新选择")
      let row = matches.find(invoice)
      if (previous?.id !== (row && ids.has(row.id) ? row.id : undefined) ||
          (previous && !states.has(previous.id) && JSON.stringify(row?.progress)!==JSON.stringify(previous.progress))) {
        throw new Error("发票或报销状态已在其他窗口更改，请重新导入核对")
      }
      if (!row) {
        const {id,contentHash,invoiceNumber,fileName,mime} = invoice
        if (!/^[a-zA-Z0-9_-]+$/.test(id) || id === "index" || index.some(r => r.id === id)
          || !contentHash || !entry.source.size) throw new Error("发票文件或标识无效")
        row = {id,contentHash,invoiceNumber,fileName,mime,progress}
        index.push(row)
        assets.push(entry)
      }
      matches.add(invoice,row)
      if (previous && (previous.progress?.state==="paid" || claims.some(c=>c.invoiceIds.includes(previous.id))))
        throw new Error("已到账或已关联报销单的发票不能追加支出")
      if (progress) {
        checkProgress(progress)
        if (progress.paidFen!==null) throw new Error("批量导入只支持全额到账")
      }
      const state=JSON.stringify(progress)
      if (states.has(row.id) && states.get(row.id)!==state) throw new Error("同张发票请使用一致的报销状态")
      states.set(row.id,state)
      row.progress=progress
      if (entry.original && (!entry.original.needsInvoice || entry.original.invoiceId || entry.original.id !== bill.id || entry.original.date !== bill.date)) {
        throw new Error("补票目标不正确")
      }
      const linked = {...bill,invoiceId:row.id}
      delete linked.needsInvoice
      delete linked.progress
      bills.push(linked)
    }
    claimsFrom(claims,index)
    const undo: Array<() => Promise<void>> = []
    try {
      for (const {invoice,source} of assets) {
        const {id,fileName,mime} = invoice
        await this.saveInvoiceBytes(id,fileName,mime,new Uint8Array(await source.arrayBuffer()))
        undo.push(() => this.removeInvoiceAsset(id,fileName,mime))
        await this.writeInvoiceMeta(invoice)
        undo.push(() => this.port.remove(invoiceFile(id)!))
      }
      const latest = await this.requireRegister()
      if (JSON.stringify([latest.value,latest.claims]) !== JSON.stringify([original,claims])) throw new Error("发票清单已更改，请重新核对")
      await this.writeRegister(index,claims)
      undo.push(() => original.length || claims.length
        ? this.writeRegister(original,claims)
        : this.port.remove(INVOICE_INDEX_FILE))
      await this.writeSplit(bills,entries.flatMap(e=>e.original ? [e.original] : []))
    } catch (e) {
      let failed = false
      for (const action of undo.reverse()) {
        try { await action() } catch { failed = true }
      }
      if (failed) throw new Error("部分文件回退失败，请先检查账本和发票再重试")
      throw e
    }
  }

  /** 拆票或批量新增时每月只写一次。跨月写入失败时按原样回退。 */
  async saveSplit(rows: readonly Bill[]) {
    const invoices=new Set(rows.map(r=>r.invoiceId).filter(Boolean))
    if (invoices.size) {
      const {claims,value}=await this.requireRegister()
      if (claims.some(c=>c.invoiceIds.some(id=>invoices.has(id))) || value.some(i=>invoices.has(i.id) && i.progress?.state==="paid"))
        throw new Error("已到账或已关联报销单的发票不能追加支出")
    }
    await this.writeSplit(rows,[])
  }

  private async writeSplit(rows: readonly Bill[], originals: readonly Bill[]) {
    const index = await this.readIndex()
    if (index.broken || index.issues.length) throw new Error("无法读取账单月份索引")
    for (const row of rows) this.checkManual(row)
    const check=normalizeBills({bills:rows},"账单")
    if (check.issues.length) throw new Error(check.issues[0].reason)
    for (const old of originals) await this.checkExpenseLink(old,rows.find(b=>b.id===old.id))
    await this.checkTrips(rows)
    if (new Set(rows.map(b=>b.id)).size !== rows.length) throw new Error("同一账单不能重复补票")
    const grouped = new Map<string, Bill[]>()
    for (const row of rows) {
      assertFen(row.amountFen)
      const month = billMonth(row.date)
      const list = grouped.get(month) ?? []
      list.push(row)
      grouped.set(month, list)
    }
    const months = new Set(index.months)
    const undo: Array<() => Promise<void>> = []
    try {
      for (const [month, items] of grouped) {
        const file = monthFile(month)
        const old = await this.requireBills(file, "保存已取消", !months.has(month))
        const ids = new Set(items.map(b => b.id))
        const edits = originals.filter(b=>b.date.slice(0,7)===month)
        for (const original of edits) checkOriginal(original,old)
        if (old.some(b => ids.has(b.id) && !edits.some(e=>e.id===b.id))) throw new Error("账单已存在，请刷新后重试")
        const bills = [...old.filter(b=>!ids.has(b.id)), ...items]
        await this.port.write(file, { version: 1, bills })
        undo.push(() => old.length || index.months.includes(month)
          ? this.port.write(file, { version: 1, bills: old }) : this.port.remove(file))
        months.add(month)
      }
      if (months.size !== index.months.length) {
        await this.port.write(BILL_INDEX_FILE, { version: 1, months: [...months].sort() })
      }
    } catch (e) {
      const results = await Promise.allSettled(undo.map(action => action()))
      if (results.some(r => r.status === "rejected")) throw new Error("保存未完成，回退失败，请核对账单")
      throw e
    }
  }

  /** 只改日期所在月，该月删空后才从月份索引里去掉；发票无人引用时一并删掉 */
  async deleteBill(id: string, date: string, original?: Bill): Promise<void> {
    this.checkManual({id})
    const month = billMonth(date)
    const file = monthFile(month)
    const index = await this.readIndex()
    if (index.broken) throw new Error("无法读取账单月份索引，已取消删除")
    const months = index.months
    const bills = await this.requireBills(file, "已取消删除", !months.includes(month))
    if (original) checkOriginal(original, bills)
    const removed = bills.find((item) => item.id === id)
    if (removed) await this.checkExpenseLink(removed)
    if (removed?.invoiceId) await this.checkUnlink(removed)
    const next = bills.filter((item) => item.id !== id)
    if (next.length === bills.length) return
    if (next.length > 0) {
      await this.port.write(file, { version: 1, bills: next })
    } else {
      await this.port.remove(file)
      const remaining = months.filter((item) => item !== month)
      if (remaining.length !== months.length) {
        await this.port.write(BILL_INDEX_FILE, { version: 1, months: remaining })
      }
    }
    if (!removed) return
    if (removed.invoiceId) await this.releaseInvoice(removed.invoiceId)
    for (const a of removed.attachments ?? []) await this.removeAttachment(a.id)
  }

  async loadInvoice(id: string): Promise<Stored<InvoiceMeta | null>> {
    const file = invoiceFile(id)
    if (!file) return { value: null, issues: [{ file: `invoices/${id}.json`, reason: "发票 id 不能作为文件名" }] }
    const parsed = await this.readDocument(file)
    if (parsed.broken) return { value: null, issues: parsed.issues }
    if (parsed.value === undefined) return { value: null, issues: [] }
    return normalizeInvoice(parsed.value, file)
  }

  async saveInvoice(invoice: InvoiceMeta): Promise<void> {
    await this.writeInvoiceMeta(invoice)
    await this.upsertInvoiceIndex(invoice)
  }

  private async writeInvoiceMeta(invoice: InvoiceMeta) {
    const file = invoiceFile(invoice.id)
    if (!file) throw new Error("发票 id 不能作为文件名")
    await this.port.write(file, {
      version: 1,
      id: invoice.id,
      fileName: invoice.fileName,
      mime: invoice.mime,
      contentHash: invoice.contentHash,
      invoiceNumber: invoice.invoiceNumber,
      text: invoice.text,
    })
  }

  async loadInvoiceIndex() {
    const parsed = await this.readDocument(INVOICE_INDEX_FILE)
    const index = normalizeInvoiceIndex(parsed.value, INVOICE_INDEX_FILE)
    const issues = [...parsed.issues,...index.issues]
    let claims:Claim[] = []
    try {
      if (parsed.value) claims = claimsFrom((parsed.value as {claims:unknown}).claims,index.value)
    } catch (e) { issues.push({file:INVOICE_INDEX_FILE,reason:(e as Error).message}) }
    return {value:index.value,issues,claims}
  }

  private async requireRegister() {
    const index = await this.loadInvoiceIndex()
    if (index.issues.length) throw new Error("发票索引读取失败，操作已取消")
    return index
  }

  private writeRegister(invoices:InvoiceIndexRow[], claims:Claim[]) {
    claimsFrom(claims,invoices)
    return this.port.write(INVOICE_INDEX_FILE, {version:5,invoices,claims})
  }

  private async checkUnlink(bill:Bill) {
    const {claims,value} = await this.requireRegister()
    if (value.find(i=>i.id===bill.invoiceId)?.progress?.state==="paid") throw new Error("请先撤销发票到账")
    if (claims.some(c=>c.invoiceIds.includes(bill.invoiceId))) {
      throw new Error("发票已关联报销单，请先在报销单中移除或解除关联")
    }
  }

  /** 进度从报销单实时取得，解除关联后恢复原独立进度。 */
  async changeClaim(next:Claim|null, original?:Claim) {
    const {value:rows,claims} = await this.requireRegister()
    const old = claims.find(c=>c.id===(original?.id ?? next?.id))
    if (JSON.stringify(old)!==JSON.stringify(original) || (original && next && next.id!==original.id)) {
      throw new Error("报销单已更改，请刷新后重试")
    }
    const kept = claims.filter(c=>c!==old)
    if (old && (old.state==="paid" || old.state==="submitted")) {
      const composition=(c:Claim)=>JSON.stringify([c.trips,c.invoiceIds,c.lines,c.requestedFen,c.supplementOf])
      if (next ? composition(old)!==composition(next) : old.state==="paid") {
        throw new Error(old.state==="paid" ? "请先撤销到账再删除或变更关联费用" : "已提交的费用已固定，请补报或将进度改回待提交后保存")
      }
    }
    if (next) {
      kept.unshift(next)
      claimsFrom(kept,rows)
      const bills=await this.loadBills(undefined,undefined,{claims,issues:[]})
      if (bills.issues.length) throw new Error("无法核对关联账单")
      const trips=next.trips.length ? await this.loadTrips() : []
      checkLinks([next],bills.value,new Set(trips.map(t=>t.id)))
      accounting(bills.value,rows,kept)
      const latest=await this.requireRegister()
      if (JSON.stringify([latest.value,latest.claims])!==JSON.stringify([rows,claims])) throw new Error("报销记录已更改，请刷新后重试")
    }
    await this.writeRegister(rows,kept)
  }

  async loadTrips():Promise<Trip[]> {
    const doc = await this.readDocument("trips.json")
    if (doc.broken) throw new Error("行程读取失败")
    return doc.value === undefined ? [] : tripsFrom((doc.value as {trips:unknown}).trips)
  }

  async changeTrip(next:Trip|null, original?:Trip) {
    const trips = await this.loadTrips()
    const old = trips.find(t=>t.id===(original?.id ?? next?.id))
    if (JSON.stringify(old)!==JSON.stringify(original) || (original && next && original.id!==next.id)) {
      throw new Error("行程已更改，请刷新后重试")
    }
    if (!next) {
      const register=await this.requireRegister()
      if (register.claims.some(c=>c.trips.some(t=>t.id===old?.id))) throw new Error("请先解除报销单与行程的关联")
      const bills = await this.loadBills(undefined,undefined,register)
      if (bills.issues.length || bills.value.some(b=>b.tripId===old?.id)) throw new Error("请先解除账单与行程的关联")
    }
    const kept = trips.filter(t=>t!==old)
    if (next) kept.unshift(next)
    await this.port.write("trips.json",{version:2,trips:tripsFrom(kept)})
  }

  readAttachment(id:string) { return this.port.readBytes(attachmentPath(id)) }
  removeAttachment(id:string) { return this.port.removeBytes(attachmentPath(id)) }

  async withAttachments(entries:readonly Attachment[], sources:Map<string,File>, save:()=>Promise<void>) {
    const created:string[] = []
    try {
      for (const entry of entries) {
        const source = sources.get(entry.id)
        if (!source) continue
        if (!source.size || source.size!==entry.size) throw new Error("附件为空或已改变")
        await this.port.writeBytes(attachmentPath(entry.id),new Uint8Array(await source.arrayBuffer()))
        created.push(entry.id)
      }
      await save()
    } catch (e) {
      await Promise.allSettled(created.map(id=>this.removeAttachment(id)))
      throw e
    }
  }

  /** 一个批次只写一次，筛选结果过期或索引损坏时不做部分更新 */
  async setProgress(ids:readonly string[], progress:Progress|null, before?:readonly InvoiceIndexRow[]) {
    const selected=new Set(ids)
    if (!selected.size) return 0
    if (progress) checkProgress(progress)
    if (progress?.paidFen!=null && selected.size!==1) throw new Error("部分回款请逐张发票填写")
    const {value,claims}=await this.requireRegister()
    if (claims.some(c=>c.invoiceIds.some(id=>selected.has(id)))) throw new Error("关联发票的进度由报销单管理")
    const snapshot=new Map(before?.map(i=>[i.id,i.progress]))
    const targets=new Set(selected)
    let count=0
    const rows=value.map(row=>{
      if (!selected.delete(row.id)) return row
      if (before && JSON.stringify(snapshot.get(row.id))!==JSON.stringify(row.progress)) throw new Error("进度已更改，请刷新后重试")
      if (JSON.stringify(row.progress)===JSON.stringify(progress)) return row
      count++
      return {...row,progress}
    })
    if (selected.size) throw new Error("部分发票已移除，请刷新后重试")
    if (!count) return 0
    if (progress?.state==="paid") {
      const bills=await this.loadBills(undefined,undefined,{claims,issues:[]})
      if (bills.issues.length) throw new Error("无法核对发票支出")
      const expenses=new Set(bills.value.filter(b=>b.type==="expense").map(b=>b.invoiceId))
      if ([...targets].some(id=>!expenses.has(id))) throw new Error("发票缺少对应支出，无法登记到账")
      accounting(bills.value,rows,claims)
      const latest=await this.requireRegister()
      if (JSON.stringify([latest.value,latest.claims])!==JSON.stringify([value,claims])) throw new Error("报销记录已更改，请刷新后重试")
    }
    await this.writeRegister(rows,claims)
    return count
  }

  private async requireInvoiceIndex() {
    return (await this.requireRegister()).value
  }

  /** 只读索引元数据，按哈希或号码找已有发票 */
  async findInvoiceDuplicate(
    contentHash: string,
    invoiceNumber: string,
  ): Promise<InvoiceIndexRow | null> {
    const index = await this.requireInvoiceIndex()
    const matches = new InvoiceMatches<InvoiceIndexRow>()
    for (const row of index) matches.add(row,row)
    return matches.find({contentHash,invoiceNumber}) ?? null
  }

  async saveInvoiceBytes(id: string, fileName: string, mime: string, bytes: Uint8Array): Promise<void> {
    const ext = fileExt(fileName, mime)
    await this.port.writeBytes(`files/${id}.${ext}`, bytes)
  }

  async readInvoiceBytes(id: string, fileName: string, mime: string): Promise<Uint8Array | null> {
    const ext = fileExt(fileName, mime)
    return this.port.readBytes(`files/${id}.${ext}`)
  }

  async removeInvoiceAsset(id: string, fileName: string, mime: string): Promise<void> {
    const ext = fileExt(fileName, mime)
    await this.port.removeBytes(`files/${id}.${ext}`)
  }

  /** 按 listLibraryPaths 读出全部条目，供整库打包 */
  async readLibraryEntries(): Promise<
    { path: string, kind: "json" | "bytes", payload: Uint8Array | unknown }[]
  > {
    const paths = await this.listLibraryPaths()
    const entries: { path: string, kind: "json" | "bytes", payload: Uint8Array | unknown }[] = []
    for (const path of paths) {
      if (isAsset(path)) {
        const bytes = await this.port.readBytes(path)
        if (!bytes?.length) throw new Error("未找到发票原件 " + path)
        entries.push({ path, kind: "bytes", payload: bytes })
        continue
      }
      const payload = await this.port.read(path)
      if (payload == null || payload === "") {
        if (path.includes("/") && !path.endsWith("/index.json")) throw new Error("账本文件缺失 " + path)
        continue
      }
      entries.push({ path, kind: "json", payload })
    }
    return entries
  }

  /** 列出整库路径，只凭索引和固定 JSON 名，不扫目录 */
  async listLibraryPaths(): Promise<string[]> {
    const paths: string[] = [...ROOT_JSON]
    const months = await this.readIndex()
    if (months.broken || months.issues.length) throw new Error("月份索引读取失败")
    for (const month of months.months) {
      const file = monthFile(month)
      paths.push(file)
      for (const b of await this.requireBills(file,"无法读取备份")) {
        for (const a of b.attachments ?? []) paths.push(attachmentPath(a.id))
      }
    }
    for (const row of await this.requireInvoiceIndex()) {
      paths.push(invoiceFile(row.id) ?? "")
      paths.push(`files/${row.id}.${fileExt(row.fileName, row.mime)}`)
    }
    return paths.filter((item) => item.length > 0)
  }

  /**
   * 确认后整本替换
   * 备份里有的写入，当前有而备份没有的删掉
   */
  async restoreLibrary(entries: readonly BackupEntry[]): Promise<void> {
    validateBackup(entries)
    const before = await this.readLibraryEntries()
    const old = new Map(before.map(item => [item.path,item]))
    const next = new Map(entries.map(item => [item.path,item]))
    const changed: string[] = []
    const apply = async (path: string, entry?: BackupEntry) => {
      if (entry?.kind === "bytes") return this.port.writeBytes(path, entry.payload as Uint8Array)
      if (entry) return this.port.write(path, entry.payload)
      return isAsset(path) ? this.port.removeBytes(path) : this.port.remove(path)
    }
    try {
      for (const path of new Set([...next.keys(), ...old.keys()])) {
        assertRelativeStoragePath(path)
        await apply(path, next.get(path))
        changed.push(path)
      }
    } catch (e) {
      let failed = false
      for (const path of changed.reverse()) {
        try { await apply(path, old.get(path)) } catch { failed = true }
      }
      if (failed) throw new Error("恢复和回退均未完成，请检查存储空间后重新恢复")
      throw e
    }
  }

  /** 返回引用某张发票的全部账单 */
  async billsReferencingInvoice(invoiceId: string): Promise<Bill[]> {
    const loaded = await this.loadBills()
    if (loaded.issues.length) throw new Error("账单读取不完整，无法确认发票引用")
    return loaded.value.filter((bill) => bill.invoiceId === invoiceId)
  }

  private async upsertInvoiceIndex(invoice: InvoiceMeta): Promise<void> {
    const {value:index,claims} = await this.requireRegister()
    const rows = index.filter((item) => item.id !== invoice.id)
    rows.push({
      id: invoice.id,
      progress: rows.length===index.length ? draftProgress() : index.find(item=>item.id===invoice.id)!.progress,
      contentHash: invoice.contentHash,
      invoiceNumber: invoice.invoiceNumber,
      fileName: invoice.fileName,
      mime: invoice.mime,
    })
    rows.sort((left, right) => left.id.localeCompare(right.id))
    await this.writeRegister(rows,claims)
  }

  private async removeFromInvoiceIndex(id: string): Promise<void> {
    const {value:index,claims} = await this.requireRegister()
    const rows = index.filter((item) => item.id !== id)
    if (rows.length === index.length) return
    await this.writeRegister(rows,claims)
  }

  /** 没有账单再引用这张发票时，删掉元数据和原文件 */
  async releaseInvoice(invoiceId: string): Promise<void> {
    if (!invoiceId) return
    const refs = await this.billsReferencingInvoice(invoiceId)
    if (refs.length > 0) return
    const loaded = await this.loadInvoice(invoiceId)
    const file = invoiceFile(invoiceId)
    if (file) await this.port.remove(file)
    if (loaded.value) {
      await this.removeInvoiceAsset(invoiceId, loaded.value.fileName, loaded.value.mime)
    }
    await this.removeFromInvoiceIndex(invoiceId)
  }

  async searchBills(query: BillQuery): Promise<Stored<Bill[]>> {
    const loaded = await this.prepare(query)
    return {
      value: filterBills(loaded.bills, loaded.categories, loaded.invoices, query),
      issues: loaded.issues,
    }
  }

  async summarize(query: BillQuery): Promise<Stored<BillSummary>> {
    const [register,settings,categories]=await Promise.all([this.loadInvoiceIndex(),this.loadSettings(),this.loadCategories()])
    const list=await this.loadBills(undefined,undefined,register)
    const {refunds,recovered}=accounting(list.value,register.value,register.claims)
    const rows=metricBills([...list.value,...refunds],recovered,settings.value.basis)
    return {
      value: summarizeBills(rows,categories.value,register.value,query),
      issues: [...list.issues,...categories.issues,...settings.issues],
    }
  }

  /** 搜索只需要索引中的号码和文件名，无需逐张读发票正文。 */
  private async prepare(query: BillQuery): Promise<{
    bills: Bill[]
    categories: Category[]
    invoices: InvoiceIndexRow[]
    issues: ReadIssue[]
  }> {
    const invoices=await this.loadInvoiceIndex()
    const bills = await this.loadBills(query,undefined,invoices)
    const categories = await this.loadCategories()
    return {
      bills: bills.value,
      categories: categories.value,
      invoices: invoices.value,
      issues: [...bills.issues, ...categories.issues],
    }
  }

  private async readIndex(): Promise<{ months: string[], issues: ReadIssue[], broken: boolean }> {
    const parsed = await this.readDocument(BILL_INDEX_FILE)
    if (parsed.broken) return { months: [], issues: parsed.issues, broken: true }
    const normalized = normalizeMonths(parsed.value, BILL_INDEX_FILE)
    return {
      months: normalized.value,
      issues: [...parsed.issues, ...normalized.issues],
      broken: normalized.broken,
    }
  }

  private async requireBills(file: string, action: string, allowMissing = false): Promise<Bill[]> {
    const parsed = await this.readDocument(file)
    if (parsed.broken) throw new Error(`无法读取 ${file}，${action}`)
    if (!allowMissing && parsed.value === undefined) throw new Error(`月份文件缺失，请等待同步完成，${action}`)
    const normalized = normalizeBills(parsed.value, file)
    if (normalized.broken || normalized.issues.length) throw new Error(`无法读取 ${file}，${action}`)
    return normalized.value
  }

  /** 同时接受对象和 JSON 字符串，文件不存在不是错误 */
  private async readDocument(name: string): Promise<DocumentRead> {
    let raw: unknown
    try {
      raw = await this.port.read(name)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return { value: undefined, issues: [{ file: name, reason }], broken: true }
    }
    if (raw == null || raw === "") return { value: undefined, issues: [], broken: false }
    if (typeof raw === "string") {
      const text = raw.trim()
      if (!text) return { value: undefined, issues: [], broken: false }
      try {
        return { value: JSON.parse(text), issues: [], broken: false }
      } catch {
        return { value: undefined, issues: [{ file: name, reason: "JSON 无法解析" }], broken: true }
      }
    }
    return { value: raw, issues: [], broken: false }
  }

}

/** 用 UTC 核对真实日历，避免把 2 月 31 日写成月份文件 */
function billMonth(date: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(date)
  if (!match) throw new Error("账单日期必须是 YYYY-MM-DD")
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utc = new Date(Date.UTC(year, month - 1, day))
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    throw new Error("账单日期必须是 YYYY-MM-DD")
  }
  return `${match[1]}-${match[2]}`
}

function monthFile(month: string): string {
  return `bills/${month}.json`
}

export function sameBill(original: Bill, latest: Bill | undefined) {
  return !!latest && original.id === latest.id && original.date === latest.date &&
    original.amountFen === latest.amountFen && original.type === latest.type &&
    original.categoryId === latest.categoryId && original.categorySource === latest.categorySource &&
    original.remark === latest.remark && original.invoiceId === latest.invoiceId &&
    original.tripId === latest.tripId && !!original.needsInvoice === !!latest.needsInvoice &&
    JSON.stringify(original.progress)===JSON.stringify(latest.progress) &&
    JSON.stringify(original.attachments ?? []) === JSON.stringify(latest.attachments ?? [])
}

function checkOriginal(original: Bill, rows: Bill[]) {
  if (!sameBill(original, rows.find(item => item.id === original.id))) {
    throw new Error("这笔账单已在其他设备或窗口修改或删除。请关闭面板并重新打开最新账单")
  }
}

function invoiceFile(id: string): string | null {
  if (!id || id === "." || id === ".." || id.includes("/") || id.includes("\\")) return null
  return `invoices/${id}.json`
}
