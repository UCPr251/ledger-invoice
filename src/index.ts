import {
  Plugin,
} from "siyuan"
import "@/styles/index.scss"
import pluginInfo from "../plugin.json" with { type: "json" }
import { detectEnv } from "@/env"
import { destroy, getPlugin, init } from "@/main"

export default class LedgerInvoicePlugin extends Plugin {
  public readonly version = pluginInfo.version
  public readonly env = detectEnv()

  async onload() {
    init(this)
    if (getPlugin() !== this) {
      throw new Error("ledger-invoice: plugin binding failed")
    }
  }

  onunload() {
    destroy()
  }
}
