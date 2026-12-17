# Document Order Builder v2 — Implementation specification

## Goal and scope

Extend the existing private Russian-language, mobile-first PWA «Бюро документов» in `Volynskyi-Kirill/document-order-builder`. It already uses Next.js, Neon PostgreSQL, Vercel, two private roles, an indexed Windows archive, an order builder, history, editing, revisions, completion checklists and a desktop indexing shortcut. The actual current repository is authoritative for implementation details.

The new feature must standardize **preparation requests** using actual source document metadata, rather than forcing the requester (my father, on a phone) to explain date changes repeatedly in WhatsApp. The executor (me, on Windows/WSL) will continue preparing and sending real documents using existing tools. This task does not modify documents or send emails automatically.

### Critical architecture decision — supersedes earlier combined-builder proposals

Provide two independent pages and workflows in the same application:

- **Подготовка**: select source protocol packages and/or accounting workbooks, inspect their current values, specify requested values, submit a preparation request. No recipients, attachments or email composition required.
- **Отправка**: the existing delivery order builder, with its current catalog, years, recipients, multiple objects/emails, presets and notes. No preparation settings required. Preserve the existing UI and behavior; only adapt navigation as needed.
- **Заказы**: shared history for both request types with clear type labels and a simple type filter. Both types have their own detail/edit experience. Reuse shared authentication, statuses, revisions, persistence and completion infrastructure where suitable.

Do not embed the full preparation module inside the delivery form or require creation of a delivery request when submitting preparation. Optional linking of related requests may be a future feature, not a requirement for this release. Avoid duplicate navigation and complicated wizards. Preparation-only and delivery-only requests must work independently. Existing historical orders are delivery requests and must remain usable.

## 1. Inspect before implementing

Read `AGENTS.md`, README, existing architecture, schema and migrations, catalog and centralized text, API and validation, order editing and concurrency behavior, indexing and Makefile, Windows desktop launcher, PWA and tests. Inspect the current local changes; avoid overwriting unrelated work.

Locate the neighboring **Father Work Automations** project, which already detects/replaces dates and numbers in Word and Excel on Windows. Inspect its actual code, detection patterns, Office integration and tests. Prefer reusing or carefully adapting its proven detection logic in read-only mode. Do not assume its technical implementation and do not modify that project unless genuinely necessary. If unavailable, record the limitation and use reliable alternative extraction based on real available documents.

Inspect representative real archive structures and files before choosing parser rules. Support legacy `.doc`, `.xls` and modern `.docx`, `.xlsx`. If existing detection relies on Windows Office COM/PowerShell, bridge from WSL safely or use an appropriate alternative. Do not claim real format compatibility without verification.

## 2. Index all three archive sources

Existing protocol archive:

- Windows: `D:\IMPORTANT\ПАПА РАБОТА\Д_ЭТЛ_Протоколы-замеров`
- WSL: `/mnt/d/IMPORTANT/ПАПА РАБОТА/Д_ЭТЛ_Протоколы-замеров`
- Environment variable: `ARCHIVE_PATH`

FOP accounting:

- Windows: `D:\IMPORTANT\ПАПА РАБОТА\Д_Бухгалтерия_фоп_рахункы-фоп`
- WSL: `/mnt/d/IMPORTANT/ПАПА РАБОТА/Д_Бухгалтерия_фоп_рахункы-фоп`
- Environment variable: `ACCOUNTING_FOP_PATH`

TOV accounting:

- Windows: `D:\IMPORTANT\ПАПА РАБОТА\Д_Бухгалтерия-ТОВ\1 Бухгалтерия ТОВ`
- WSL: `/mnt/d/IMPORTANT/ПАПА РАБОТА/Д_Бухгалтерия-ТОВ/1 Бухгалтерия ТОВ`
- Environment variable: `ACCOUNTING_TOV_PATH`

Preserve existing indexed object metadata. The archive is the source of truth for current documents. Discover year directories dynamically and inspect actual folder/file layout. Correctly handle spaces, Cyrillic and Ukrainian names. Use stable source-specific IDs. Preserve original names, source years, relative paths, leading object/accounting numbers and protocol ranges where reliably known. Keep local paths/config and generated private indexes outside Git. Only synchronize needed metadata, not full source documents. Vercel must never attempt to access the local Windows filesystem.

### Protocols — Word

Extract the actual measurement date from each relevant protocol document. Distinguish it from certificate, validity, reference and other unrelated dates. Preserve per-file provenance and protocol number/type if reliably detected. If all relevant protocols agree, show one shared source date; if they disagree, show a warning and individual values/files. Missing or failed extractions must not be hidden by choosing an arbitrary first value.

### Accounting — Excel

Extract three independent values from the actual workbook contents, often separate invoice and act sheets:

1. `Дата рахунка` — invoice date.
2. `Дата акта` — act date itself.
3. `Дата договора в акте` — referenced contract date inside the act, NOT the date of a new Word contract.

Where reliably available also extract invoice/act numbers, referenced contract number, customer name, total, source entity FOP/TOV, source year, filename and sheet/cell provenance. These are identification/context, not a requirement to build a full editor for all fields. The referenced contract number remains unchanged unless explicitly requested via notes.

Do not infer authoritative dates from filename, folder year, creation time or modification time. Support numeric/text dates, Ukrainian and Russian month names, Excel date cells, merged cells and placeholders. Distinguish multiple date-like strings by their semantic context. Prefer editable Excel sources; don't present stamped PDFs as separate accounting preparation sources. Do not merge distinct workbooks just because names or leading numbers match. Show ambiguous variants and allow explicit source selection.

The existing delivery catalog must retain only its agreed accounting variants: Excel without stamp and PDF with stamp. Do not reintroduce removed variants.

### Typed date extraction — critical

Use distinct typed states for full date (date-only ISO), year-only, intentionally blank, field not found, ambiguous, unsupported and extraction error. Preserve original representation where useful and enough provenance to diagnose extraction (filename, location, original relevant text, normalized value, warnings, extraction timestamp). Do not invent dates or turn failed extraction into an intentional blank.

Real example:

```
АКТ № 9 від __________________ 2026 р.
здачі-прийняття робіт (надання послуг)
по договору №12 від 06 травня 2025 р.
```

Expected: act number 9; act date is YEAR_ONLY with year 2026; referenced contract number 12; referenced contract date is 2025-05-06. Never convert a year-only value to January 1. The contract date must never be confused with the act date. Full dates, year-only dates and completely blank dates must remain distinct in source metadata, requested values, previews, snapshots and summaries. A blank date with a year is not completely blank.

### Safety and privacy

Read the archive without changing, renaming, deleting, moving or saving original documents. Do not execute macros or update external links. If Office automation is used, open read-only, suppress interactive prompts safely, isolate automation from existing interactive sessions, release COM resources and do not leave orphaned processes. Use isolated temporary copies if conversion/testing requires writing. Never upload complete Word/Excel/PDF documents. Store minimal necessary metadata, avoid sensitive output or credentials in logs, and retain existing authorization boundaries.

## 3. One-command synchronization

Preserve `make index`, `make index-dry`, `make help`, and the Windows desktop launcher. One normal run scans and synchronizes all configured sources. Support incremental extraction: cache unchanged-file metadata using a suitable fingerprint (relative path, size, mtime and content hash where appropriate) and parser/schema version; allow a documented full reindex. Mtime is for cache invalidation only, never a document date.

Retain current safety protections, transactional and idempotent imports, stable IDs, alias/customer association preservation, archive completeness checks, error codes, private index behavior. Track each archive independently: an unavailable source or incomplete scan must not deactivate its existing entries. A failed parse must not silently overwrite a previously reliable value; mark it stale and expose the error. Define consistent snapshot/transaction behavior on failures. Dry run must not modify the database or replace saved authoritative indexes or persistent extraction caches. Prevent stale imports after failed scans. Report per-source counts: scanned, parsed, cached, added, updated, unchanged, inactive, warnings/failures. Keep normal usage one command, with the three paths configured once in `.env.local`.

## 4. Preparation source selection

Use the existing numbered, year-filtered object browser behavior and styling: browse without automatically opening the mobile keyboard, optional search, original number and name, source year, all relevant results, numerical sorting. Provide independent preparation choices for protocols and accounting, supporting either or both within a preparation request. Allow multiple protocol packages and multiple accounting workbooks. A preparation request may consist only of accounting without an artificial protocol source.

Show original source identifiers, filename, year, FOP/TOV, invoice date or protocol range where available. Accounting selection supports search by name/number, year and FOP/TOV. Protocol and accounting numbers are independent. Offer confirmed associations and helpful search suggestions, but do not automatically equate similar legal entities or assign permanent fuzzy matches. Preserve manually confirmed associations across imports. Examples of potentially ambiguous names: Полтавахолод, Полтавабудрем, Полтаваоблбуд, Будсервис. Source selection must identify the exact workbook/object, including duplicate-looking names.

Show data freshness and compact warnings. Source year is independent from target preparation year; target year normally defaults to current year. Preserve the existing bounded document year selector conventions where applicable.

## 5. Mobile UX — «Было → Будет»

Use a reusable date component with the actual extracted original value on the left and a directly usable date picker for the requested value on the right. Show weekday for complete dates where useful. Below or beside the values, present compact touch-friendly selectable date chips/buttons containing concrete dates and short explanations. No long dropdown of abstract date transformation modes. Custom dates are always accessible via the calendar. Selected options must be clear. Avoid excessive cards, text, horizontal overflow, nested scrolling, tiny buttons and automatic keyboard focus.

Example (illustrative, not actual source data):

```
Дата измерений
Было 05.12.2025, Пт  →  Будет [07.12.2026 📅], Пн
[17.12.2026 · Сегодня] [05.12.2026 · Та же дата, новый год]
[07.12.2026 · Следующий понедельник] [05.12.2025 · Без изменений]
```

Suggestions are contextual, deduplicated and tested: actual today; same day/month in target year; following Monday only when the target-year equivalent falls on Saturday/Sunday; preserve original full date including year; related field date when applicable; custom calendar selection. No automatic weekend move. Weekend rules do not imply holiday-calendar support. Handle leap-day adjustments explicitly; no invalid calendar dates or timezone shifts. Use date-only values. Do not present an unconfirmed proposal as the actual date of measurements.

Exactly four primary independent date fields:

- Protocols: measurement date.
- Accounting: invoice date, act date, contract reference date in act.

No mandatory global date. Quick actions such as «Как дата измерений» and «Как в рахунке» copy the currently selected date once and show its concrete value. Other fields must not change unexpectedly. If multiple measurement dates are present, copying must identify which source date is used.

Defaults for new preparation requirements:

- Measurement date: today as a proposal; require explicit confirmation of the actual measurement date before the requirement can be ready/completed. No inference of performed measurements from an old date or suggested year. Conflicts/unknowns can be explicitly marked unresolved and must block readiness/completion until resolved.
- Invoice date: today as a proposal.
- Act date: preserve the source representation. Full date suggests today; year-only suggests target year with day/month blank; completely blank stays blank. Unknown/ambiguous source is shown honestly and requires explicit resolution.
- Contract reference date: preserve its exact source value including year by default. Never automatically change it when target year or other dates change. Preserve the reference number by default too. An intentional new value is a separate explicit choice.

### Special act UI

Show «Было → Будет» with a compact choice of `Полная дата`, `Только год`, `Без даты` (e.g. segmented controls), not a long date-mode dropdown. Full date uses date picker and chips; year-only uses a year selector; blank has a clear empty-state representation. Provide easy restoration of the original representation. When useful, show a small document-like preview without inventing unknown numbers or values. Support transitions among all three representations. For unreadable/conflicting source values display a warning rather than fictional or blank source data.

### Bulk changes — required, not optional

Support changing one field for multiple explicitly selected source files/packages at once. This is especially important when several accounting workbooks have the same contract reference date. Do not force the requester to edit each workbook individually.

- Select several workbooks or protocol packages with checkboxes; show selection count and select-all/clear actions.
- In a field-specific bulk editor, show individual original values and group files with matching original values (including year-only or blank where applicable). Grouping is a UI convenience, not document deduplication. Support selecting a group or arbitrary files, including files from different original-value groups.
- Choose the relevant field independently: measurement date, invoice date, act date, or contract reference date. Show only applicable sources for that field. Use the same date picker and concrete suggestion chips. For act dates allow full, year-only and blank. In mixed groups, do not imply a common source date that does not exist.
- Explicit `Применить к выбранным (N)` updates requested values only for the selected sources and field. Never touch unselected sources or unrelated fields. Display each original and new value after application. Support subsequent individual overrides, and clearly show differing requested values.
- `Без изменений` for a bulk selection must restore each source's own original value and representation, never copy one source's original date to the others. If an original value is unresolved, preserve the unresolved state rather than inventing a date.
- The contract reference must not participate in blanket copying from measurement/invoice/act dates. Its bulk editing is allowed only via an explicit action targeting that field. Preserve each reference number unless explicitly instructed otherwise.
- Bulk preparation changes are request metadata only, not edits to original files. Require confirmation of factual measurement dates even in bulk.

Common case: seven accounting workbooks, same invoice date applied to all, target year-only act date applied to all, old individual contract references preserved. Another case: five workbooks with identical contract date, two with another; change the first five in one action, leaving the other two untouched. Support both efficiently on mobile.

## 6. Persistence, executor UI and editing

Use backward-compatible database migrations, existing authorization and concurrency safeguards. Keep source metadata separate from order snapshots. Store stable source IDs, display metadata, source/target years, original typed values and representations, requested typed values, explicit preserve/replace/blank intent, extraction warnings, confirmation/unresolved state and notes. Include enough provenance to identify the actual file. Save a snapshot at submission: later indexing must not silently alter an existing request. Explicit refresh may be supported; never auto-replace historical snapshots.

Keep preparation requirements separate from delivery attachments. Preparation notes must support other instructions (numbers, sums, service lines, labels, contract validity, unusual edits) without building a structured editor for those fields now. Use stable IDs and centralized types. Existing delivery orders and history must remain intact.

The shared orders history must identify request type. The executor sees clear original → requested values by source document, including unchanged-but-important requirements such as preserving a contract date and number. Distinguish intentional year-only and blank states from errors and unresolved values. Provide preparation completion checkboxes and existing status behavior, independent from delivery completion. Unresolved required values must not be silently treated as ready. Keep copied WhatsApp summaries concise, with actual source IDs/years and explicit preservation requirements. Delivery summaries remain unchanged.

Edit requests using the same builder as creation: restore sources, original snapshots, requested dates, field selections, notes, and appropriate active context. Preserve prior revisions and completion of unchanged requirements, prevent stale writes and duplicate entries. Both roles can access relevant history under existing authorization rules. Preserve existing delete behavior. Keep preparation draft persistence compatible with existing encrypted PWA draft behavior; no private data in public service worker caches. Do not mark offline submission as successful.

## 7. Centralized configuration and design

All new Russian labels, section names, field names, chips, warnings, status/type names and messages must use existing centralized config. Centralize date formatting, weekday formatting, suggestion generation, date states and object/workbook label formatting. Keep stable identifiers independent of display names. Reuse existing visual style and components. The app is for two people, not a generic admin/ERP dashboard. Prefer a simple mobile navigation: Подготовка / Отправка / Заказы; respect role-specific actions. Keep common single-source workflows short and progressively disclose bulk and exceptional details.

## 8. Acceptance and verification

Implement end-to-end, not just a plan or UI mockup. Use meaningful automated tests and real read-only document verification. At minimum verify:

1. Source date 05.12.2025, target 2026: offer 05.12.2026 (Saturday) and 07.12.2026 (Monday), actual today, original and custom. Selecting an option immediately changes only the requested field. Measurements require factual confirmation.
2. Three accounting dates independent; change invoice and act while preserving an older contract date including year. Changing target year does not change preserved references.
3. Real year-only act example above: parse independently from contract reference; changing target year retains blank day/month. Test full/year-only/blank transitions and missing/ambiguous/error distinctions.
4. Copy measurement date to invoice and invoice to act explicitly; contract reference remains unchanged. Test leap years and timezone boundaries.
5. Bulk invoice and year-only act updates across seven workbooks; preserve each original contract reference. Select a subset sharing a contract date and update only that subset, allow individual override and bulk restore of each original. Test mixed dates and nonapplicable fields.
6. Multiple protocol packages and accounting sources; conflicts visible, no silently chosen arbitrary date, correct source identification.
7. Independent preparation and delivery pages: create, edit, submit and complete preparation-only requests without recipients; delivery-only requests remain simple and require no preparation fields. Both appear distinctly in shared history. Existing orders remain editable and retain completion/revision behavior.
8. Reindex after submission: current metadata updates, old order snapshot does not. Repeated imports idempotent; unchanged files cached; unavailable sources protected; dry run no persistent changes. Original documents unchanged; desktop launcher remains compatible.
9. Both roles, authorization, concurrency, editing state, draft restoration and offline failure. Mobile widths 320/360/390/430, tablet 768, desktop 1440. No keyboard on opening source browser, overflow, clipped labels or nested scroll.
10. Run existing and new tests, typecheck, lint, production build and relevant integration/browser tests. Use a disposable database/isolated schema, not production. Read representative actual `.doc`/`.docx` and `.xls`/`.xlsx` from protocol, FOP and TOV sources where available; compare values with actual source contents and proven existing automation detection. Verify legacy formats, year-only/blank acts, older contract references and multiple dates. Report which formats/layouts and real archives were actually checked, including any blockers. Synthetic tests alone cannot establish real archive compatibility.

## 9. Execution and definition of done

Treat this file as the authoritative feature specification. Create a practical milestone plan and maintain a concise progress/checklist file with decisions, verification evidence and remaining blockers; re-read this specification when resuming or after context compaction. Resolve technical details independently without expanding product scope. Do not stop after planning or after just the index/UI layer. Reconcile all acceptance criteria before completion.

Do not run destructive migrations, reset existing data, modify real documents, or automatically deploy to production. Provide reviewed production migration and deployment instructions. Do not expose credentials or private generated data in Git.

Update README and `.env.example` with new paths, sync/full-reindex commands, extraction and cache behavior, source selection/associations, independent modules, bulk dates, typed act dates, warnings, migration, deployment and testing instructions. Preserve one-command synchronization and existing desktop shortcut.

Final report: implemented features; important architecture and parsing reuse; supported formats and real verification results; limitations and warnings; database migrations; new environment variables; exact user commands; test results; deployment steps. Distinguish verified outcomes from assumptions or blocked tests. The feature is done when the requester can use the separate mobile preparation page to select actual source documents, view their existing dates, choose independent or bulk requested values, and submit an unambiguous request that the executor can review and complete, while the existing delivery page and all historical orders continue working.
