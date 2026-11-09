import {
  Plugin,
} from "siyuan";
import { createApp, type App } from 'vue'
import AppVue from './App.vue'

let plugin: Plugin | null = null
export function usePlugin(pluginProps?: Plugin): Plugin {
  console.log('usePlugin', pluginProps, plugin)
  if (pluginProps) {
    plugin = pluginProps
  }
  if (!plugin && !pluginProps) {
    console.error('need bind plugin')
  }
  return plugin as Plugin;
}


let app: App | null = null
export function init(boundPlugin: Plugin) {
  // bind plugin hook
  usePlugin(boundPlugin);

  const div = document.createElement('div')
  div.classList.toggle('ledger-invoice-app')
  div.id = boundPlugin.name
  app = createApp(AppVue)
  app.mount(div)
  document.body.appendChild(div)
}

export function destroy() {
  app?.unmount()
  if (!plugin) return
  const div = document.getElementById(plugin.name)
  if (div) {
    document.body.removeChild(div)
  }
  app = null
}
