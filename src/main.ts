import { getBackend, openTab, type Plugin } from "siyuan"
import { detectEnv } from "@/env"
import { LedgerRepository } from "@/storage/repository.ts"
import { SiyuanStorage } from "@/storage/siyuan.ts"
import { mountLedger, unmountAll, unmountLedger } from "@/app/mount.ts"

const TAB_TYPE = "main"
const DOCK_ID = "main"
const TOP_BAR_ID = "open"
const MARK = `<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M6 3h8l4 4v14H6z"/><path fill="none" stroke="currentColor" stroke-width="1.8" d="M14 3v4h4M8 12h8M8 16h5"/></svg>`

let plugin: Plugin | null = null

export function bindPlugin(instance: Plugin) {
  plugin = instance
}

export function unbindPlugin() {
  plugin = null
}

export function getPlugin(): Plugin {
  if (!plugin) throw new Error("ledger-invoice: plugin is not initialized")
  return plugin
}

/** 页签和停靠栏在同步段注册，不能放到 await 后面 */
export function init(bound: Plugin) {
  bindPlugin(bound)
  const repo = new LedgerRepository(new SiyuanStorage(bound))
  const mobile = detectEnv().isMobile
  if (getBackend() === "android") {
    bound.addDock({
      id: DOCK_ID,
      type: TAB_TYPE,
      data: {},
      config: {
        position: "LeftTop",
        size: { width: 280, height: 0 },
        icon: MARK,
        title: "账票本",
        show: true,
        index: 0,
      },
      init() {
        mountLedger(this.element, { mobile: true, repo })
      },
      destroy() {
        unmountLedger(this.element)
      },
    })
    return
  }
  bound.addTab({
    type: TAB_TYPE,
    init() {
      mountLedger(this.element, { mobile, repo })
    },
    destroy() {
      unmountLedger(this.element)
    },
  })
  bound.addTopBar({
    id: TOP_BAR_ID,
    icon: MARK,
    title: "账票本",
    callback() {
      void openTab({
        app: bound.app,
        custom: {
          id: bound.name + TAB_TYPE,
          icon: MARK,
          title: "账票本",
        },
      })
    },
  })
}

export function destroy() {
  if (!plugin) return
  const current = plugin
  closeOpenedTabs(current)
  try {
    current.removeDock(DOCK_ID)
  } catch {
    // 停靠栏可能还没挂上
  }
  try {
    current.removeTopBar(TOP_BAR_ID)
  } catch {
    // 顶栏可能还没挂上
  }
  unmountAll()
  unbindPlugin()
}

function closeOpenedTabs(current: Plugin) {
  let opened: ReturnType<Plugin["getOpenedTab"]>
  try {
    opened = current.getOpenedTab()
  } catch {
    return
  }
  const tabs = opened[TAB_TYPE] ?? []
  for (const custom of tabs) {
    unmountLedger(custom.element)
    try {
      custom.tab?.close()
    } catch {
      // 页签可能已经关掉
    }
  }
}
