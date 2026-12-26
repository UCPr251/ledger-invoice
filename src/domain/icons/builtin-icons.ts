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
  symbol("bus","客车","M5 18V6Q5 3 8 3H16Q19 3 19 6V18H5ZM5 7H19M5 13H19M8 15.5H9M15 15.5H16M7 18V21M17 18V21M2 9V12M22 9V12"),
  symbol("ship","轮船","M5 17L2 11L12 8L22 11L19 17M5 10V5H19V10M10 5V2H14V5M12 9V17M2 20Q5 22 8 20Q12 22 16 20Q19 22 22 20"),
  symbol("exchange","退改","M3 7H21L17 3M21 17H3L7 21"),
  symbol("bike","骑行","M9 16A4 4 0 1 1 1 16A4 4 0 1 1 9 16M23 16A4 4 0 1 1 15 16A4 4 0 1 1 23 16M5 16L9 8L12 16H5M9 8H17L12 16M19 16L16 4H13M7 5H10"),
  symbol("fuel","加油","M3 21H15M5 21V4Q5 3 6 3H13Q14 3 14 4V21M5 10H14M14 13H16Q17 13 17 15V17Q17 21 21 19V8L18 5M21 11H19V8"),
  symbol("bolt","充电","M14 2L4 14H11L10 22L20 10H13Z"),
  symbol("road","公路","M8 3L3 21M16 3L21 21M12 4V6M12 10V13M12 17V21"),
  symbol("parking","停车","M6 3H18Q21 3 21 6V18Q21 21 18 21H6Q3 21 3 18V6Q3 3 6 3ZM10 17V7H13A3 3 0 0 1 13 13H10"),
  symbol("tool","维修","M21 6L17 10L14 7L18 3A6 6 0 0 0 10 10L3 17A3 3 0 0 0 7 21L14 14A6 6 0 0 0 21 6Z"),
  symbol("shield","保险","M12 2L20 5V11Q20 18 12 22Q4 18 4 11V5ZM8 12L11 15L16 9"),
  symbol("shirt","服饰","M8 3Q12 9 16 3L22 7L19 12L17 11V21H7V11L5 12L2 7Z"),
  symbol("bag","购物袋","M5 7H19L21 21H3ZM9 10V6Q9 2 12 2T15 6V10"),
  symbol("cup","咖啡茶饮","M3 9H17V13Q17 19 11 19H9Q3 19 3 13ZM17 10H19A3 3 0 1 1 19 16H17M3 22H18M6 3V5M10 2V5M14 3V5"),
  symbol("cake","甜点","M3 20V12Q3 10 5 10H19Q21 10 21 12V20ZM3 14Q6 18 9 14Q12 18 15 14Q18 18 21 14M12 10V7M12 4V2"),
  symbol("people","聚会","M13 8A4 4 0 1 1 5 8A4 4 0 1 1 13 8M2 20Q2 14 9 14T16 20M16 5Q22 8 16 11M18 15Q22 16 22 20"),
  symbol("case","办公","M4 6H20Q22 6 22 8V19H2V8Q2 6 4 6ZM8 6V3H16V6M2 10Q12 15 22 10M12 12V15"),
  symbol("medical","医疗","M9 3H15V9H21V15H15V21H9V15H3V9H9Z"),
  symbol("book-open","书籍","M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20"),
  symbol("film","电影","M3 3H21V21H3ZM7 3V21M17 3V21M3 8H7M17 8H21M3 16H7M17 16H21M7 12H17"),
  symbol("heart","关爱","M12 21L4 13C-2 6 7 0 12 7C17 0 26 6 20 13Z"),
  symbol("pen","文具","M3 21L4 16L17 3Q18 2 19 3L21 5Q22 6 21 7L8 20ZM14 6L18 10M4 16L8 20"),
  symbol("print","打印","M6 8V3H18V8M6 17H2V9H22V17H18M6 14H18V21H6ZM17 11.5H18"),
  symbol("box","耗材","M3 4H21V9H3ZM5 9V21H19V9M10 13H14"),
  symbol("computer","电脑","M4 4H20Q21 4 21 5V16H3V5Q3 4 4 4ZM12 16V20M8 20H16"),
  symbol("cloud","云服务","M6 19A5 5 0 0 1 5 9A7 7 0 0 1 19 10A4.5 4.5 0 0 1 18 19Z"),
  symbol("building","楼宇","M4 21V3H16V21M16 9H21V21H2M8 7H9M12 7H13M8 11H9M12 11H13M9 21V16H12V21"),
  symbol("document","证件","M2 5H22V19H2ZM10 10A2 2 0 1 1 6 10A2 2 0 1 1 10 10M5 16Q8 12 11 16M14 10H19M14 14H18"),
  symbol("calendar-day","日程","M3 5H21V21H3ZM8 2V7M16 2V7M3 10H21M8 15L11 18L16 13"),
  symbol("leaf","生鲜","M4 16C1 5 13 7 21 3C20 15 15 23 5 18M3 21L14 11"),
  symbol("cart","超市","M2 3H5L8 16H19L22 7H6M10 20A1 1 0 1 1 8 20A1 1 0 1 1 10 20M19 20A1 1 0 1 1 17 20A1 1 0 1 1 19 20"),
  symbol("drop","用水","M12 2Q4 11 5 15A7 7 0 0 0 19 15Q20 11 12 2ZM9 15Q9 17 11 18"),
  symbol("flame","燃气","M12 22C4 22 2 14 7 8L9 12Q13 8 11 2C24 12 21 22 12 22Z"),
  symbol("sofa","家具","M5 11V7Q5 4 8 4H16Q19 4 19 7V11M2 18V13A2 2 0 0 1 6 13V15H18V13A2 2 0 0 1 22 13V18ZM5 18V21M19 18V21"),
  symbol("wifi","宽带","M2 8Q12 0 22 8M5 12Q12 6 19 12M8 16Q12 12 16 16M12 20V20.2"),
  symbol("truck","货运","M3 17H2V5H15V17H8M15 9H19L22 13V17H20M8 18A2 2 0 1 1 4 18A2 2 0 1 1 8 18M20 18A2 2 0 1 1 16 18A2 2 0 1 1 20 18"),
  symbol("spark","美妆","M10 3Q11 11 18 12Q11 13 10 21Q9 13 2 12Q9 11 10 3ZM19 2V8M16 5H22"),
  symbol("pill","药品","M4 13L13 4A5 5 0 0 1 20 11L11 20A5 5 0 0 1 4 13ZM8 9L15 16"),
  symbol("sport","运动","M3 8V16M6 5V19M18 5V19M21 8V16M6 12H18"),
  symbol("mountain","旅行","M2 20L10 5L15 14L18 10L23 20ZM7 11L10 13L13 11M21 5A2 2 0 1 1 17 5A2 2 0 1 1 21 5"),
  symbol("play","影音","M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M10 8L16 12L10 16Z"),
  symbol("game","游戏","M3 10Q4 6 8 7H16Q20 6 21 10L22 17Q21 21 16 16H8Q3 21 2 17ZM6 12H10M8 10V14M15 12H15.2M18 10H18.2"),
  symbol("gift","礼物","M3 8H21V12H3ZM5 12V21H19V12M12 8V21M12 8Q10 1 6 3Q3 8 12 8Q14 1 18 3Q21 8 12 8"),
  symbol("paw","宠物","M6 16Q12 7 18 16Q21 23 12 20Q3 23 6 16ZM6 10A2 2 0 1 1 2 10A2 2 0 1 1 6 10M12 6A2 2 0 1 1 8 6A2 2 0 1 1 12 6M19 6A2 2 0 1 1 15 6A2 2 0 1 1 19 6M22 12A1.5 1.5 0 1 1 19 12A1.5 1.5 0 1 1 22 12"),
  symbol("scissors","理发","M9 6A3 3 0 1 1 3 6A3 3 0 1 1 9 6M9 18A3 3 0 1 1 3 18A3 3 0 1 1 9 18M8 8L21 20M8 16L21 4"),
  symbol("card","银行卡","M2 5H22V19H2ZM2 10H22M6 15H10"),
  symbol("chart","收益","M3 3V21H21M6 15L11 10L14 13L21 6M16 6H21V11"),
]

export const builtinSvg = new Map(builtinIconList.map(item => [item.name, item.svg]))

function symbol(name: string, title: string, path: string) {
  return { name, title, svg: line(path) }
}

function line(d: string) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
}
