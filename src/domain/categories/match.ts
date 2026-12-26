import type { Category, Rule } from "../model.ts"

interface PlacedCategory {
  category: Category
  depth: number
  displayIndex: number
}

interface TextMatch {
  level: "global" | "pattern" | "name" | "none"
  ruleId: string
  categoryId: string
}

const MISSED: TextMatch = { level: "none", ruleId: "", categoryId: "" }

/** 空串也能构造，只有抛错的写法才算非法，供编辑处标红 */
export function isValidPattern(pattern: string): boolean {
  try {
    new RegExp(pattern)
    return true
  } catch {
    return false
  }
}

/**
 * 先父后子的前序，同一父节点按 sort 再按名称
 * 深度给匹配用：深的节点先试
 */
export function placeCategories(categories: readonly Category[]): PlacedCategory[] {
  const byId = new Map<string, Category>()
  for (const category of categories) {
    if (!category.id || byId.has(category.id)) continue
    byId.set(category.id, category)
  }
  const children = new Map<string, Category[]>()
  const roots: Category[] = []
  for (const category of byId.values()) {
    if (category.parentId && byId.has(category.parentId)) {
      const list = children.get(category.parentId)
      if (list) list.push(category)
      else children.set(category.parentId, [category])
    } else {
      roots.push(category)
    }
  }
  const compare = (left: Category, right: Category) => {
    if (left.sort !== right.sort) return left.sort - right.sort
    return left.name.localeCompare(right.name, "zh-CN")
  }
  roots.sort(compare)
  for (const list of children.values()) list.sort(compare)
  const placed: PlacedCategory[] = []
  const seen = new Set<string>()
  const visit = (category: Category, depth: number) => {
    if (seen.has(category.id)) return
    seen.add(category.id)
    placed.push({ category, depth, displayIndex: placed.length })
    const next = children.get(category.id)
    if (!next) return
    for (const child of next) visit(child, depth + 1)
  }
  for (const root of roots) visit(root, 0)
  for (const category of byId.values()) {
    if (!seen.has(category.id)) visit(category, 0)
  }
  return placed
}

/**
 * 对抽出的全文只匹配一次，顺序固定
 * 启用的全局规则按 sort 升序；再是非空类别正则，深节点优先，同一深度按显示顺序；最后是类别名的大小写不敏感包含
 * 非法正则跳过，都不中则类别留空
 */
export function matchText(
  text: string,
  rules: readonly Rule[],
  categories: readonly Category[],
): TextMatch {
  // PDF.js 会在逐字排版的汉字之间插入空格。保留原文供自定义正则匹配。
  const joined = text.replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, "$1")
  const matches = (pattern: string) => {
    if (!pattern || !isValidPattern(pattern)) return false
    const regex = new RegExp(pattern)
    return regex.test(text) || (joined !== text && regex.test(joined))
  }
  const enabled = rules.filter((rule) => rule.enabled).slice().sort((left, right) => left.sort - right.sort)
  for (const rule of enabled) {
    if (matches(rule.pattern)) {
      return { level: "global", ruleId: rule.id, categoryId: rule.categoryId }
    }
  }
  const ordered = placeCategories(categories).slice().sort((left, right) => {
    if (left.depth !== right.depth) return right.depth - left.depth
    return left.displayIndex - right.displayIndex
  })
  for (const item of ordered) {
    const pattern = item.category.matchPattern
    if (matches(pattern)) {
      return { level: "pattern", ruleId: "", categoryId: item.category.id }
    }
  }
  const haystack = joined.toLowerCase(), original = text.toLowerCase()
  for (const item of ordered) {
    const name = item.category.name.trim()
    if (!name) continue
    if (haystack.includes(name.toLowerCase()) || (text !== joined && original.includes(name.toLowerCase()))) {
      return { level: "name", ruleId: "", categoryId: item.category.id }
    }
  }
  return MISSED
}
