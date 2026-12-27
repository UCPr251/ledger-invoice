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
- Select multiple PDFs at once to review the date, amount, category, note and reimbursement status for each entry. Existing invoices and duplicates within the batch start unchecked. Confirm to save selected entries to the current book.
- **本月** shows the selected month, spending against a single recurring monthly budget, a category breakdown and daily trends. **账单** supports search, custom date ranges, category subtrees, income or expense filters and invoice status. Sort by date or amount and explore trends and category shares across all filtered entries.
- **发票** filters by bill dates and reimbursement status. Matching invoices are selected by default. Review the selection to export a merged PDF, download a ZIP of originals or change the reimbursement status in bulk. Exporting leaves the status unchanged.
- **管理** includes the category tree, SVG library, matching rules, a rule tester and complete backup and restore. Matching tries global rules first, followed by category patterns and category names.

A new invoice starts as pending. All entries linked to it share one status. You can change it in the bill editor and save or cancel the change. The selected date range limits the sum of linked amounts. Each original is exported once. Entries without invoices do not appear in the reimbursement list. Reimbursement does not change income or spending.

## Storage

Version 0.3.0 stores each book under `data/storage/petal/ledger-invoice/books/<id>/`. Export each book before upgrading from earlier versions. The plugin does not migrate previous directories automatically. The synced `books.json` catalog contains book names and IDs. Amounts use integer fen. Let workspace sync finish before switching devices. Removing the last link to an invoice also removes its original file. Back up your ledger before confirming a full restore, which replaces the current book.

## Development

Use Node.js 24 or later and the pnpm version in `package.json`. Run `pnpm install`, then `pnpm demo` for an isolated in-memory preview. Run `pnpm check`, `pnpm test` and `pnpm build` to validate and package the plugin. Watch mode (`pnpm dev`) targets the workspace specified by `VITE_SIYUAN_WORKSPACE_PATH` in `.env`, or the local `dev/` directory when unset.
