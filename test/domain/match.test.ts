import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Category, Rule } from "../../src/domain/model.ts"
import { isValidPattern, matchText } from "../../src/domain/categories/match.ts"
import { sampleCategories, sampleTravelRule } from "../../src/storage/sample.ts"

describe("matchText", () => {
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

  it("matches 打车 to travel with the sample rule", () => {
    assert.deepEqual(matchText("打车", [sampleTravelRule()], sampleCategories()), {
      level: "global",
      ruleId: "rule-travel",
      categoryId: "travel",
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
