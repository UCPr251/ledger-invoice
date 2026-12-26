import type { Category, Rule } from "../domain/model.ts"
import { extraCategories } from "./extra-categories.ts"

export const DEFAULTS_VERSION = 3

const legacyPatterns: Record<string, string> = {
  travel: "交通|客运|出租|打车",
  rail: "铁路电子客票|铁路旅客",
  hotel: "住宿服务|宾馆|酒店",
  phone: "电信服务|通信服务|话费",
  post: "收派服务|快递服务|顺丰速运",
}

/** 越具体的票种放在越深的层级，同层先识别票种再看通用的运输服务。 */
export function sampleCategories(): Category[] {
  return [
    { id: "meal", parentId: null, name: "餐饮", icon: "meal", matchPattern: "餐饮|餐费|餐厅|饭店|餐馆|快餐|工作餐|外卖|咖啡|茶饮", sort: 0 },
    { id: "breakfast", parentId: "meal", name: "早餐", icon: "meal", matchPattern: "早餐|早点费|早饭|早茶", sort: 0 },
    { id: "lunch", parentId: "meal", name: "午餐", icon: "meal", matchPattern: "午餐|午饭|午间工作餐", sort: 1 },
    { id: "dinner", parentId: "meal", name: "晚餐", icon: "meal", matchPattern: "晚餐|晚饭|夜宵|宵夜", sort: 2 },
    { id: "travel", parentId: null, name: "出行", icon: "travel", matchPattern: "交通运输|旅客运输|客运服务|交通费|出行服务|车票", sort: 1 },
    { id: "intercity", parentId: "travel", name: "城际交通", icon: "intercity", matchPattern: "城际交通|长途客运|长途汽车|公路客票|轮船票", sort: 0 },
    { id: "rail", parentId: "intercity", name: "高铁动车", icon: "rail", matchPattern: "铁路电子客票|铁路旅客|铁路客运|中国铁路祝您|火车票|高铁票|动车票|高铁动车|^(?:高铁|动车)$|12306购票", sort: 0 },
    { id: "flight", parentId: "intercity", name: "飞机", icon: "flight", matchPattern: "航空运输|航空旅客|航空电子客票|机票|飞机票|民航发展基金|航班号", sort: 1 },
    { id: "local", parentId: "travel", name: "市内交通", icon: "travel", matchPattern: "市内交通|公共交通|城市客运|公交车费|公共汽电车", sort: 1 },
    { id: "taxi", parentId: "local", name: "打车", icon: "travel", matchPattern: "出租汽车|出租车|网约车|打车|顺风车|拼车费|快车费|专车费|巡游车|汽车服务.*\\*交通运输服务\\*交通运输|\\*交通运输服务\\*客运服务(?=.*(?:出行日期|其他|旅客运输服务))", sort: 1 },
    { id: "metro", parentId: "local", name: "地铁", icon: "metro", matchPattern: "轨道交通服务|城市轨道交通|^地铁$|地铁(?:票|费|乘车|客运|运营|集团)|轻轨票", sort: 0 },
    { id: "daily", parentId: null, name: "日用", icon: "daily", matchPattern: "日用品|日用百货|生活用品|日用杂品|办公用品|文具用品|便利店|超市购物", sort: 2 },
    { id: "home", parentId: null, name: "住房", icon: "home", matchPattern: "房屋租赁|住房租金|房租|物业费|物业管理服务|居民用电|水电费|燃气费", sort: 3 },
    { id: "wage", parentId: null, name: "工资", icon: "income", matchPattern: "工资|薪资|薪金|月薪|绩效奖金|年终奖", sort: 4 },
    { id: "hotel", parentId: null, name: "住宿", icon: "hotel", matchPattern: "住宿服务|住宿费|客房费|酒店住宿|宾馆|旅馆|民宿|酒店房费|酒店服务|^酒店$", sort: 5 },
    { id: "phone", parentId: null, name: "话费", icon: "phone", matchPattern: "电信服务|通信服务|通讯费|通信费|话费|手机套餐|移动通信|中国联通|中国电信|中国移动|中国联合网络通信", sort: 6 },
    { id: "post", parentId: null, name: "快递", icon: "post", matchPattern: "收派服务|快递|寄递服务|邮政服务|寄件费|顺丰速运|京东物流|邮寄费", sort: 7 },
    { id: "allowance", parentId: null, name: "差补", icon: "income", matchPattern: "差补|(?:差旅|出差|伙食)(?:补贴|补助|津贴)", sort: 8 },
    ...extraCategories(),
  ]
}

/** 全局示例仅匹配网约车，不再截走所有包含“交通”的票。 */
export function sampleTravelRule(): Rule {
  return { id: "rule-travel", pattern: "高德打车|滴滴出行|网络预约出租汽车", categoryId: "taxi", enabled: true, sort: 0 }
}

export function isLegacyRule(rule: Rule) {
  return rule.id === "rule-travel" && rule.categoryId === "travel" && rule.pattern === legacyPatterns.travel
}

/** 只更新旧版默认值，保留手动改过的名称、层级、图标、正则与所有历史关联。 */
export function upgradeCategories(existing: Category[], version = 1): Category[] {
  const defaults = sampleCategories()
  const previousNames: Record<string, string> = { rail: "火车票", phone: "通信费" }
  const result = existing.map(item => {
    if (version >= 2) return item
    const next = defaults.find(category => category.id === item.id)
    if (!next || item.name !== (previousNames[item.id] ?? next.name)
      || item.matchPattern !== (legacyPatterns[item.id] ?? "")) return item
    return {
      ...item, name: next.name, matchPattern: next.matchPattern,
      parentId: item.id === "rail" && item.parentId === "travel" ? next.parentId : item.parentId,
    }
  })
  const added = new Set(extraCategories().map(c => c.id))
  if (version < 2) {
    for (const id of ["intercity","rail","flight","local","taxi","metro","hotel","phone","post","allowance"]) added.add(id)
  }
  for (const item of defaults) {
    if (!added.has(item.id) || result.some(c => c.id === item.id)) continue
    if (item.parentId && !result.some(c => c.id === item.parentId)) continue
    if (result.some(c => c.name === item.name && c.parentId === item.parentId)) continue
    result.push(item)
  }
  return result
}
