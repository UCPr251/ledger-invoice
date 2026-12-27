# Changelog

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
