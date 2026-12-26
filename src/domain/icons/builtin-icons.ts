/** 随代码发布的线框图标，名称固定，界面不能改删 */
export const builtinIconList: readonly { name: string, title: string, svg: string }[] = [
  { name: "intercity", title: "城际交通", svg: line("M4 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18V9Q2 7 4 7ZM8 7V4H16V7M7 7V20M17 7V20") },
  { name: "flight", title: "飞机", svg: line("M10 9L3 13V16L10 14V18L8 20V22L12 21L16 22V20L14 18V14L21 16V13L14 9V5Q14 2 12 2Q10 2 10 5Z") },
  { name: "metro", title: "地铁", svg: line("M3 20V11A9 9 0 0 1 21 11V20M7 15V9Q7 7 9 7H15Q17 7 17 9V15Q17 17 15 17H9Q7 17 7 15ZM7 12H17M10 17L7 21M14 17L17 21") },
  { name: "rail", title: "铁路", svg: line("M5 14V6Q5 3 9 3H15Q19 3 19 6V14Q19 17 16 17H8Q5 17 5 14ZM5 10H19M8 14H9M15 14H16M9 17L6 21M15 17L18 21M8 20H16") },
  { name: "hotel", title: "住宿", svg: line("M3 19V6M3 16H21V19M3 12H21V16M6 12V9H10V12M13 12V8H18Q21 8 21 12") },
  { name: "phone", title: "通信", svg: line("M8 2H16Q18 2 18 4V20Q18 22 16 22H8Q6 22 6 20V4Q6 2 8 2ZM10 5H14M11 18H13") },
  { name: "post", title: "快递", svg: line("M3 7L12 2L21 7V17L12 22L3 17ZM3 7L12 12L21 7M12 12V22M7.5 4.5L16.5 9.5") },
  {
    name: "meal",
    title: "餐饮",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16a8 8 0 0 1-16 0z"/><path d="M8 10V7M12 10V5M16 10V7"/></svg>`,
  },
  {
    name: "travel",
    title: "出行",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16h18"/><path d="M6 16l2-6h8l2 6"/><circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/></svg>`,
  },
  {
    name: "home",
    title: "住房",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-6h4v6"/></svg>`,
  },
  {
    name: "daily",
    title: "日用",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M8 7h8l-1 13H9z"/><path d="M10 7V5h4v2"/></svg>`,
  },
  {
    name: "income",
    title: "收入",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></svg>`,
  },
  {
    name: "bill",
    title: "账单",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4"/><path d="M9 12h6M9 16h4"/></svg>`,
  },
  {
    name: "invoice",
    title: "发票",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21z"/><path d="M9 8h6M9 12h6"/></svg>`,
  },
  {
    name: "other",
    title: "其他",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="8" r="1.5"/><circle cx="16" cy="8" r="1.5"/><circle cx="8" cy="16" r="1.5"/><circle cx="16" cy="16" r="1.5"/></svg>`,
  },
]

function line(d: string) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
}
