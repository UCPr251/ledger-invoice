import type { Category, Rule } from "../domain/model.ts"

/** 出行类别和示例规则共用的正则，覆盖交通、客运、出租、打车 */
const TRAVEL_PATTERN = "交通|客运|出租|打车"

/** 可删除的示例类别，id 固定，图标只存名称，不内置 SVG */
export function sampleCategories(): Category[] {
  return [
    { id: "meal", parentId: null, name: "餐饮", icon: "meal", matchPattern: "", sort: 0 },
    { id: "breakfast", parentId: "meal", name: "早餐", icon: "meal", matchPattern: "", sort: 0 },
    { id: "lunch", parentId: "meal", name: "午餐", icon: "meal", matchPattern: "", sort: 1 },
    { id: "dinner", parentId: "meal", name: "晚餐", icon: "meal", matchPattern: "", sort: 2 },
    { id: "travel", parentId: null, name: "出行", icon: "travel", matchPattern: TRAVEL_PATTERN, sort: 1 },
    { id: "daily", parentId: null, name: "日用", icon: "daily", matchPattern: "", sort: 2 },
    { id: "home", parentId: null, name: "住房", icon: "home", matchPattern: "", sort: 3 },
    { id: "wage", parentId: null, name: "工资", icon: "income", matchPattern: "", sort: 4 },
  ]
}

/** 可修改的示例全局规则，类别指向出行 */
export function sampleTravelRule(): Rule {
  return {
    id: "rule-travel",
    pattern: TRAVEL_PATTERN,
    categoryId: "travel",
    enabled: true,
    sort: 0,
  }
}
