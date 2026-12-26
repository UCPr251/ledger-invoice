import { copyFileSync, existsSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import vue from "@vitejs/plugin-vue"
import fg from "fast-glob"
import livereload from "rollup-plugin-livereload"
import {
  defineConfig,
  loadEnv,
  type UserConfig,
} from "vite"
import { viteStaticCopy } from "vite-plugin-static-copy"
import zipPack from "vite-plugin-zip-pack"
import pluginInfo from "./plugin.json" with { type: "json" }

const rootDir = fileURLToPath(new URL(".", import.meta.url))
const packageImageTargets = (
  [
    ["icon", "icon.png"],
    ["preview", "preview.png"],
  ] as const
).flatMap(([field, legacyName]) => {
  const fileName = pluginInfo[field] || (existsSync(legacyName) ? legacyName : "")
  return fileName ? [{ src: `./${fileName}`, dest: "./" }] : []
})

export default defineConfig(({
  mode,
  command,
}): UserConfig => {

  const env = loadEnv(mode, process.cwd())
  const {
    VITE_SIYUAN_WORKSPACE_PATH,
  } = env

  const siyuanWorkspacePath = VITE_SIYUAN_WORKSPACE_PATH
  let devDistDir = './dev'
  if (!siyuanWorkspacePath) {
    console.log("\nSiyuan workspace path is not set.")
  } else {
    devDistDir = `${siyuanWorkspacePath}/data/plugins/${pluginInfo.name}`
  }

  const isWatch = process.argv.includes("--watch") || process.argv.includes("-w")
  const distDir = isWatch ? devDistDir : "./dist"
  const pdfWorkerSrc = resolve(rootDir, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs")
  const pdfWorkerCopy = {
    name: "copy-pdf-worker",
    writeBundle() {
      if (!existsSync(pdfWorkerSrc)) return
      copyFileSync(pdfWorkerSrc, resolve(distDir, "pdf.worker.min.mjs"))
    },
  }

  return {
    resolve: {
      alias: {
        "@": resolve(rootDir, "src"),
      },
    },

    plugins: [
      vue(),
      viteStaticCopy({
        targets: [
          ...packageImageTargets,
          {
            src: "./README*.md",
            dest: "./",
          },
          {
            src: ["./asset/mobile.png", "./asset/invoices.png"],
            dest: "./asset",
            rename: { stripBase: true },
          },
          {
            src: "./plugin.json",
            dest: "./",
          },
          {
            src: "./src/i18n/**",
            dest: "./i18n/",
            rename: { stripBase: true },
          },
        ],
      }),
    ],

    // https://github.com/vitejs/vite/issues/1930
    // https://vitejs.dev/guide/env-and-mode.html#env-files
    // https://github.com/vitejs/vite/discussions/3058#discussioncomment-2115319
    // 在这里自定义变量
    define: {
      "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV),
      // PDF.js also ships a Node-only canvas factory. The plugin always runs in a WebView.
      ...(command === "build" ? { "import.meta.url": "document.baseURI" } : {}),
      __LEDGER_PDF_WORKER__: JSON.stringify(command === "build"
        ? `/plugins/${pluginInfo.name}/pdf.worker.min.mjs`
        : "/node_modules/pdfjs-dist/build/pdf.worker.min.mjs"),
    },

    build: {
      // 输出路径
      outDir: distDir,
      emptyOutDir: !isWatch,

      // 构建后是否生成 source map 文件
      sourcemap: false,

      // 设置为 false 可以禁用最小化混淆
      // 或是用来指定是应用哪种混淆器
      // boolean | 'terser' | 'esbuild'
      // 不压缩，用于调试
      minify: !isWatch,

      lib: {
        // Could also be a dictionary or array of multiple entry points
        entry: resolve(rootDir, "src/index.ts"),
        // the proper extensions will be added
        fileName: "index",
        formats: ["cjs"],
      },
      rollupOptions: {
        plugins: [
          pdfWorkerCopy,
          ...(isWatch
            ? [
              livereload(devDistDir),
              {
                // 监听静态资源文件
                name: "watch-external",
                async buildStart() {
                  const files = await fg([
                    "src/i18n/*.json",
                    "./README*.md",
                    "./plugin.json",
                  ])
                  const ctx = this as unknown as { addWatchFile: (id: string) => void }
                  for (const file of files) {
                    ctx.addWatchFile(file)
                  }
                },
              },
            ]
            : [
              zipPack({
                inDir: "./dist",
                outDir: "./",
                outFileName: "package.zip",
              }),
            ]),
        ],

        // make sure to externalize deps that shouldn't be bundled
        // into your library
        external: ["siyuan", "process"],

        output: {
          entryFileNames: "[name].js",
          assetFileNames: (assetInfo) => {
            if (assetInfo.names.includes("style.css") || assetInfo.name === "style.css") {
              return "index.css"
            }
            return assetInfo.names[0] || assetInfo.name || "asset-[name][extname]"
          },
        },
      },
    },
  }
})
