import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { chromium, type Page } from "playwright-core"
import { createServer } from "vite"

const shots = new Map<string, Buffer>()
const capture = process.argv.includes("--screenshots")

async function screenshot(page: Page, file: string) {
  if (!capture) return
  await page.mouse.move(1, 1)
  shots.set(file, await page.screenshot({ animations: "disabled" }))
}

async function verifyLayout(page: Page) {
  const overflow = await page.evaluate(() => {
    const targets = "main,.wrap,.appbar,nav,.card,.page-heading,.range,.dates,.filters,.work-links,.batch,.summary,.invoice-row,.claim-open"
    return [...document.querySelectorAll(targets)]
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
      .map(el => el.className || el.tagName)
  })
  assert.deepEqual(overflow, [], "页面出现横向溢出")
}

async function run(page: Page, width: number, dark: boolean) {
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  page.on("console", message => {
    if (["error", "warning"].includes(message.type())) errors.push(message.text())
  })
  page.setDefaultTimeout(8000)
  await page.clock.setFixedTime(new Date("2026-12-26T08:00:00Z"))
  await page.goto("/test/preview/?" + (width < 761 ? "mobile" : "") + (dark ? "&dark" : ""))
  await page.locator(".month-tools").waitFor()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const nav = (name: string) => page.locator("nav").getByRole("button", { name, exact: true }).click()
  const basis = page.locator(".page-heading .basis-switch")
  const heading = await basis.boundingBox()
  assert.ok(heading)
  await verifyLayout(page)
  if (width === 1248) await screenshot(page, "preview.png")
  if (width === 390 && !dark) await screenshot(page, "asset/mobile.png")

  const budget = await page.locator(".budget").innerText()
  await basis.getByText("个人收支").click()
  assert.match(await page.locator(".totals").innerText(), /2,524\.20/)
  assert.equal(await page.locator(".budget").innerText(), budget)
  await page.locator(".pie-list .slice").first().press("Enter")
  assert.deepEqual(await basis.boundingBox(), heading)
  assert.equal(await basis.locator("[aria-pressed=true]").innerText(), "个人收支")
  assert.equal(await page.locator(".dates input").first().inputValue(), "2026-12-01")
  assert.match(await page.locator("button.tag.positive").innerText(), /仅此类别/)
  await page.locator(".range .bare").click()
  await verifyLayout(page)

  await nav("行程")
  assert.deepEqual(await basis.boundingBox(), heading)
  await basis.getByText("实际收支").click()
  await verifyLayout(page)
  if (width === 390 && !dark) await screenshot(page, "asset/trips.png")
  await page.locator(".work-links .tag").first().click()
  assert.equal(await page.locator(".records .record").count(), 2)
  assert.match(await page.getByRole("combobox", { name: "筛选行程" }).innerText(), /新品巡展/)
  await page.getByLabel("搜索待补票账单").fill("展板")
  assert.equal(await page.locator(".records .record").count(), 1)
  const tabs = page.locator(".invoice-tabs button")
  await tabs.first().click()
  assert.equal(await page.locator(".invoice-row").count(), 6)
  await page.locator(".invoice-row input").first().uncheck()
  await tabs.last().click()
  assert.equal(await page.getByLabel("搜索待补票账单").inputValue(), "展板")
  await tabs.first().click()
  assert.equal(await page.locator(".invoice-row input:checked").count(), 5)
  await page.locator(".range .bare").click()
  assert.equal(await page.locator(".invoice-row input:checked").count(), 11)
  await verifyLayout(page)
  if (width === 390 && !dark) await screenshot(page, "asset/invoices.png")

  await nav("报销单")
  await verifyLayout(page)
  await page.locator(".claim-open").filter({ hasText: "南京、苏州差旅费" }).click()
  await verifyLayout(page)
  if (width === 390 && dark) await screenshot(page, "asset/claims.png")
  await nav("管理")
  await verifyLayout(page)
  assert.deepEqual(errors, [])
  console.log(width, dark ? "深色" : "浅色", "页面、统计口径、筛选与跳转通过")
}

// 仅连接本次启动的内存预览，禁止将测试指向用户的思源工作空间
const server = await createServer({ logLevel: "error", server: { host: "127.0.0.1", port: 0, hmr: false } })
try {
  await server.listen()
  const baseURL = server.resolvedUrls!.local[0]
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" })
  try {
    for (const [width, dark] of [[320, true], [390, false], [390, true], [761, false], [1248, false]] as const) {
      const mobile = width < 761
      const page = await browser.newPage({
        baseURL, locale: "zh-CN", timezoneId: "Asia/Shanghai", isMobile: mobile, hasTouch: mobile,
        viewport: { width, height: width === 1248 ? 936 : 828 },
        deviceScaleFactor: width === 1248 ? 1024 / width : mobile ? 2 : 1,
      })
      await run(page, width, dark)
      await page.close()
    }
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}

// 全部通过后才用虚构数据刷新文档截图，普通检查不改写资源
for (const [path, bytes] of shots) await writeFile(path, bytes)
