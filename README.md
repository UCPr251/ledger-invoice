# Ledger Invoice for SiYuan

[中文使用说明](./README.zh-CN.md)

Record income and expenses, attach invoices, and track business travel reimbursements in SiYuan 3.9.1 or later. The interface is in Chinese.

![Monthly overview](./preview.png)

Mobile views with sample data · [Overview](./asset/mobile.png) · [Invoices](./asset/invoices.png) · [Trips](./asset/trips.png) · [Reimbursement details in dark mode](./asset/claims.png)

## Getting started

1. Search for `ledger-invoice` or 账票本 in SiYuan's plugin marketplace. If the listing isn't visible yet, download [the latest package.zip](https://github.com/UCPr251/ledger-invoice/releases/latest/download/package.zip) and choose **Install local package** under **Downloaded**.
2. Check that the author is `UCPr251`, install and enable the plugin, then open the wallet icon in the Windows toolbar or Android sidebar.
3. Your first book is created automatically. Choose **记一笔** to record a transaction or **挂票记账** to import invoices.

PDF parsing runs inside the SiYuan client without a third-party recognition service. Bills, extracted text, original invoices and attachments are stored in the workspace and can sync with it. Keep exported invoices and backups private.

For manual installation, extract `package.zip` directly into `data/plugins/ledger-invoice/` in your SiYuan workspace. Keep `pdf.worker.min.mjs` alongside `index.js`, `index.css` and `plugin.json`. Reload SiYuan and enable the plugin.

Select the book name in the upper left to create, switch, rename or delete books. Deleting a book requires confirmation and removes its files. At least one book must remain. Each new book has separate bills, invoices, reimbursement status, categories, custom icons, rules, budget and preferences. Each device remembers its own selection. Backup and restore apply only to the current book.

Under **管理 → 功能** each book starts with invoices, reimbursement requests, missing invoice matching, trips and similar entry reminders enabled. For a personal book, switch off invoices and trips. Existing data is preserved. Turning off invoices also disables requests, matching and recognition settings. You can still attach multiple supporting documents to an entry. A bill can link one invoice in addition to these files.

## Recording expenses

- **记一笔** opens a blank expense for today. Edit an existing entry to change its details, attach an invoice later, replace it or remove it. Adding a PDF to a new entry fills only fields you have not edited. Replacing an attachment on a saved bill preserves its details.
- **挂票记账** reads a text-based PDF locally and suggests a date, tax-inclusive total or railway fare, and category. It prefers payment or trip dates by default. Choose the issue date under **管理 → 识别规则** or switch dates for one entry. Taxi rides and train tickets can populate the route in the note. Split a shared invoice into individual trips when needed. Scans, PNG and JPEG files require manual entry.
- When exactly one trip covers the bill date, select **填入** next to **所属行程** to link it. Changing the date updates the suggestion and keeps your selection. Both departure and return days count. Open trips match through today. You can also choose a trip manually for each split line.
- For an expense awaiting an invoice, select **标记为待补票**. Click **待补票** in the invoice heading or on a trip card to find it. Alternatively, choose **补到此笔** when importing to keep the existing amount, date, trip and attachments.
- For an expense eligible for reimbursement without an invoice, select **这笔无票支出需要报销**. Leave it unchecked for personal expenses. Enter per diems and flat allowances directly on the request.

### Reviewing invoices

Select multiple PDFs at once to review the date, amount, category, note and reimbursement status for each entry. Existing invoices and duplicates within the batch start unchecked. Use **按日期填入** to fill unique matches on checked new entries that still have no trip. The **统一指定行程** selector assigns one trip to all checked new entries. Linking to an existing bill preserves its original trip. Confirm to save selected entries to the current book.

A matching file or invoice number shows the existing bills and requires confirmation before reuse. Similar dates and amounts are advisory. Switching off similarity warnings keeps invoice checks active. In batch review, filter by **重复发票** or **相似账单**. Filters leave selections intact. Use **取消勾选重复票** to skip existing invoices and keep only the first selected copy of each new invoice. A same-day match on amount and direction triggers a similarity warning. For adjacent dates the category must also match. Batch filters change which rows you see. Saving includes every checked row.

The **发票** and **待补票** headings share the bill date and trip filters. Each remembers its own search. The pending count follows the period and trip. Invoices are selected by default when filtering. A split invoice contributes only the matching bills to totals. PDF and ZIP exports include the full original once. Images use one page each in merged PDFs. Removing the last link to an invoice deletes its original file.

**管理** includes the category tree, an SVG library and a rule tester. You can select any level of the tree. Recognition checks enabled global rules first, then category patterns, then category names. If no match is found, the category stays blank. Review the suggested amounts and dates before saving.

## Reporting and budgets

With invoices enabled, the upper-right controls on **本月** (month), **账单** (bills) and **行程** (trips) share a per-book setting with **管理 → 功能**. Tap the information icon on narrow screens for a reminder.

| Mode | Expenses | Income |
| --- | --- | --- |
| 实际收支 (default) | Full expense on the bill date | Reimbursement on the settlement date |
| 个人收支 | Original expense less recovered amounts | Excludes reimbursements |

Ordinary income counts in both modes. The request controls whether to include received allowances. For a partial settlement, confirm the allowance first. The remainder is allocated proportionally to the nearest fen, with optional adjustments per bill. All original expenses remain accessible.

- Click the monthly budget bar to set, change or clear a recurring spending limit. The budget always uses personal spending. The monthly advances card groups original expenses by progress. **全部未到账** spans all months.
- Click a trend bar to filter dates. Click a ring segment or activate a legend button to see bills for that exact category. Choosing a category from the monthly view retains the selected month.
- On the bills page search notes, category names, invoice numbers and filenames. Filter by period, direction, category subtree, trip, invoice presence and reimbursement progress. Sort by date or amount. Charts cover all filtered results. Bills and invoices offer all-time, current-month, previous-month and custom dates. Use **重置筛选** to clear filters.

## Travel and reimbursements

Independent invoices and eligible expenses without receipts use four stages, **待提交** (draft), **已提交** (submitted), **已退回** (returned) and **已到账** (paid). Expense invoices start in draft. **不报销** excludes an invoice from reimbursement. Change individual progress or select multiple invoices under **发票 → 改进度**. Batch settlement assumes full payment.

Each invoice or expense without a receipt can belong to one request. Shared invoices carry one status across all split entries. While linked, progress follows the request. Unlinking restores the independent status. Save a submitted or paid request as draft or returned before editing costs. Reverse payment before deleting a paid request.

Create a request from **行程**, select eligible invoices under **发票 → 建报销单**, or start in **报销单**. Saving opens the request. Review expense categories, day-by-day routes, allowance calculations, the requested total in Chinese uppercase numerals and any settlement difference. **复制填报数据** copies a tab-separated summary with dated expenses.

Use **导出发票** on a request to merge its invoices into a PDF or save all originals as a ZIP. Invoice filters have no effect on the export. Click a linked request on a trip or invoice to view it. Open a request from the bill editor without losing your draft. Click the trip name in the request to view the trip. Exporting leaves progress unchanged.

### Trips without a known return date

Leave **返回日** blank on a new trip or use **清空返回日** when editing an existing trip. Once the trip starts, it appears under **进行中**. New requests default to the local date, even when claiming multiple trips. Check estimated allowances if you select a future cutoff. Saved requests keep their dates.

Use **结束行程** on the trip card to record the actual return date. You can still claim remaining days and file late expenses. For an early return, review the original draft under **调整行程 → 更新已修改的行程信息** before saving any changes.

### Claiming part of a long trip

- Open **行程 → 生成报销单**, then set the inclusive start and end dates. Use **截至年底** to end on December 31. The original travel dates stay intact. For combined requests, expand each trip to set its own dates.
- Eligible invoices and marked expenses without receipts follow the bill date. Daily allowances cover available dates in the period. A shared invoice spanning periods needs explicit selection as a whole and can be reimbursed once.
- **继续报销** starts the next period on the day after the latest saved cutoff for that trip. Drafts and returned requests reserve dates too. Edits and deletions recalculate the cutoff. Use the original draft or a linked supplement for late expenses. Supplements and standalone invoice selections leave the cutoff unchanged.

### Combining trips

- **行程 → 合并报销** combines multiple trips. Alternatively, select multiple trips in the request editor. Trips can include an optional origin, destination and note. Expand a trip to check its expenses. Selecting a shared invoice includes the entire document once and groups its bills by trip.
- **查看新增费用** reviews late receipts and new eligible expenses on a draft. Save to apply the changes. Manually excluded items remain available for selection. Submitted and paid requests retain their trip snapshots and amounts. Use **生成补报单** to file a linked supplement or return the request to draft before editing the original costs.
- **分行程统计** shows each trip's invoiced spending, other expenses, allowances, subtotals and settlement. Click through to the original trip or open the underlying bills. Copies include the per-trip breakdown.

### Travel allowances

Choose **生成报销单** on a trip to include eligible invoices, marked expenses without receipts and daily allowances. Requests may also contain only allowances or other expenses without receipts. Select existing expenses or add a bill directly in the request. A newly saved expense remains in the ledger even if you cancel the request. Daily and flat allowances do not create expenses. Set one or more daily rates under **管理 → 功能 → 设置差补**. The default is CNY 80 per day, including both travel dates. Use **调整日期** to split transfer days, exclude time off or choose a date range. Each book permits a maximum of one day per calendar date and allowance name across all requests, including drafts. Gaps between trips are excluded. Unscheduled allowances on requests without trips use a manual day count.

When a daily rate changes during a trip, use **调整日期 → 批量调整 → 仅计这段** to end the original segment. Choose **＋差旅补贴** to add a separate segment at the new rate. The calendar offers the remaining dates and preserves other segments. If the only ongoing trip has the latest cutoff, **延长并新增** can extend its period when you select a later end date. The next request starts the day after the new cutoff.

By default each settlement records the actual allowance as separate income for each trip. Confirm the allowance separately if the amounts differ. A trip with manually recorded allowance income starts with this option unchecked. Open the income entry to update the original request. Reversing settlement removes the automatic income entry and preserves manual entries. Each book has its own preference. Changing it leaves prior settlements intact.

## Backup, sync and upgrades

**管理 → 数据 → 导出备份 ZIP** backs up the current book, including invoices, other attachments, preferences and data from disabled features. Back up each book individually. A ZIP of invoice originals cannot restore a book.

Select **选择备份** to validate the archive. Verify the target name before clicking **确认整库恢复**. This replaces the current book and deletes data absent from the backup. Other books stay intact. To inspect a backup safely, restore it into a new empty book.

The synced catalog `books.json` stores book names and IDs under `data/storage/petal/ledger-invoice/`. Each book has its own `books/<id>/` directory. Bills are stored by month, amounts use integer fen, and original files are stored separately. Wait for sync to finish before switching devices. Use **管理 → 刷新数据** for a manual refresh.

Upgrading from versions 0.8.0 through 0.12.0 to 1.0.0 requires no data conversion. Existing requests without an explicit period reserve their costs and allowances without setting a cutoff. Update all devices before editing multiple segments of the same allowance on one trip. Data and backups from before 0.8.0 need separate conversion. Keep copies of your old plugin and data before upgrading.

## Development

Use Node.js 24 or later and the pnpm version specified in `package.json`. See the [changelog](./CHANGELOG.md). The project uses [PolyForm Noncommercial 1.0.0](./LICENSE). See the [third-party notices](./THIRD_PARTY_NOTICES.md) and `DEPENDENCIES.md` in the release archive for the licenses of upstream projects and bundled dependencies.

- Install dependencies with `pnpm install --frozen-lockfile`.
- Run `pnpm demo` to open an isolated preview at `/test/preview/`. Refresh to reset the sample books and PDFs. Use `?empty` for a new book or `?mobile&dark` with a phone-sized viewport to check dark mode.
- Run `pnpm check`, `pnpm test` and `pnpm build` for TypeScript checks, tests and packaging. Production builds write to `dist/` and `package.zip`.
- `pnpm test:ui` checks all six pages with local Chrome in five desktop and phone configurations. `pnpm demo:shots` updates the five screenshots after those checks pass. Set `CHROME_CHANNEL` to `msedge` to use Edge. Both commands run with in-memory data.
- Watch mode (`pnpm dev`) writes to `dev/` unless `VITE_SIYUAN_WORKSPACE_PATH` in `.env` points to a SiYuan workspace. In that case it writes directly to that workspace's plugin folder.
- The `pnpm release` scripts change versions, commit and push the branch and tag. Use `pnpm build` for local packages.
