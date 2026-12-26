import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Category, Rule } from "../../src/domain/model.ts"
import { isValidPattern, matchText } from "../../src/domain/categories/match.ts"
import { sampleCategories, sampleTravelRule } from "../../src/storage/sample.ts"

describe("matchText", () => {
  it("prioritizes invoiced services over parcel contents while respecting global overrides", () => {
    const cats = sampleCategories()
    const text = "*生产生活服务*收派服务  快递内容 笔记本电脑"
    assert.equal(matchText(text, [], cats).categoryId,"post")
    assert.equal(matchText(text, [{id:"custom",enabled:true,sort:0,pattern:"电脑",categoryId:"equipment"}], cats).categoryId,"equipment")
    assert.equal(matchText("*交通运输服务*交通运输 汽车服务公司 出租车 到酒店", [], cats).categoryId,"taxi")
    assert.equal(matchText("*住宿服务*客房费 地址 咖啡店旁", [], cats).categoryId,"hotel")
  })

  it("covers common travel, work and home purchases with valid category trees and patterns", () => {
    const cats = sampleCategories()
    const ids = new Set(cats.map(c => c.id))
    assert.equal(ids.size,cats.length)
    assert.ok(ids.size >= 100)
    for (const c of cats) {
      assert.ok(!c.parentId || ids.has(c.parentId),c.name)
      assert.ok(isValidPattern(c.matchPattern) && c.matchPattern,c.name)
      assert.equal(matchText(c.name,[sampleTravelRule()],cats).categoryId,c.id,c.name)
    }
    const cases = {
      "车辆通行费":"toll", "车用汽油":"fuel", "停车服务":"parking", "共享电单车":"bike",
      "打印服务":"printing","打印耗材":"consumables","云计算服务":"software","会议服务":"meeting",
      "超重行李":"baggage","商旅服务":"business","签证服务":"visa","业务招待费":"hosting",
      "综合超市":"market","水产品":"groceries","燃气费":"gas","居民用电":"power",
      "门诊收费":"hospital","中成药":"medicine","体育场馆 健身费":"sports","景区门票":"tour",
      "职业培训":"training","电子书":"books","宽带服务":"internet","宠物用品":"pet","年终奖":"bonus",
    }
    for (const [input,id] of Object.entries(cases)) assert.equal(matchText(input,[],cats).categoryId,id,input)
  })
  it("prefers an earlier global rule over a deeper category pattern", () => {
    const categories = [
      category({ id: "root", name: "出行", sort: 0 }),
      category({ id: "deep", name: "快车", parentId: "root", matchPattern: "打车", sort: 0 }),
    ]
    const rules = [
      rule({ id: "later", pattern: "打车", categoryId: "deep", sort: 2 }),
      rule({ id: "earlier", pattern: "打车", categoryId: "root", sort: 1 }),
      rule({ id: "off", pattern: "打车", categoryId: "deep", enabled: false, sort: 0 }),
    ]

    assert.deepEqual(matchText("打车去公司", rules, categories), {
      level: "global",
      ruleId: "earlier",
      categoryId: "root",
    })
  })

  it("prefers a category pattern over a category name, even when the name sits deeper", () => {
    const categories = [
      category({ id: "by-pattern", name: "其他", matchPattern: "车票", sort: 1 }),
      category({
        id: "by-name",
        name: "车票",
        parentId: "by-pattern",
        matchPattern: "",
        sort: 0,
      }),
    ]

    assert.deepEqual(matchText("报销车票", [], categories), {
      level: "pattern",
      ruleId: "",
      categoryId: "by-pattern",
    })
  })

  it("tries a deeper node before a shallower one, and keeps display order within a depth", () => {
    const categories = [
      category({ id: "root", name: "出行", matchPattern: "票", sort: 0 }),
      category({ id: "later", name: "后", parentId: "root", matchPattern: "票", sort: 1 }),
      category({ id: "sooner", name: "先", parentId: "root", matchPattern: "票", sort: 0 }),
      category({ id: "sibling", name: "乙", matchPattern: "票", sort: 1 }),
    ]

    assert.deepEqual(matchText("发票", [], categories), {
      level: "pattern",
      ruleId: "",
      categoryId: "sooner",
    })
    assert.deepEqual(matchText("发票", [], [
      category({ id: "root", name: "出行", matchPattern: "票", sort: 0 }),
      category({ id: "child", name: "子", parentId: "root", matchPattern: "票", sort: 0 }),
    ]), {
      level: "pattern",
      ruleId: "",
      categoryId: "child",
    })
  })

  it("skips illegal patterns and still lets a later rule match", () => {
    const rules = [
      rule({ id: "bad", pattern: "(", sort: 0, categoryId: "nowhere" }),
      rule({ id: "good", pattern: "打车", sort: 1, categoryId: "travel" }),
    ]
    assert.deepEqual(matchText("打车", rules, []), {
      level: "global",
      ruleId: "good",
      categoryId: "travel",
    })

    const categories = [
      category({ id: "shallow", name: "浅", matchPattern: "票", sort: 0 }),
      category({ id: "deep", name: "深", parentId: "shallow", matchPattern: "(", sort: 0 }),
    ]
    assert.doesNotThrow(() => matchText("票", [], categories))
    assert.deepEqual(matchText("票", [], categories), {
      level: "pattern",
      ruleId: "",
      categoryId: "shallow",
    })
  })

  it("leaves the category empty when nothing matches", () => {
    assert.deepEqual(matchText("没有这类", [rule({ id: "off", pattern: "没有", enabled: false })], [
      category({ id: "meal", name: "餐饮" }),
    ]), {
      level: "none",
      ruleId: "",
      categoryId: "",
    })
  })

  it("distinguishes travel modes and common reimbursement categories", () => {
    const cases = {
      "交通运输服务 铁 路 电 子 客 票":"rail", "中国铁路祝您旅途愉快":"rail",
      "航空运输电子客票行程单":"flight", "地铁集团 旅客运输服务":"metro",
      "出租汽车客运服务 到达地 高铁站 地铁站":"taxi", "打车":"taxi",
      "汽车服务有限公司 *交通运输服务*交通运输":"taxi", "长途客运":"coach",
      "*电信服务*通信服务费":"phone", "*生产生活服务*收派服务费":"post",
      "住宿服务 客房费":"hotel", "办公用品":"stationery", "餐饮服务 午餐":"lunch",
      "差旅补贴":"allowance", "无匹配项目":"",
    }
    for (const [text,id] of Object.entries(cases)) {
      assert.equal(matchText(text, [sampleTravelRule()], sampleCategories()).categoryId, id, text)
    }
    assert.deepEqual(matchText("高德打车", [sampleTravelRule()], sampleCategories()), {
      level: "global",
      ruleId: "rule-travel",
      categoryId: "taxi",
    })
  })

  it("orders tied siblings by name within the same depth", () => {
    const categories = [
      category({ id: "root", name: "父", sort: 0 }),
      category({ id: "later", name: "b", parentId: "root", matchPattern: "票", sort: 0 }),
      category({ id: "sooner", name: "a", parentId: "root", matchPattern: "票", sort: 0 }),
    ]

    assert.equal(matchText("票", [], categories).categoryId, "sooner")
  })

  it("matches category names without case", () => {
    assert.deepEqual(matchText("STAR coffee", [], [
      category({ id: "cafe", name: "Star" }),
    ]), {
      level: "name",
      ruleId: "",
      categoryId: "cafe",
    })
  })
})

describe("isValidPattern", () => {
  it("accepts an empty pattern and a normal pattern, and rejects an open group", () => {
    assert.equal(isValidPattern(""), true)
    assert.equal(isValidPattern("交通|打车"), true)
    assert.equal(isValidPattern("("), false)
  })
})

function category(partial: Partial<Category> & Pick<Category, "id" | "name">): Category {
  return {
    parentId: null,
    icon: "",
    matchPattern: "",
    sort: 0,
    ...partial,
  }
}

function rule(partial: Partial<Rule> & Pick<Rule, "id" | "pattern">): Rule {
  return {
    categoryId: "",
    enabled: true,
    sort: 0,
    ...partial,
  }
}
