import { builtinIconList } from "./builtin-icons.ts"
import type { CustomIcon } from "../model.ts"

const ALLOWED_TAGS = new Set(["svg", "path", "circle", "rect", "line", "polyline", "polygon", "g", "title"])
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

type SvgClean =
  | { ok: true, svg: string }
  | { ok: false, reason: string }

/**
 * 用 DOMParser 遍历节点，只留下允许的图形标签
 * 去掉脚本、on* 事件、href / xlink:href、含外链的 style 和 foreignObject；根节点没有 viewBox 就拒绝
 */
export function sanitizeSvg(source: string): SvgClean {
  const Parser = globalThis.DOMParser
  const Serializer = globalThis.XMLSerializer
  if (!Parser || !Serializer) return { ok: false, reason: "SVG 无法解析" }
  let document: Document
  try {
    document = new Parser().parseFromString(source, "image/svg+xml")
  } catch {
    return { ok: false, reason: "SVG 无法解析" }
  }
  const root = document.documentElement
  if (!root || tagName(root) !== "svg") return { ok: false, reason: "SVG 无法解析" }
  cleanElement(root)
  const viewBox = root.getAttribute("viewBox") ?? root.getAttribute("viewbox") ?? ""
  if (!viewBox.trim()) return { ok: false, reason: "清洗后缺少 viewBox" }
  const svg = new Serializer().serializeToString(root).trim()
  if (!svg) return { ok: false, reason: "清洗后缺少 viewBox" }
  return { ok: true, svg }
}

/**
 * 自定义名在内置和已有自定义之间必须唯一，与内置同名直接拒绝
 * 通过清洗后才返回可写入的图标
 */
export function prepareCustomIcon(
  name: string,
  source: string,
  otherNames: readonly string[],
): { ok: true, icon: CustomIcon } | { ok: false, reason: string } {
  const trimmed = name.trim()
  if (!trimmed) return { ok: false, reason: "图标名不能为空" }
  if (builtinIconList.some((item) => item.name === trimmed)) {
    return { ok: false, reason: "不能与内置图标同名" }
  }
  if (otherNames.includes(trimmed)) return { ok: false, reason: "图标名已存在" }
  const cleaned = sanitizeSvg(source)
  if (!cleaned.ok) return cleaned
  return { ok: true, icon: { name: trimmed, svg: cleaned.svg } }
}

/** 空字符串、单个 emoji 或已有图标名，禁止用单字母绕开图标库。 */
export function classifyCategoryIcon(
  icon: string,
  customNames: readonly string[],
): "empty" | "glyph" | "named" | "missing" {
  if (icon === "") return "empty"
  if (builtinIconList.some((item) => item.name === icon) || customNames.includes(icon)) return "named"
  let count = 0
  for (const _ of graphemes.segment(icon)) count += 1
  if (count === 1 && /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(icon)) return "glyph"
  return "missing"
}

function cleanElement(element: Element): void {
  const names: string[] = []
  for (let index = 0; index < element.attributes.length; index += 1) {
    const attr = element.attributes.item(index)
    if (attr) names.push(attr.name)
  }
  for (const name of names) {
    const value = element.getAttribute(name) ?? ""
    if (strippedAttribute(name, value)) element.removeAttribute(name)
  }
  const children: Node[] = []
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes.item(index)
    if (child) children.push(child)
  }
  for (const child of children) {
    if (child.nodeType !== 1) {
      if (child.nodeType !== 3 || tagName(element) !== "title") element.removeChild(child)
      continue
    }
    const node = child as Element
    if (!ALLOWED_TAGS.has(tagName(node))) {
      element.removeChild(node)
      continue
    }
    cleanElement(node)
  }
}

function strippedAttribute(name: string, value: string): boolean {
  const lower = name.toLowerCase()
  if (lower.startsWith("on") || lower === "href" || lower.includes(":")) return true
  if (lower === "style" || lower === "class" || lower === "id" || lower === "tabindex") return true
  return /url\s*\(|javascript:|expression\s*\(|\\/i.test(value)
}

function tagName(node: Element): string {
  return (node.localName || node.nodeName).toLowerCase()
}
