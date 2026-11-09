import { type Plugin } from "siyuan"

let plugin: Plugin | null = null

export function bindPlugin(instance: Plugin) {
  plugin = instance
}

export function unbindPlugin() {
  plugin = null
}

export function getPlugin(): Plugin {
  if (!plugin) {
    throw new Error("ledger-invoice: plugin is not initialized")
  }
  return plugin
}

export function init(boundPlugin: Plugin) {
  bindPlugin(boundPlugin)
}

export function destroy() {
  unbindPlugin()
}
