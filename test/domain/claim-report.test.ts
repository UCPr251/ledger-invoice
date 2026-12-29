import {draftProgress} from "../../src/domain/bills/workflow.ts"
import assert from "node:assert/strict"
import {describe,it} from "node:test"
import {PDFDocument} from "pdf-lib"
import {unzipSync} from "fflate"
import {claimText,claimReport,tripTotals,breakdown} from "../../src/domain/bills/claim-report.ts"
import {indexClaimBills,indexClaims} from "../../src/domain/bills/workflow.ts"
import {pendingByTrip} from "../../src/domain/bills/allowance.ts"
import {packageInvoices} from "../../src/domain/invoices/export-pack.ts"
import {invoiceGroups} from "../../src/domain/invoices/register.ts"
import {uppercaseYuan} from "../../src/domain/money/uppercase.ts"
import {sampleCategories} from "../../src/storage/sample.ts"
import type {Bill,Claim,Trip} from "../../src/domain/model.ts"

const trip:Trip={id:"t",name:"出差",from:"2026-11-30",to:"2026-12-01",note:"客户现场"}
const claim:Claim={id:"one",name:"跨月",state:"submitted",trips:[trip],invoiceIds:["a","b"],
  lines:[
    {kind:"allowance",name:"差补",tripId:trip.id,dates:{"2026-11-30":2,"2026-12-01":1},dailyFen:8000,note:"返程半天"},
    {kind:"expense",name:"停车",amountFen:900,note:"",billId:"p"},
    {kind:"expense",name:"行李寄存",amountFen:600,note:"",billId:"luggage"},
  ],requestedFen:25000,submittedOn:"2026-12-03",paidOn:"",paidFen:0,allowancePaidFen:0,recordIncome:false,note:""}
const categories=new Map(sampleCategories().map(c=>[c.id,c]))
function bill(id:string,invoiceId:string,categoryId:string,amountFen:number,date="2026-12-01"):Bill {
  return {id,invoiceId,categoryId,categorySource:"manual",type:"expense",date,amountFen,remark:"起点 → 终点",tripId:trip.id}
}
const bills=[bill("end","a","taxi",2000),bill("start","a","metro",200,"2026-11-30"),
  bill("train","b","rail",10000),bill("p","","parking",900),bill("luggage","","parking",600),bill("irrelevant","c","hotel",90000)]
const invoices=["a","b","c"].map(id=>({id,fileName:"同名.pdf",mime:"application/pdf",contentHash:id,invoiceNumber:id,progress:draftProgress()}))
const invoiceMap=new Map(invoices.map(row=>[row.id,row]))

describe("claim detail",()=>{
  it("uses entire split invoices, attributed expenses and linked costs once, independently of the claim amount",()=>{
    const report=claimReport(claim,bills,categories)
    assert.equal(report.invoiceFen,12200)
    assert.equal(report.expenseFen,1500)
    assert.equal(report.allowanceFen,12000)
    assert.equal(report.totalFen,25700)
    assert.deepEqual(report.groups.map(g=>[g.name,g.amountFen]),[["城际交通",10000],["市内交通",2200],["自驾用车",1500]])
    assert.match(breakdown(report.groups[1]),/打车 20.00.*地铁 2.00/)
    assert.deepEqual(report.receipts.get("a"),{number:1,count:2,amountFen:2200})
    assert.deepEqual(report.daily.map(d=>[d.date,d.amountFen]),[["2026-11-30",200],["2026-12-01",13500]])
    assert.equal(report.extras.length,1)
    assert.equal(report.incomplete,false)
    const text=claimText(claim,report,tripTotals(claim,bills,new Map()))
    assert.match(text,/2 天/)
    assert.match(text,/80.00 元\/天 × 1.5 天/)
    assert.match(text,/起点 → 终点/)
    assert.match(text,/费用合计\t257.00/)
    assert.match(text,/申请金额\t250.00\t贰佰伍拾元整/)
    assert.ok(!text.includes("酒店"))
  })

  it("handles allowance-only claims, missing invoice bills and unclassified expenses",()=>{
    const costs=claimReport({...claim,lines:[claim.lines[0]],invoiceIds:[]},bills,categories)
    assert.equal(costs.totalFen,12000)
    assert.equal(costs.daily.length,0)
    assert.equal(costs.receipts.size,0)
    const partial=claimReport(claim,bills.slice(1).filter(b=>b.invoiceId!=="a"),new Map())
    assert.equal(partial.incomplete,true)
    assert.equal(partial.groups[0].name,"未分类")
  })

  it("indexes links in both directions without confusing income with reimbursable spending",()=>{
    const other={...claim,id:"two",invoiceIds:["c"],lines:[]}
    const index=indexClaims([other,claim])
    assert.deepEqual(index.byTrip.get("t"),[other,claim])
    assert.equal(index.byInvoice.get("b"),claim)
    assert.equal(index.byExpense.get("p"),claim)
    const manual={...bill("subsidy","","allowance",12000),type:"income" as const}
    const linked=indexClaimBills([...bills,manual],index)
    assert.deepEqual(linked.byClaim.get("one"),bills.slice(0,5))
    assert.deepEqual(linked.byClaim.get("two"),[bills[5]])
    assert.deepEqual(linked.allowances.get("t"),[manual])
    const groups=invoiceGroups([...bills,{...bills[0],id:"other",tripId:"t2"}],invoices,{from:"",to:""})
    const pending=pendingByTrip(groups,new Map())
    assert.equal(pending.get("t")?.filter(g=>g.invoice.id==="a").length,1)
    assert.equal(pending.get("t2")?.length,1)
    assert.equal(pendingByTrip(groups,index.byInvoice).size,0)
  })

  it("formats uppercase yuan using integer fen across zeroes and four-digit boundaries",()=>{
    for (const [fen,text] of [[0,"零元整"],[9,"零元玖分"],[10,"零元壹角"],[101,"壹元零壹分"],
      [325100,"叁仟贰佰伍拾壹元整"],[1000100,"壹万零壹元整"],[10000000108,"壹亿零壹元零捌分"]] as const) {
      assert.equal(uppercaseYuan(fen),text)
    }
    assert.throws(()=>uppercaseYuan(1.1))
  })
})

describe("exporting a complete claim",()=>{
  it("preserves invoice order, handles duplicate names and exports each original once",async()=>{
    const originals=new Map<string,Uint8Array>()
    for (const id of claim.invoiceIds) {
      const pdf=await PDFDocument.create()
      pdf.addPage([id==="a"?101:202,100])
      originals.set(id,await pdf.save())
    }
    const order=["b","a","b"]
    const read=async (meta:{id:string})=>originals.get(meta.id) ?? null
    const zip=await packageInvoices("zip",order,invoiceMap,read)
    assert.equal(zip.count,2)
    const files=unzipSync(zip.bytes)
    assert.deepEqual(files["001-同名.pdf"],originals.get("b"))
    assert.deepEqual(files["002-同名.pdf"],originals.get("a"))
    const merged=await packageInvoices("pdf",order,invoiceMap,read)
    assert.deepEqual((await PDFDocument.load(merged.bytes)).getPages().map(p=>p.getWidth()),[202,101])
  })
  it("rejects empty claims, missing originals, absent references and partial merges",async()=>{
    await assert.rejects(packageInvoices("zip",[],invoiceMap,async()=>null),/没有/)
    await assert.rejects(packageInvoices("zip",["z"],invoiceMap,async()=>null),/索引/)
    await assert.rejects(packageInvoices("zip",["a"],invoiceMap,async()=>null),/原件/)
    const pdf=await PDFDocument.create()
    pdf.addPage()
    await assert.rejects(packageInvoices("pdf",claim.invoiceIds,invoiceMap,async m=>m.id==="a"?pdf.save():new Uint8Array([0])),/ZIP/)
  })
})
