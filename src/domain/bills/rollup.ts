import type { Category } from "../model.ts"
import { addFen } from "../money/money.ts"

/**
 * 把各类别自身支出分滚成「自身加全部子孙」
 * selfFen 未出现的类别按 0 计
 */
export function rollupExpenseFen(
  categories: readonly Category[],
  selfFen: ReadonlyMap<string, number>,
): Map<string, number> {
  const children = new Map<string, string[]>()
  for (const category of categories) {
    if (!category.parentId) continue
    const list = children.get(category.parentId)
    if (list) list.push(category.id)
    else children.set(category.parentId, [category.id])
  }
  const rolled = new Map<string, number>()
  const walk = (id: string): number => {
    const cached = rolled.get(id)
    if (cached !== undefined) return cached
    let total = selfFen.get(id) ?? 0
    for (const child of children.get(id) ?? []) {
      total = addFen(total, walk(child))
    }
    rolled.set(id, total)
    return total
  }
  for (const category of categories) walk(category.id)
  return rolled
}
