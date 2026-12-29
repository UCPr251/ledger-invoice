import { Plugin } from "siyuan"
import "@/styles/index.scss"
import pluginInfo from "../plugin.json" with { type: "json" }
import { destroy, init } from "@/main"
import { refreshMountedLedgers } from "@/app/mount.ts"

export default class LedgerInvoicePlugin extends Plugin {
  public readonly version = pluginInfo.version
  private pendingRefresh?: ReturnType<typeof setTimeout>

  onload() {
    init(this)
  }

  /** 3.9.1 默认重载整个插件。合并同一批文件通知，保留当前页面和草稿。 */
  onDataChanged() {
    clearTimeout(this.pendingRefresh)
    this.pendingRefresh = setTimeout(refreshMountedLedgers, 200)
  }

  onunload() {
    clearTimeout(this.pendingRefresh)
    destroy(this)
  }

}
