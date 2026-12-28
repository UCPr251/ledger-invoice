import {formatFen} from "./money.ts"

const digits="零壹贰叁肆伍陆柒捌玖"
const units=["","拾","佰","仟"]
const groups=["","万","亿","万亿"]

/** 按四位分组，保留跨组和元角分之间需要的零。 */
export function uppercaseYuan(fen:number):string {
  const [yuan,fraction]=formatFen(fen).split(".")
  let text="",zero=false
  for (let i=0;i<yuan.length;i++) {
    const digit=Number(yuan[i]), position=yuan.length-i-1
    if (digit) {
      if (zero && text) text+="零"
      text+=digits[digit]+units[position%4]
      zero=false
    } else zero=true
    if (position%4===0 && Number(yuan.slice(Math.max(0,i-3),i+1))) text+=groups[position/4]
  }
  text=(text || "零")+"元"
  const jiao=Number(fraction[0]),cent=Number(fraction[1])
  if (jiao) text+=digits[jiao]+"角"
  if (cent) text+=(!jiao && yuan!=="0" ? "零" : "")+digits[cent]+"分"
  if (!jiao && !cent) text+="整"
  return text
}
