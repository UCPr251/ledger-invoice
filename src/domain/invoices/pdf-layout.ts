interface TextCell {
  str: string
  width: number
  height: number
  transform: number[]
}

/** 一些客运发票会把折行的站点名写到整行末尾。按横坐标拼回相应的出发地或到达地。 */
export function pageText(items: readonly (TextCell | {type: string})[]): string {
  const cells = items.filter((item): item is TextCell => "str" in item && !!item.str.trim())
  const parts = cells.map(item => item.str)
  const center = (cell: TextCell) => cell.transform[4] + cell.width / 2
  for (let i = 0; i + 5 < cells.length; i++) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(parts[i]) || !/^(其他|出租车|网约车|小汽车|汽车|网络预约出租汽车)$/.test(parts[i+4])) continue
    const date = cells[i]
    for (let j = i + 5; j < cells.length; j++) {
      const extra = cells[j]
      const dy = date.transform[5] - extra.transform[5]
      if (dy <= 0 || dy > 4 * date.height || /^\d{4}-\d{2}-\d{2}$/.test(parts[j])) break
      const column = [i + 1, i + 2].find(k =>
        Math.abs(center(cells[k]) - center(extra)) <= cells[k].width / 2)
      if (!column) break
      parts[column] += parts[j]
      parts[j] = ""
    }
  }
  return parts.filter(Boolean).join(" ")
}
