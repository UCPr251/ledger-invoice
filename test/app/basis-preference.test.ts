import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { useBasisPreference } from "../../src/app/basis-preference.ts"
import type { Basis } from "../../src/domain/model.ts"

const unexpected = (error: unknown) => { throw error }

describe("basis preference", () => {
  it("updates immediately and coalesces extra switches while a write is pending", async () => {
    const writes: Basis[] = []
    const gate = Promise.withResolvers<void>()
    const pref = useBasisPreference(mode => {
      writes.push(mode)
      return gate.promise
    }, unexpected)
    const done = pref.setBasis("personal")
    assert.equal(pref.basis.value, "personal")
    await pref.setBasis("cash")
    await pref.setBasis("personal")
    assert.deepEqual(writes, ["personal"])
    gate.resolve()
    await done
    await pref.setBasis("personal")
    assert.deepEqual(writes, ["personal"])
  })

  it("keeps the latest choice when a stale refresh returns before or after saving", async () => {
    const gate = Promise.withResolvers<void>()
    const writes: Basis[] = []
    const pref = useBasisPreference(mode => {
      writes.push(mode)
      return gate.promise
    }, unexpected)
    const beforeClick = pref.beginRead()
    const saved = pref.setBasis("personal")
    const duringWrite = pref.beginRead()
    beforeClick("cash")
    assert.equal(pref.basis.value, "personal")
    gate.resolve()
    await saved
    duringWrite("cash")
    assert.equal(pref.basis.value, "personal")
    pref.beginRead()("cash")
    assert.equal(pref.basis.value, "cash")
    assert.deepEqual(writes, ["personal"])
  })

  it("serializes a reversal, rolls back only a failed final choice and allows retry", async () => {
    const gate = Promise.withResolvers<void>()
    const writes: Basis[] = []
    const errors: unknown[] = []
    const pref = useBasisPreference(async mode => {
      writes.push(mode)
      if (writes.length === 2) throw new Error("disk busy")
      await gate.promise
    }, error => errors.push(error))
    const first = pref.setBasis("personal")
    await pref.setBasis("cash")
    assert.equal(pref.basis.value, "cash")
    assert.deepEqual(writes, ["personal"])
    gate.resolve()
    await first
    assert.equal(pref.basis.value, "personal")
    assert.deepEqual(writes, ["personal", "cash"])
    assert.equal(errors.length, 1)
    await pref.setBasis("cash")
    assert.equal(pref.basis.value, "cash")
    assert.deepEqual(writes, ["personal", "cash", "cash"])
  })

  it("discards a failed intermediate request when the user has already switched back", async () => {
    const gate = Promise.withResolvers<void>()
    const pref = useBasisPreference(() => gate.promise, unexpected)
    pref.beginRead()("personal")
    const first = pref.setBasis("cash")
    await pref.setBasis("personal")
    gate.reject(new Error("obsolete"))
    await first
    assert.equal(pref.basis.value, "personal")
  })
})
