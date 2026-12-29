# Ledger Invoice for SiYuan

[中文使用说明](./README.zh-CN.md)

Record income and expenses, attach invoices, and track business travel reimbursements in SiYuan 3.9.1 or later. The interface is in Chinese. No document setup is required.

![Monthly overview](./preview.png)

## Installation

Extract the contents of `package.zip` directly into `data/plugins/ledger-invoice/` in your SiYuan workspace. Reload SiYuan and enable the plugin. Open the wallet icon in the Windows toolbar or Android sidebar.

## Using the ledger

Select the book name in the upper left to create, switch, rename or delete books. Deleting a book requires confirmation and removes its files. At least one book must remain. Each new book has separate bills, invoices, reimbursement status, categories, custom icons, rules, budget and preferences. Each device remembers its own selection. Backup and restore apply only to the current book.

- **记一笔** opens a blank expense for today. Edit an existing entry to change its details, attach an invoice later, replace it or remove it. Adding a PDF to a new entry fills only fields you have not edited. Replacing an attachment on a saved bill preserves its details.
- **挂票记账** reads a text-based PDF locally and suggests a date, tax-inclusive total or railway fare, and category. It prefers payment or trip dates by default. Choose the issue date under **管理 → 识别规则** or switch dates for one entry. Railway tickets also fill in the departure and arrival stations. Split a shared invoice into individual trips when needed. PNG and JPEG attachments require manual entry.
- A matching file or invoice number shows the existing bills and requires confirmation before reuse. Similar dates and amounts are advisory. Switching off similarity warnings keeps invoice checks active. In batch review, filter by **重复发票** or **相似账单**. Filters leave selections intact. Use **取消勾选重复票** to skip existing invoices and keep only the first selected copy of each new invoice.
- When exactly one trip covers the bill date, select **填入** next to **所属行程** to link it. Changing the date updates the suggestion and keeps your selection. Both departure and return days count. Open trips match through today. You can also choose a trip manually for each split line.
- Select multiple PDFs at once to review the date, amount, category, note and reimbursement status for each entry. Existing invoices and duplicates within the batch start unchecked. Use **按日期填入** to fill unique matches on checked new entries that still have no trip. The **统一指定行程** selector assigns one trip to all checked new entries. Linking to an existing bill preserves its original trip. Confirm to save selected entries to the current book.
- **本月** shows the selected month, spending against a single recurring monthly budget, a category breakdown and daily trends. Switch reporting modes beside the month selector. Click the budget bar to set, edit or clear the budget. **账单** supports search, custom date ranges, category subtrees, income or expense filters and invoice status. Sort by date or amount and explore trends and category shares across all filtered entries.
- **发票** filters by bill dates and reimbursement status. Matching invoices are selected by default. Review the selection to export a merged PDF, download a ZIP of originals or change the reimbursement status in bulk. Exporting leaves the status unchanged.
- **管理** includes the category tree, SVG library, matching rules, a rule tester and complete backup and restore. Matching tries global rules first, followed by category patterns and category names.

New expense invoices start in draft. An unreceipted expense is personal by default. Check **这笔无票支出需要报销** when it needs reimbursement. Independent expenses and invoices track draft, submitted, returned and paid states. Entries sharing an invoice share its progress. Once included in a request, progress is controlled by that request until unlinked.

## Reporting

Choose **实际收支** (default) or **个人收支** for each book. The former records expenses on payment dates and reimbursements on settlement dates. The latter subtracts recovered amounts from the original expenses and excludes reimbursements from income. Budgets use personal spending in both modes. Actual allowances follow the request's income setting. For partial settlements confirm the allowance first, then accept proportional allocation to the cent or adjust amounts per bill. All original expenses remain accessible.

## Optional features

Use **管理 → 功能** to configure each book. All five features start enabled in new books. Turn invoices off for everyday use. Existing data stays in the book. Each entry may link one invoice and multiple separate attachments.

Trips group expenses across months and link to filtered bills and exports. Match an imported PDF to an existing expense with **补到此笔** to keep the recorded amount, date and attachments. Requests track submission, returns and settlement with differences between requested and received amounts. The progress of each linked expense follows its request. Click a trend bar to filter dates or a ring segment to filter a category.

### Reimbursement requests

Enable **报销单** to show a dedicated tab. Creating a request from a trip opens its detail view. Review expense categories, day-by-day routes, allowance calculations, the requested total in Chinese uppercase numerals and any settlement difference. **复制填报数据** copies a tab-separated summary with dated expenses.

Use **导出发票** on a request to merge its invoices into a PDF or save all originals as a ZIP. Invoice filters have no effect on the export. Each invoice may belong to one request. Click a linked request on a trip or invoice to view it. Open a request from the bill editor without losing your draft. Select invoices and click **建报销单** to start a request. Click the trip name in the request to view the trip. Reverse settlement before deleting a request or removing expenses.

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

Choose **生成报销单** on a trip to include eligible invoices, marked expenses without receipts and daily allowances. Requests may also contain only allowances or other expenses without receipts. Select existing expenses or add a bill directly in the request. Daily and flat allowances do not create expenses. Set one or more daily rates under **管理 → 功能 → 设置差补**. The default is CNY 80 per day, including both travel dates. Use **调整日期** to split transfer days, exclude time off or choose a date range. Each book permits a maximum of one day per calendar date and allowance name across all requests, including drafts. Gaps between trips are excluded. Unscheduled allowances on requests without trips use a manual day count.

When a daily rate changes during a trip, use **调整日期 → 批量调整 → 仅计这段** to end the original segment. Choose **＋差旅补贴** to add a separate segment at the new rate. The calendar offers the remaining dates and preserves other segments. If the only ongoing trip has the latest cutoff, **延长并新增** can extend its period when you select a later end date. The next request starts the day after the new cutoff.

By default each settlement records the actual allowance as separate income for each trip. Confirm the allowance separately if the amounts differ. A trip with manually recorded allowance income starts with this option unchecked. Open the income entry to update the original request. Reversing settlement removes the automatic income entry and preserves manual entries. Each book has its own preference. Changing it leaves prior settlements intact.

## Storage

Upgrading from versions 0.8.0 through 0.11.1 to 0.11.2 requires no data conversion. Existing requests without an explicit period reserve their costs and allowances without setting a cutoff. Update all devices before editing multiple segments of the same allowance on one trip.

Version 0.8.0 changes the catalog, trip, reimbursement and backup formats. Older storage and backups require separate conversion. The plugin stores each book under `data/storage/petal/ledger-invoice/books/<id>/`. Keep a copy of your old plugin and data before upgrading. The plugin does not migrate previous directories automatically. The synced `books.json` catalog contains book names and IDs. Amounts use integer fen. Let workspace sync finish before switching devices. Removing the last link to an invoice also removes its original file. Back up your ledger before confirming a full restore, which replaces the current book.

## Development

Use Node.js 24 or later and the pnpm version in `package.json`. Run `pnpm install`, then `pnpm demo` for an isolated in-memory preview. Run `pnpm check`, `pnpm test` and `pnpm build` to validate and package the plugin. Watch mode (`pnpm dev`) targets the workspace specified by `VITE_SIYUAN_WORKSPACE_PATH` in `.env`, or the local `dev/` directory when unset.
