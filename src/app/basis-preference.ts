import { ref } from "vue"
import type { Basis } from "../domain/model.ts"

/** 切换时立即展示本次选择。写入期间的新选择只保留最后一个。 */
export function useBasisPreference(save: (mode: Basis) => Promise<void>, failed: (error: unknown) => void) {
  const basis = ref<Basis>("cash")
  let saved: Basis = "cash"
  let revision = 0
  let writing = false

  // 刷新可能先读到旧设置，再晚于点击或保存返回。
  function beginRead() {
    const before = writing ? -1 : revision
    return (mode: Basis) => {
      if (before === revision) basis.value = saved = mode
    }
  }

  async function setBasis(mode: Basis) {
    if (mode === basis.value) return
    ++revision
    basis.value = mode
    if (writing) return
    writing = true
    try {
      while (basis.value !== saved) {
        const next = basis.value
        try {
          await save(next)
          saved = next
        } catch (error) {
          if (basis.value === next) {
            basis.value = saved
            failed(error)
          }
        }
      }
    } finally {
      writing = false
    }
  }

  return {basis, setBasis, beginRead}
}
