import { getFrontend } from "siyuan"

export type Frontend =
  | "desktop"
  | "desktop-window"
  | "mobile"
  | "browser-desktop"
  | "browser-mobile"

export type PluginEnv = {
  frontend: Frontend
  isMobile: boolean
  isBrowser: boolean
  isLocal: boolean
  isElectron: boolean
  isInWindow: boolean
}

export function detectEnv(): PluginEnv {
  const frontend = getFrontend() as Frontend

  return {
    frontend,
    isMobile: frontend === "mobile" || frontend === "browser-mobile",
    isBrowser: frontend.includes("browser"),
    isLocal:
      location.href.includes("127.0.0.1")
      || location.href.includes("localhost"),
    isElectron: !!(globalThis as {
      process?: { versions?: { electron?: string } }
    }).process?.versions?.electron,
    isInWindow: location.href.includes("window.html"),
  }
}
