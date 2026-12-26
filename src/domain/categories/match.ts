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
 * 全局规则按 sort 升序。类别正则先看收费项目分支，深节点优先，同一深度按显示顺序。最后查找类别名。
 * 非法正则跳过，都不中则类别留空
 */
export function matchText(
  text: string,
  rules: readonly Rule[],
  categories: readonly Category[],
): TextMatch {
  // PDF.js 会在逐字排版的汉字之间插入空格。保留原文供自定义正则匹配。
  const joined = text.replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, "$1")
  const match = (pattern: string) => {
    if (!pattern || !isValidPattern(pattern)) return
    const regex = new RegExp(pattern)
    if (regex.test(text) || (joined !== text && regex.test(joined))) return regex
  }
  const enabled = rules.filter((rule) => rule.enabled).slice().sort((left, right) => left.sort - right.sort)
  for (const rule of enabled) {
    if (match(rule.pattern)) {
      return { level: "global", ruleId: rule.id, categoryId: rule.categoryId }
    }
  }
  const ordered = placeCategories(categories).slice().sort((left, right) => {
    if (left.depth !== right.depth) return right.depth - left.depth
    return left.displayIndex - right.displayIndex
  })
  // 数电票的 *税收分类*收费项目 比地址、收件内容和商户名称更可靠。
  // 先确定收费项目对应的分支，再用全文细分，例如从交通运输服务细分到打车。
  const projects = (text.match(/\*[\u3400-\u9fff ]{2,32}\* *[^*\s¥￥\d]{1,24}/g) ?? [])
    .map(project => project.replace(/ /g, ""))
  const hits = []
  for (const {category} of ordered) {
    const regex = match(category.matchPattern)
    if (!regex) continue
    hits.push(category)
    if (!projects.length) break
    if (projects.some(project => regex.test(project))) {
      const byId = new Map(categories.map(c => [c.id,c]))
      const belongs = (candidate: Category) => {
        const seen = new Set<string>()
        let current: Category | undefined = candidate
        while (current && !seen.has(current.id)) {
          if (current.id === category.id) return true
          seen.add(current.id)
          current = current.parentId ? byId.get(current.parentId) : undefined
        }
        return false
      }
      const specific = hits.find(belongs) ?? category
      return { level: "pattern", ruleId: "", categoryId: specific.id }
    }
  }
  if (hits.length) return { level:"pattern", ruleId:"", categoryId:hits[0].id }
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
