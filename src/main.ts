import { openTab, saveExportFile, type Plugin } from "siyuan"
import { detectEnv } from "@/env"
import { LedgerRepository } from "@/storage/repository.ts"
import { putBytes, SiyuanStorage } from "@/storage/siyuan.ts"
import { mountLedger, refreshLedger, unmountAll, unmountLedger } from "@/app/mount.ts"

const TAB_TYPE = "main"
const DOCK_ID = "main"
const TOP_BAR_ID = "open"
const MARK = "iconLedgerInvoiceBook"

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
  bound.addIcons(`<symbol id="${MARK}" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" d="M4 6a3 3 0 0 1 3-3h11v5H6a2 2 0 0 1-2-2Zm0 0v12a3 3 0 0 0 3 3h13V8h-2m2 5h-5v4h5"/></symbol>`)
  const repo = new LedgerRepository(new SiyuanStorage(bound))
  const mobile = detectEnv().isMobile
  if (mobile) {
    bound.addDock({
      id: DOCK_ID,
      type: TAB_TYPE,
      data: {},
      config: {
        position: "LeftTop",
        size: { width: 360, height: 0 },
        icon: MARK,
        title: "账票本",
        show: true,
        index: 0,
      },
      init() {
        mountLedger(this.element, { mobile: true, repo, saveFile: exportMobile })
      },
      update() {
        refreshLedger(this.element)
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

/** 移动 WebView 交给思源原生文件选择器保存，不依赖 blob 下载。 */
async function exportMobile(bytes: Uint8Array, name: string) {
  const filename = crypto.randomUUID().slice(0, 8) + "-" + name
  await putBytes("/temp/export/" + filename, bytes)
  const result = await saveExportFile("/export/" + filename) as unknown as {status: string} | undefined
  if (result?.status === "error") throw new Error("保存失败，请检查存储权限")
  if (result?.status === "canceled") throw new Error("已取消保存")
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
