import { DOMParser, XMLSerializer } from "@xmldom/xmldom"
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { classifyCategoryIcon, prepareCustomIcon, sanitizeSvg } from "../../src/domain/icons/svg.ts"
import { builtinIconList } from "../../src/domain/icons/builtin-icons.ts"
import { sampleCategories } from "../../src/storage/sample.ts"

globalThis.DOMParser = DOMParser as unknown as typeof globalThis.DOMParser
globalThis.XMLSerializer = XMLSerializer as unknown as typeof globalThis.XMLSerializer

const LEGAL = `<svg viewBox="0 0 24 24"><path d="M4 5h6"/></svg>`
const DIRTY = `<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24"><script>alert(1)</script><path onclick="alert(1)" href="https://evil.test/a" xlink:href="https://evil.test/b" d="M1 2h3"/><foreignObject width="10" height="10"><div>x</div></foreignObject><a href="https://evil.test/c"><circle cx="1" cy="1" r="1"/></a></svg>`

describe("sanitizeSvg", () => {
  it("gives all built-in categories a valid icon with a unique library name", () => {
    const names = new Set(builtinIconList.map(item => item.name))
    assert.equal(names.size,builtinIconList.length)
    for (const icon of builtinIconList) assert.ok(sanitizeSvg(icon.svg).ok,icon.name)
    for (const category of sampleCategories()) assert.ok(names.has(category.icon),category.name)
  })
  it("drops script, event handlers, external links and foreignObject, and keeps a legal path", () => {
    const cleaned = sanitizeSvg(DIRTY)
    assert.equal(cleaned.ok, true)
    if (!cleaned.ok) return
    assert.match(cleaned.svg, /viewBox/i)
    assert.match(cleaned.svg, /M1 2h3/)
    assert.doesNotMatch(cleaned.svg, /script/i)
    assert.doesNotMatch(cleaned.svg, /onclick/i)
    assert.doesNotMatch(cleaned.svg, /foreignObject/i)
    assert.doesNotMatch(cleaned.svg, /evil\.test/)
    assert.doesNotMatch(cleaned.svg, /<circle/i)

    const legal = sanitizeSvg(LEGAL)
    assert.equal(legal.ok, true)
    if (!legal.ok) return
    assert.match(legal.svg, /viewBox/i)
    assert.match(legal.svg, /M4 5h6/)
  })

  it("drops a style attribute with an external url and keeps path and viewBox", () => {
    const cleaned = sanitizeSvg(
      `<svg viewBox="0 0 24 24"><path style="fill:url(https://evil.test/a)" d="M4 5h6"/></svg>`,
    )
    assert.equal(cleaned.ok, true)
    if (!cleaned.ok) return
    assert.match(cleaned.svg, /viewBox/i)
    assert.match(cleaned.svg, /M4 5h6/)
    assert.doesNotMatch(cleaned.svg, /evil\.test/)
  })

  it("rejects an svg that has no viewBox", () => {
    const cleaned = sanitizeSvg(`<svg><path d="M0 0h1"/></svg>`)
    assert.deepEqual(cleaned, { ok: false, reason: "清洗后缺少 viewBox" })
  })
})

describe("prepareCustomIcon", () => {
  it("rejects a builtin name and a svg without viewBox, and keeps a cleaned path", () => {
    assert.equal(prepareCustomIcon("meal", LEGAL, []).ok, false)
    assert.equal(prepareCustomIcon("cafe", `<svg><path d="M0 0"/></svg>`, []).ok, false)
    assert.equal(prepareCustomIcon("cafe", LEGAL, ["cafe"]).ok, false)
    const saved = prepareCustomIcon(" cafe ", LEGAL, [])
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.icon.name, "cafe")
    assert.match(saved.icon.svg, /M4 5h6/)
  })
})

describe("classifyCategoryIcon", () => {
  it("treats empty, one grapheme and a known name differently from a missing name", () => {
    assert.equal(classifyCategoryIcon("", []), "empty")
    assert.equal(classifyCategoryIcon("🍜", []), "glyph")
    assert.equal(classifyCategoryIcon("👩‍💻", []), "glyph")
    assert.equal(classifyCategoryIcon("meal", []), "named")
    assert.equal(classifyCategoryIcon("cafe", ["cafe"]), "named")
    assert.equal(classifyCategoryIcon("cafe", []), "missing")
    assert.equal(classifyCategoryIcon("ab", []), "missing")
  })
})
