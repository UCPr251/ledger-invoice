import { globSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import vue from "@vitejs/plugin-vue"
import livereload from "rollup-plugin-livereload"
import { defineConfig, loadEnv, type Plugin } from "vite"
import { viteStaticCopy } from "vite-plugin-static-copy"
import zipPack from "vite-plugin-zip-pack"
import pluginInfo from "./plugin.json" with { type: "json" }

const root = fileURLToPath(new URL(".", import.meta.url))
const worker = "pdf.worker.min.mjs"
const workerSource = "node_modules/pdfjs-dist/build/" + worker
const targets = [
  { src: [pluginInfo.icon, pluginInfo.preview, "README*.md", "plugin.json", "LICENSE", "THIRD_PARTY_NOTICES.md", "CHANGELOG.md"], dest: "." },
  { src: "asset/*.png", dest: "asset", rename: { stripBase: true as const } },
  { src: "src/i18n/*.json", dest: "i18n", rename: { stripBase: true as const } },
  { src: workerSource, dest: ".", rename: { stripBase: true as const } },
]

// 监听与打包使用同一份静态文件清单
const watchAssets: Plugin = {
  name: "watch-ledger-assets",
  buildStart() {
    for (const { src } of targets) {
      for (const file of globSync(src, { cwd: root })) this.addWatchFile(resolve(root, file))
    }
  },
}

export default defineConfig(({ mode, command }) => {
  const { VITE_SIYUAN_WORKSPACE_PATH: workspace } = loadEnv(mode, root)
  const watch = process.argv.includes("--watch") || process.argv.includes("-w")
  // 只有监听模式才允许写入工作空间，生产构建始终输出到项目下的 dist
  const devDir = workspace ? resolve(workspace, "data/plugins", pluginInfo.name) : "./dev"

  return {
    resolve: { alias: { "@": resolve(root, "src") } },
    plugins: [vue(), viteStaticCopy({ targets })],
    define: {
      "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV),
      // PDF.js 在思源 WebView 中使用离线资源和独立的 worker
      ...(command === "build" ? { "import.meta.url": "document.baseURI" } : {}),
      __LEDGER_PDF_WORKER__: JSON.stringify(command === "build"
        ? `/plugins/${pluginInfo.name}/${worker}`
        : "/" + workerSource),
    },
    build: {
      outDir: watch ? devDir : "./dist",
      emptyOutDir: !watch,
      license: watch ? false : { fileName: "DEPENDENCIES.md" },
      minify: !watch,
      lib: { entry: resolve(root, "src/index.ts"), formats: ["cjs"], cssFileName: "index" },
      rolldownOptions: {
        external: ["siyuan", "process"],
        output: { entryFileNames: "index.js", assetFileNames: "[name][extname]" },
        plugins: watch
          ? [watchAssets, livereload(devDir)]
          : [zipPack({ inDir: "./dist", outDir: "./", outFileName: "package.zip" })],
      },
    },
  }
})
