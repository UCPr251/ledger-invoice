import {
  Plugin,
  getFrontend,
} from "siyuan"
import "@/index.scss"
import PluginInfoString from '@/../plugin.json'
import { destroy, init } from '@/main'

let PluginInfo = {
  version: '',
}
try {
  PluginInfo = PluginInfoString
} catch (err) {
  console.log('Plugin info parse error: ', err)
}
const {
  version,
} = PluginInfo

export default class LedgerInvoicePlugin extends Plugin {
  // Run as mobile
  public isMobile = false
  // Run in browser
  public isBrowser = false
  // Run as local
  public isLocal = false
  // Run in Electron
  public isElectron = false
  // Run in window
  public isInWindow = false
  public platform: SyFrontendTypes = "desktop"
  public readonly version = version

  async onload() {
    const frontEnd = getFrontend()
    this.platform = frontEnd as SyFrontendTypes
    this.isMobile = frontEnd === "mobile" || frontEnd === "browser-mobile"
    this.isBrowser = frontEnd.includes('browser')
    this.isLocal =
      location.href.includes('127.0.0.1')
      || location.href.includes('localhost')
    this.isInWindow = location.href.includes('window.html')

    try {
      const req = (globalThis as { require?: (id: string) => unknown }).require
      if (!req) throw new Error("no require")
      req("@electron/remote")
      this.isElectron = true
    } catch {
      this.isElectron = false
    }

    console.log('Plugin loaded, the plugin is ', this)

    init(this)
  }

  onunload() {
    destroy()
  }

  openSetting() {
    window._sy_plugin_sample.openSetting()
  }
}
