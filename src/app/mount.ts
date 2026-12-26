import { createApp, markRaw, type App as VueApp } from "vue"
import Workspace from "./Workspace.vue"
import type { SaveFile } from "./ledger.ts"
import type { BookLibrary } from "@/storage/books.ts"

interface Mounted {
  app: VueApp
  host: HTMLElement
  refresh: () => void
}

const mounted = new Map<Element, Mounted>()

/** 同一个容器只留一个实例，重复 init 时先卸掉上一次 */
export function mountLedger(element: Element, props: { mobile: boolean, library: BookLibrary, saveFile?: SaveFile }) {
  unmountLedger(element)
  const host = document.createElement("div")
  host.className = "ledger-invoice-host"
  if (props.mobile) element.classList.add("ledger-invoice-dock")
  element.replaceChildren(host)
  const app = createApp(Workspace, {
    mobile: props.mobile,
    saveFile: props.saveFile,
    library: markRaw(props.library),
  })
  const instance = app.mount(host) as unknown as { refresh: () => void }
  mounted.set(element, { app, host, refresh: instance.refresh })
}

export function refreshLedger(element: Element) {
  mounted.get(element)?.refresh()
}

export function refreshMountedLedgers() {
  for (const current of mounted.values()) current.refresh()
}

export function unmountLedger(element: Element) {
  const current = mounted.get(element)
  if (!current) return
  current.app.unmount()
  element.classList.remove("ledger-invoice-dock")
  current.host.remove()
  mounted.delete(element)
}

export function unmountAll() {
  for (const element of [...mounted.keys()]) unmountLedger(element)
}
