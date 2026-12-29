import {onBeforeUnmount,onMounted,ref} from "vue"
import {localToday} from "@/domain/bills/dates.ts"

/** 本地午夜刷新进行中的行程。后台暂停计时或跨时区后，在窗口恢复时重新校准。 */
export function useLocalDay() {
  const today=ref(localToday())
  let timer:ReturnType<typeof setTimeout>
  function update() {
    clearTimeout(timer)
    today.value=localToday()
    const now=new Date()
    const next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
    timer=setTimeout(update,next.getTime()-now.getTime()+50)
  }
  onMounted(()=>{
    update()
    window.addEventListener("focus",update)
    window.addEventListener("pageshow",update)
    document.addEventListener("visibilitychange",update)
  })
  onBeforeUnmount(()=>{
    clearTimeout(timer)
    window.removeEventListener("focus",update)
    window.removeEventListener("pageshow",update)
    document.removeEventListener("visibilitychange",update)
  })
  return today
}
