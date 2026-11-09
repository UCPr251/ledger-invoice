import { createApp, markRaw, type App as VueApp } from "vue"
import App from "@/App.vue"
import type { LedgerRepository } from "@/storage/repository.ts"

interface Mounted {
  app: VueApp
  host: HTMLElement
}

const mounted = new Map<Element, Mounted>()

/** 同一个容器只留一个实例，重复 init 时先卸掉上一次 */
export function mountLedger(element: Element, props: { mobile: boolean, repo: LedgerRepository }) {
  unmountLedger(element)
  const host = document.createElement("div")
  host.className = "ledger-invoice-host"
  element.replaceChildren(host)
  const app = createApp(App, {
    mobile: props.mobile,
    repo: markRaw(props.repo),
  })
  app.mount(host)
  mounted.set(element, { app, host })
}

export function unmountLedger(element: Element) {
  const current = mounted.get(element)
  if (!current) return
  current.app.unmount()
  current.host.remove()
  mounted.delete(element)
}

export function unmountAll() {
  for (const element of [...mounted.keys()]) unmountLedger(element)
}
