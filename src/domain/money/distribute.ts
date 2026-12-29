import {addFen,assertFen} from "./money.ts"

interface Share { id:string,amountFen:number }

/** 按权重分配整数分。最大余数法补齐尾差，余数相等按 ID 排序，保证跨设备结果一致。 */
export function distribute(rows:readonly Share[], amount:number):Share[] {
  assertFen(amount)
  const total=rows.reduce((n,r)=>addFen(n,r.amountFen),0)
  if (!amount || amount===total) return rows.map(r=>({id:r.id,amountFen:amount ? r.amountFen : 0}))
  if (!total) throw new Error("没有可分摊的费用")
  const parts=rows.map(b=>{
    const product=BigInt(amount)*BigInt(b.amountFen)
    return {id:b.id,amountFen:Number(product/BigInt(total)),rest:product%BigInt(total)}
  })
  const left=amount-parts.reduce((sum,a)=>sum+a.amountFen,0)
  parts.sort((a,b)=>a.rest===b.rest ? (a.id<b.id ? -1 : 1) : a.rest>b.rest ? -1 : 1)
  return parts.map(({id,amountFen},i)=>({id,amountFen:amountFen+(i<left ? 1 : 0)}))
}
