# Changelog

## v1.0.0

账票本首个正式版，支持思源 **3.9.1 及以上版本**。

- **工作与生活分开记**。不同账本独立保存收支、预算、类别和设置，可分别开启发票、行程与报销功能。
- **挂票和补票**。批量导入 PDF，逐张核对发生日、价税合计、建议类别和路线。重复发票默认跳过，可将迟开的票补到原账单。
- **差旅报销**。支持多行程合并、长期出差分批报销、无票支出和分段差补。按报销单导出 PDF 或 ZIP，跟踪提交、退回和到账。
- **查看收支**。在本月、账单和行程切换实际收支与个人收支，区分垫付和自付费用。

本版完善了中文集市说明、安装指引和第三方许可声明。0.8.0 至 0.12.0 可直接升级，账本和备份格式不变。建议升级前分别备份各账本。

**English** — The first stable release supports multiple books, local PDF invoice parsing, travel allowances, reimbursement tracking and PDF or ZIP exports. The interface is in Chinese. Version 1.0.0 uses the same data format as 0.12.0.

## v0.12.0

- Switch between cash and personal totals in the same place on the month, bills and trips pages. The budget continues to use personal spending.
- Open the matching bills from a trend bar, category ring or keyboard-accessible legend. Inspect income and expense categories in both charts.
- Switch between invoices and missing receipts in the heading. Keep separate searches and open missing receipts directly from a trip.
- Share date shortcuts and filters across bills and invoices. Clear only invalid filters when another device disables a feature or removes a trip or category.
- Improve narrow layouts, progress labels, empty states and chart scales. Add repeatable browser checks and screenshot generation.
- Refresh the English and Chinese guides, screenshots and in-memory demo. Run PDF parsing tests with generated documents on every machine.
- Simplify the build, enforce unused-code checks and run type checks and tests before release. The ledger and backup formats are unchanged.

## v0.11.2

- Keep the trip picker and its list in place when selecting, deselecting or clearing trips.
- Add multiple segments of the same daily allowance at different rates. Date edits preserve the other segments and respect half days already claimed.
- Preview and explicitly confirm a later cutoff when adding an allowance to an ongoing trip. Preserve rates, notes and exclusions when resizing a claim period.

## v0.11.1

- Show linked bills and similarity evidence together when an invoice matches by file content or invoice number.
- Flag repeats within a batch, filter by duplicate or similar entries and deselect risky copies without resetting other choices.
- Require explicit confirmation before reusing an invoice. Keep ordinary similarity warnings advisory and recheck the invoice register before saving.

## v0.11.0

- Switch reporting modes alongside the month controls. Edit the monthly budget from the progress bar.
- Update totals and charts immediately, save the reporting preference in the background and restore the previous setting on failure.
- Suggest a trip when the bill date matches exactly one trip. Apply suggestions individually or across checked imports, preserving manual selections and existing bills.
- Allow each split line and imported bill to have its own trip.

## v0.10.0

- Leave a return date blank, track the trip through the local day and record the actual return from the trip card.
- Default new reimbursement periods to today for ongoing trips. Refresh eligibility at midnight and on resume.
- Preserve saved periods and amounts when a trip ends. Review an earlier return before updating a draft.

## v0.9.0

- Split long trips into inclusive reimbursement periods and continue from the day after each trip's last cutoff.
- Select eligible bills and daily allowances by period. Require manual review for invoices spanning periods.
- Keep late costs with their original period and show both the requested period and full trip dates in reports.

## v0.8.0

- Combine multiple trips in a single request. Add optional origin and destination fields and search by route.
- Deduplicate daily allowances within each book. Split transfer days, exclude dates or set a range in the calendar.
- Review new expenses on drafts, preserve prior exclusions and file linked supplements after submission or payment.
- Review shared invoices across trips and copy per-trip totals. Distribute payments and allowance income to the cent.
- Breaking storage change. Convert earlier catalogs, trips and invoice registers separately. Use backups made with this version.

## v0.7.0

- Create requests from selected invoices, inspect linked requests inside the bill editor, and open a trip from request statistics.
- Track draft, submitted, returned and paid stages for independent expenses and invoices. Linked records follow their owning request.
- Select or create unreceipted expenses alongside daily and flat allowances. Allocate partial repayments automatically or per expense.
- Switch between cash flow and personal spending per book. Show stacked trends, outstanding advances and recoveries by settlement date.
- Enable all five features in new books and use a single focus indicator on form controls.
- Breaking storage change. Convert previous catalogs, settings, invoice registers and backups outside the plugin before use.

## v0.6.0

- Give reimbursement requests a dedicated tab, with direct links from trips and invoice previews.
- Show per-request category totals, daily routes, invoice references, allowances and settlement differences. Copy the figures into a travel expense form.
- Export all invoices for one request as a merged PDF or ZIP of originals.
- Keep invoice status aligned with the owning request and warn about a possible duplicate allowance income.
- Cache reverse links in memory per book. No data migration is required from 0.5.1.

## v0.5.1

- Keep the expanded invoice list visible in long reimbursement forms and fit the search field within the dialog.

## v0.5.0

- Start a reimbursement request from a trip with eligible invoices and daily allowances.
- Configure multiple daily rates per book and adjust individual requests in half-day increments.
- Include expenses without invoices, optionally linking existing expenses. A request can contain only these items.
- Record the actual allowance as income on the settlement date. Edits, reversals and deletions update the same entry.
- Update the book catalog, settings, invoice register and backup formats. Convert previous data separately.

## v0.4.0

- Configure invoices, trips, reimbursement requests, matching and duplicate warnings per book.
- Attach multiple supporting files independently of the single invoice on each bill.
- Link individual and batch imports to existing expenses without creating duplicate bills.
- Track cross-month trips, submit invoice groups and record actual reimbursement amounts.
- Reconstruct wrapped taxi addresses across different vehicle classes and parse route notes.
- Filter bills by clicking a trend bar or category segment.
- Change the catalog, bill and backup formats. Conversion is separate from the plugin.

## v0.3.0

- Store all books under independent ID directories. The catalog format changed. Export each book before upgrading.
- Allow confirmed deletion of any book except the last one.
- Recognize railway routes and fill untouched fields when attaching a PDF to a new bill.
- Review and save multiple invoices together. Skip duplicates by default, share originals and roll back failed writes.
- Combine attachment actions and reimbursement status on one row.
- Sort bills by date or amount and chart filtered income, expenses and category shares.

## v0.2.0

- Create, rename and switch books. Each book has its own data, attachments, settings, backup and restore.
- Offer 105 categories and subcategories, 61 SVG icons and search in category and icon pickers.
- Use billed services to distinguish courier fees from the goods being shipped.
- Prevent text selection from dismissing the editor and keep empty date placeholders unselectable.

## v0.1.0

- Render railway tickets with local Chinese character maps and extract their fares and boarding dates.
- Prefer actual payment or trip dates by default, with an issue-date setting and per-entry override.
- Add travel subcategories, courier and phone rules, tree dropdowns and reimbursement controls in the bill editor.
- Refresh changed months after local saves and search the invoice index without loading every invoice.

- Redesign the Windows tab and mobile dock around monthly totals, bills, invoices and settings.
- Track reimbursement per invoice with batch updates, status filters and selection-based PDF or ZIP export.
- Add original-file previews, editable trip splits and tax-inclusive total checks.
- Validate backups, handle incomplete reads and roll back failed multi-file restores.
- Refresh on SiYuan data changes without reloading the plugin, and check for stale bill edits.
- Require SiYuan 3.9.1 or later.

## v0.0.1

- Initial plugin scaffold.
