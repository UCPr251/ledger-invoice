import type { Allocation, Basis, Bill, Claim, Progress } from "../model.ts"
import { addFen, assertFen } from "../money/money.ts"
import { indexClaims } from "./workflow.ts"

export const refundPrefix="refund-"

export function expenseTotal(rows:readonly Bill[]) {
  return rows.reduce((sum,b)=>addFen(sum,b.amountFen),0)
}

/** 先取整分，再按余数从大到小补齐，跨设备及改变排序后仍得到同一组结果。 */
export function allocate(rows:readonly Bill[], paid:number, manual?:readonly Allocation[]):Allocation[] {
  assertFen(paid)
  const total=expenseTotal(rows)
  if (paid>total) throw new Error("实收垫付款超过实际支出，请核对到账金额和实收补贴")
  if (manual) {
    const amounts=new Map(manual.map(a=>[a.billId,a.amountFen]))
    if (manual.length!==rows.length || amounts.size!==rows.length || rows.some(b=>!amounts.has(b.id) || amounts.get(b.id)! > b.amountFen))
      throw new Error("请逐笔核对回款，每笔不能超过支出金额")
    if (manual.reduce((sum,a)=>addFen(sum,a.amountFen),0)!==paid) throw new Error("逐笔回款合计与实收垫付款不符")
    return [...manual]
  }
  if (!paid || paid===total) return rows.map(b=>({billId:b.id,amountFen:paid ? b.amountFen : 0}))
  const parts=rows.map(b=>{
    const product=BigInt(paid)*BigInt(b.amountFen)
    return {billId:b.id,amountFen:Number(product/BigInt(total)),rest:product%BigInt(total)}
  })
  const left=paid-parts.reduce((sum,a)=>sum+a.amountFen,0)
  parts.sort((a,b)=>a.rest===b.rest ? (a.billId<b.billId ? -1 : 1) : a.rest>b.rest ? -1 : 1)
  return parts.map(({billId,amountFen},i)=>({billId,amountFen:amountFen+(i<left ? 1 : 0)}))
}

/** 用整本账的支出分配回款，筛选日期或类别不改变任意一笔的分摊结果。 */
export function accounting(bills:readonly Bill[], invoices:readonly {id:string,progress:Progress|null}[], claims:readonly Claim[]) {
  const owners=indexClaims(claims)
  const independent=new Map(invoices.map(i=>[i.id,i.progress]))
  const progress=new Map<string,Progress>()
  const recovered=new Map<string,number>()
  const refunds:Bill[]=[]
  const settlements=new Map<string,{p:Progress,claim?:Claim,rows:Bill[]}>()
  for (const c of claims) if (c.state==="paid") settlements.set("claim/"+c.id,{p:c,claim:c,rows:[]})
  for (const b of bills) {
    if (b.type!=="expense") continue
    const claim=b.invoiceId ? owners.byInvoice.get(b.invoiceId) : owners.byExpense.get(b.id)
    const p=claim ?? (b.invoiceId ? independent.get(b.invoiceId) : b.progress)
    if (!p) continue
    progress.set(b.id,p)
    if (p.state!=="paid") continue
    const key=claim ? "claim/"+claim.id : b.invoiceId ? "invoice/"+b.invoiceId : "bill/"+b.id
    const group=settlements.get(key)
    if (group) group.rows.push(b)
    else settlements.set(key,{p,rows:[b]})
  }
  for (const {p,claim,rows} of settlements.values()) {
    const amount=claim ? claim.paidFen-claim.allowancePaidFen : p.paidFen ?? expenseTotal(rows)
    const amounts=new Map(allocate(rows,amount,p.allocations).map(a=>[a.billId,a.amountFen]))
    for (const b of rows) {
      const paid=amounts.get(b.id)!
      recovered.set(b.id,paid)
      if (!paid) continue
      refunds.push({
        id:refundPrefix+b.id,type:"income",date:p.paidOn,amountFen:paid,categoryId:"repayment",
        categorySource:"auto",invoiceId:"",refundOf:b.id,tripId:b.tripId,
        remark:"报销回款 · "+(b.remark || claim?.name || b.date+" 支出"),
      })
    }
  }
  return {progress,recovered,refunds,owners}
}

export type Finance=ReturnType<typeof accounting>

export function metricBills(bills:readonly Bill[], recovered:ReadonlyMap<string,number>, basis:Basis):Bill[] {
  if (basis==="cash") return [...bills]
  const result:Bill[]=[]
  for (const b of bills) {
    if (b.refundOf) continue
    const amountFen=b.amountFen-(recovered.get(b.id) ?? 0)
    if (amountFen) result.push(amountFen===b.amountFen ? b : {...b,amountFen})
  }
  return result
}
