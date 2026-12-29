import { accounting, metricBills } from "@/domain/bills/accounting.ts"
import { indexReviewBills } from "./invoice-review.ts"
import { useBasisPreference } from "./basis-preference.ts"
import { useLocalDay } from "./local-day.ts"
import type { ClaimEditorOptions } from "./claim-draft.ts"
import { claimAdditions, planClaimTrips, supplementTrips } from "@/domain/bills/claim-costs.ts"
import { tripTotals } from "@/domain/bills/claim-report.ts"
import { allowanceUsage, tripLabel } from "@/domain/bills/trip-days.ts"
import { indexClaimBills } from "@/domain/bills/workflow.ts"
import { checkLinks, defaultAllowance, pendingByTrip, pendingExpenses } from "@/domain/bills/allowance.ts"
import { computed, inject, markRaw, reactive, ref, shallowRef, type InjectionKey } from "vue"
import { monthRange } from "@/domain/bills/dates.ts"
import { defaults, type Features, type Trip, type Claim, type ClaimTrip } from "@/domain/model.ts"
import type { Bill, BillType, Category, CustomIcon, Rule, InvoiceDatePreference } from "@/domain/model.ts"
import type { InvoiceIndexRow } from "@/storage/normalize.ts"
import type { LedgerRepository } from "@/storage/repository.ts"
import { invoiceGroups, newest, type Status } from "@/domain/invoices/register.ts"
import { formatFen } from "@/domain/money/money.ts"
import { dropPendingInvoice, importInvoiceFile, type ImportInvoiceResult } from "@/services/invoice-flow.ts"

type Page = "month" | "bills" | "invoices" | "trips" | "claims" | "manage"
export type SaveFile = (bytes: Uint8Array, name: string, mime: string) => Promise<void>

export function money(fen: number) {
  return "¥" + formatFen(fen).replace(/\B(?=(\d{3})+\.)/g, ",")
}

export function message(e: unknown) {
  return e instanceof Error ? e.message : String((e as {msg?: string})?.msg || e)
}

export function createLedger(repo: LedgerRepository, bookName: () => string, saveFile?: SaveFile) {
  const page = ref<Page>("month")
  const today = useLocalDay()
  const month = ref(today.value.slice(0, 7))
  const period = ref({ from: "", to: "" })
  const features = shallowRef<Features>({...defaults})
  const allowance=shallowRef(defaultAllowance())
  const claimId=ref("")
  const peekClaimId=ref("")
  const {basis, setBasis, beginRead} = useBasisPreference(
    mode => repo.saveSettings({basis:mode}),
    error => notify("收支方式保存失败，已恢复原设置 · " + message(error)),
  )
  const claimEditor=shallowRef<ClaimEditorOptions|null>(null)
  const claims = shallowRef<Claim[]>([])
  const trips = shallowRef<Trip[]>([])
  const tripId = ref("")
  const showMissing = ref(false)
  const billFilter = reactive({ category: "", exact: false, type: "" as BillType | "" })
  const status = ref<Status>("all")
  const bills = shallowRef<Bill[]>([])
  const categories = shallowRef<Category[]>([])
  const icons = shallowRef<CustomIcon[]>([])
  const rules = shallowRef<Rule[]>([])
  const invoices = shallowRef<InvoiceIndexRow[]>([])
  const finance=shallowRef(accounting([],[],[]))
  const claimIndex=computed(()=>finance.value.owners)
  const cashBills=computed(()=>finance.value.refunds.length ? [...bills.value,...finance.value.refunds].sort(newest) : bills.value)
  const visibleBills=computed(()=>basis.value==="cash" ? cashBills.value : bills.value)
  const pendingBare=computed(()=>pendingExpenses(bills.value,claimIndex.value.byExpense))
  function measure(list:readonly Bill[], mode=basis.value) {
    return metricBills(list,finance.value.recovered,mode)
  }
  const groups=computed(()=>invoiceGroups(bills.value,invoices.value,{from:"",to:""}))
  const pendingInvoices=computed(()=>pendingByTrip(groups.value,claimIndex.value.byInvoice))
  const claimBills=computed(()=>indexClaimBills(bills.value,claimIndex.value))
  const tripMap=computed(()=>new Map(trips.value.map(t=>[t.id,t])))
  const pending=computed(()=>({invoices:pendingInvoices.value,expenses:pendingBare.value}))
  const usage=computed(()=>allowanceUsage(claims.value))
  const contributions=computed(()=>new Map(claims.value.map(c=>[
    c.id,tripTotals(c,claimBills.value.byClaim.get(c.id) ?? [],finance.value.recovered),
  ])))
  const additions=computed(()=>new Map(claims.value.filter(c=>c.trips.length && c.state!=="returned").map(c=>[
    c.id,claimAdditions(c,pending.value),
  ])))

  function claimTrips(trips:ClaimTrip[],source?:Claim) {
    if (source) {
      const routes=supplementTrips(trips,pending.value)
      claimEditor.value={routes,supplementOf:source.supplementOf ?? [source.id]}
      return
    }
    const {routes,supplementOf}=planClaimTrips(trips,claimIndex.value,today.value)
    claimEditor.value={routes,supplementOf}
  }
  const budget = ref<number | null>(null)
  const invoiceDate = ref<InvoiceDatePreference>("actual")
  const error = ref("")
  const toast = ref("")
  const ready = ref(false)
  const importing = ref(false)
  const batchFiles = shallowRef<File[] | null>(null)
  const editor = shallowRef<{ bill?: Bill, seed?: ImportInvoiceResult } | null>(null)
  let timer: ReturnType<typeof setTimeout>
  let sequence = 0

  function notify(text: string) {
    clearTimeout(timer)
    toast.value = text
    timer = setTimeout(() => { toast.value = "" }, 2800)
  }

  function resetFilters(forMonth = false, filter: Status = "all", trip = "") {
    tripId.value = trip
    period.value = forMonth ? monthRange(month.value) : { from: "", to: "" }
    status.value = filter
    billFilter.category = billFilter.type = ""
    billFilter.exact = false
  }

  function navigate(target: Page, forMonth = false, filter: Status = "all", trip = "") {
    claimId.value = ""
    showMissing.value = false
    resetFilters(forMonth, filter, trip)
    page.value = target
  }

  function showTripInvoices(id: string, missing = false) {
    navigate("invoices", false, "all", id)
    showMissing.value = missing && features.value.matching
  }

  function showClaim(id:string) {
    if (!features.value.invoices || !features.value.claims) return
    if (editor.value) {peekClaimId.value=id; return}
    navigate("claims")
    claimId.value=id
  }

  let snapshot: Bill[] | undefined
  // 手动刷新、同步通知、整库恢复一律重新读盘。读盘期间不复用可能过期的快照。
  function refresh() { return reload() }
  function refreshLocal(dates: string[] = []) {
    return reload(new Set(dates.map(date => date.slice(0, 7))))
  }
  async function reload(changed?: ReadonlySet<string>) {
    const seq = ++sequence
    const applyBasis = beginRead()
    const reuse = changed && snapshot ? { bills: snapshot, changed } : undefined
    snapshot = undefined
    try {
      const register=repo.loadInvoiceIndex()
      const [cats, list, index, settings, library, patterns, routes] = await Promise.all([
        repo.loadCategories(), register.then(index=>repo.loadBills(undefined,reuse,index)), register, repo.loadSettings(), repo.loadIcons(), repo.loadRules(), repo.loadTrips(),
      ])
      if (seq !== sequence) return
      const issues = [cats, list, settings, library, patterns].flatMap(r => r.issues)
      if (issues.length) throw new Error(issues.map(i => i.file + " " + i.reason).join("、"))
      const known = new Set(index.value.map(row => row.id))
      if (list.value.some(b => b.invoiceId && !known.has(b.invoiceId))) {
        throw new Error("关联发票尚未同步完整，请稍后重试")
      }
      const flags = settings.value.features ?? {...defaults}
      const routeIds=new Set(routes.map(t=>t.id))
      if (list.value.some(b=>b.tripId && !routeIds.has(b.tripId))) throw new Error("行程尚未同步完整")
      if (!flags.trips || !routes.some(t=>t.id===tripId.value)) tripId.value = ""
      if ((!flags.trips && page.value==="trips") || (!flags.invoices && page.value==="invoices")) navigate("month")
      if (!flags.matching) showMissing.value = false
      if (!flags.invoices && (batchFiles.value || editor.value?.seed)) close()
      checkLinks(index.claims,list.value,routeIds)
      finance.value=accounting(list.value,index.value,index.claims)
      applyBasis(settings.value.basis)
      if (!flags.invoices || !flags.claims) {
        peekClaimId.value=""
        claimEditor.value=null
        if (page.value==="claims") navigate("month")
      }
      allowance.value=settings.value.allowance
      features.value = flags
      trips.value = routes
      claims.value = index.claims
      if (claimId.value && !claimIndex.value.byId.has(claimId.value)) claimId.value=""
      categories.value = cats.value
      snapshot = list.value
      bills.value = list.value.slice().reverse().sort(newest)
      budget.value = settings.value.budgetFen
      invoiceDate.value = settings.value.invoiceDate
      icons.value = library.value
      rules.value = patterns.value.sort((a, b) => a.sort - b.sort)
      invoices.value = index.value
      ready.value = true
      error.value = ""
    } catch (e) {
      if (seq === sequence) error.value = message(e)
    }
  }

  function close() {
    const seed = editor.value?.seed
    if (seed) dropPendingInvoice(repo, seed.invoice.id)
    peekClaimId.value=""
    editor.value = null
    batchFiles.value = null
    claimEditor.value=null
  }
  function edit(bill?: Bill) {
    close()
    if (bill?.refundOf) bill=bills.value.find(b=>b.id===bill?.refundOf)
    if (bill?.claimId) {
      const original=claimIndex.value.byId.get(bill.claimId)
      if (original && features.value.invoices && features.value.claims) claimEditor.value={original}
      else notify("请启用报销单后修改这笔差补收入")
      return
    }
    editor.value = { bill }
  }
  async function recognize(event: Event) {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    const file = files[0]
    input.value = ""
    if (!features.value.invoices || !file || importing.value || batchFiles.value) return
    if (files.length > 1) {
      batchFiles.value = files
      return
    }
    importing.value = true
    try {
      const seed = await importInvoiceFile(repo, file, categories.value, rules.value, true, invoiceDate.value)
      editor.value = { seed }
    } catch (e) {
      notify(message(e))
    } finally {
      importing.value = false
    }
  }
  async function saved(text: string, dates: string[]) {
    close()
    const date = dates[0]
    if (date && page.value === "month") month.value = date.slice(0, 7)
    await refreshLocal(dates)
    notify(text)
  }

  const download: SaveFile = saveFile ?? (async (bytes, name, mime) => {
    const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mime }))
    const a = document.createElement("a")
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  })
  return reactive({
    repo: markRaw(repo), bookName: computed(bookName), page, today, month, period, status, bills, categories, rules, icons, invoices, budget, ready, error,
    editor, batchFiles, invoiceDate, importing, toast, notify, navigate, refresh, refreshLocal, close, edit, recognize, saved, download,
    features, claims, trips, tripId, showTripInvoices, showMissing, billFilter, resetFilters, allowance, claimEditor, showClaim, claimId,
    claimIndex, claimBills, groups, pending, tripMap, peekClaimId, usage, contributions, additions, claimTrips,
    finance, visibleBills, basis, measure, setBasis,
    reviewIndex: computed(() => indexReviewBills(bills.value)),
    expenseClaims:computed(()=>claimIndex.value.byExpense),
    matching: computed(()=>features.value.invoices && features.value.matching),
    claiming: computed(()=>features.value.invoices && features.value.claims),
    claimMap:computed(()=>claimIndex.value.byInvoice),
    tripOptions: computed(()=>Object.fromEntries(trips.value.map(t=>[t.id,tripLabel(t)+(t.to?"":t.from>today.value?" · 待出发":" · 进行中")])) as Record<string,string>),
    categoryMap: computed(() => new Map(categories.value.map(item => [item.id, item]))),
    invoiceMap: computed(() => new Map(invoices.value.map(item => [item.id, item]))),
    dispose() { ++sequence; close(); clearTimeout(timer) },
  })
}

export const ledgerKey: InjectionKey<ReturnType<typeof createLedger>> = Symbol("ledger")
export function useLedger() {
  return inject(ledgerKey)!
}
