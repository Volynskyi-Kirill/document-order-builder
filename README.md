# Бюро документов

A private Russian-language document order builder for a requester and an executor. The requester chooses a customer, taps a preset or individual document cards, reviews each email, and creates the order. The executor opens **Заказы** on another device to prepare the files and track progress.

## Preparation and delivery

The requester opens **Подготовка** (`/#prepare`) or **Отправка** (`/`). **Заказы** (`/#orders`) filters both types. The executor opens history and works from those same snapshots. A preparation request has no customer, recipient or email prerequisite. No documents are edited, attached or mailed by the application.

1. Choose **Протоколы** and/or **Бухгалтерия**. Browse the latest source year, switch year or select all years, optionally filter by ФОП / ТОВ, number, name or alias. Rows sort by original number, with unnumbered rows last. Tap a row to select it and tap again to deselect. **Убрать** on the card has the same effect. **Закрыть** collapses the list. Suggestions only change the search. Check individual file evidence when a package shows different dates or a field is unavailable.
2. **Год подготовки** defaults to the current local year. **Было → Будет** compares the source snapshot and the request. Today is a proposal for measurements, invoices and fully dated acts. Confirm the actual measurement date explicitly. A weekend equivalent offers the next Monday separately. February 29 offers February 28 in a non-leap year. There is no holiday adjustment. Related-date chips copy once.
3. Acts support full dates, a year with blank day/month, and an intentional blank. Only the default year-only act follows the target year. A contract reference in the act keeps its own date and number. Specify number, sum, service line or other changes in **Особые указания**. Unknown fields can remain unresolved pending a requester edit. An executor cannot check unresolved requirements or mark the request ready or sent.
4. **Изменить сразу несколько** selects one field at a time. Select a group of matching originals, individual sources or all applicable sources. Choose a value and tap **Применить к выбранным**. **Без изменений** restores each original independently. Confirm bulk measurements explicitly. Review the compact summary or override individual fields before submitting.
5. The shared order screen shows per-field completion, notes, prior revisions and a copyable summary. The requester can edit the original snapshot even after reindexing. A new source changed since selection must be reselected. A conflicting order edit requires reopening the latest version. Offline edits use the encrypted local draft. Wait for the server confirmation before treating anything as submitted.

The last active tab, per-tab archive years, organization and target year are saved with the preparation request. New orders use the most recent preferences on that browser. Older orders without saved preferences start from their selected sources. Switching tabs or filters leaves all requirements in the order. The server checks an explicit removal list when saving edits. Incomplete legacy drafts retain omitted saved sources. Earlier revisions remain historical. If a past edit already removed a required source, review the prior version and explicitly reselect and verify the source before saving.

## Run locally

Use Node.js 24 LTS, npm, PostgreSQL 16 or newer, and Python 3.10+ for indexing. From the repository directory:

```sh
npm ci
cp .env.example .env.local
```

On Windows use `Copy-Item .env.example .env.local`. Create an empty UTF-8 Postgres database (a Neon branch also works). Configure the values below in the local file. Run:

```sh
npm run migrate
npm run dev
```

Open **http://localhost:3000**. Accounts are fixed to two roles. Choose a profile and enter its password. Manual customer entry works before the first index import.

| Variable | Purpose |
| --- | --- |
| DATABASE_URL | PostgreSQL connection for the application. Use Neon's pooled URL with the supplied TLS settings. |
| DATABASE_URL_UNPOOLED | Neon's direct connection for migrations and imports. An existing `DIRECT_DATABASE_URL` takes precedence. If neither is set, both scripts use `DATABASE_URL`. |
| MIN_ARCHIVE_YEAR | Earliest archive folder year to scan, inclusive. Defaults to `2024` on the indexing machine. |
| ARCHIVE_PATH | WSL protocol archive root for local synchronization. |
| ACCOUNTING_FOP_PATH | WSL ФОП workbook root. |
| ACCOUNTING_TOV_PATH | WSL ТОВ accounting root, including the nested historical tree. |
| DEFAULT_FOLDER_YEAR | Optional initial customer-search folder year, for example `2026`. |
| REQUESTER_PASSWORD_HASH | Salt and scrypt verifier for the requester. |
| EXECUTOR_PASSWORD_HASH | Separate verifier for the executor. |
| APP_ORIGIN | Set to the exact public HTTPS origin without a trailing slash behind a terminating proxy if request scheme or host differs. |

### Create the two credentials

Use two distinct passwords of at least 12 characters. Generate each verifier separately. In PowerShell 7:

```powershell
Read-Host 'Password' -MaskInput | node scripts/password.mjs
```

In Bash:

```bash
read -rs -p "Password: " bureau_password
printf '%s' "$bureau_password" | node scripts/password.mjs
unset bureau_password
```

Copy each output to its environment variable. The server checks scrypt verifiers and issues random, hashed-in-database sessions with HttpOnly, SameSite=Strict cookies and a 30-day expiry. Production cookies require HTTPS. Login throttling lives in PostgreSQL. Rotating a verifier invalidates that role's sessions and its device draft key. Submit important drafts before rotation.

## Deployment and installation

1. Create a private Neon project, choose a branch and obtain its pooled and direct PostgreSQL connection strings. Use a separate branch for previews.
2. Run `npm run migrate` against the intended database from a trusted machine. Migrations run in a transaction, lock concurrent migration runs and record applied filenames. Add later changes as new numbered SQL files.
3. Import this repository into Vercel as a Next.js project. Select Node 24, configure the production environment variables and deploy with `npm run build`. Keep credentials server-side. The deployed application only needs the runtime connection and password verifiers.
4. Sign in on the phone and computer at the same HTTPS deployment. Use the Android browser's install action or Safari’s Share → Add to Home Screen on iOS.

A service worker caches a public offline notice. Open forms support offline editing. Reopening the app requires connectivity for authentication. Unsent drafts are encrypted in browser storage with an AES-GCM key obtained after login. Submitted orders live in PostgreSQL. History and details refresh every 15 seconds. Only a successful server response confirms submission.

## Existing installation rollout

Use a trusted WSL checkout. Keep the existing private `.env.local` and password verifiers. Confirm the target database and any shell overrides, particularly `DIRECT_DATABASE_URL` and `DATABASE_URL_UNPOOLED`. Take a database backup or Neon restore point. Rehearse on a disposable branch with its own URLs and isolated checkout first.

1. Install Node dependencies and local readers. Use Ubuntu with Python 3.10+, pip, apt package lists, GNU Make and util-linux. If the Ubuntu package lists are missing, run `sudo apt-get update` first. The reader setup downloads antiword when absent and installs python-calamine 0.10.0 in ignored `private/readers/`. Run setup after a Python runtime change.
2. Add the three paths below to the local environment. On the intended branch run the following in order, inspecting dry-run counts and warnings before synchronizing.

```sh
npm ci
make index-setup
npm run migrate
make index-dry
make index
npm run typecheck
npm run lint
npm test
npm run build
```

3. Migration `002_preparation.sql` adds a source table and index. No delivery entries, customers, orders or revisions are rewritten. Existing bodies without a kind are delivery orders. Preparation stores its type, target, instructions, original source metadata and requirement UUIDs in the existing order JSONB, with normal version locks, revisions and completion. The migration runner applies missing files in order.
4. Deploy the reviewed revision through the linked Vercel Next.js project with Node 24, `npm ci`, `npm run build`, pooled `DATABASE_URL`, both original password hashes and the exact HTTPS `APP_ORIGIN` when needed. Use preview credentials and a separate database for preview. Keep WSL paths, direct connection strings, indexes and reader packages off Vercel. Use the Git integration to deploy the reviewed commit to Preview, verify both roles, then deploy that revision with Production variables. Refresh both devices before creating preparation requests. The v1 client cannot read mixed history, so after the first preparation submission use a v2-compatible revision for rollback. Keep the additive migration and saved snapshots in place.

## Building a delivery order

- Search by name, original folder, number or alias. Use the year filter for historical folders. Tap the manual-entry action for a new customer. The search result includes the source year and original folder name.
- **Год папки** lists active indexed years from newest to oldest and includes **Все годы**. Set `DEFAULT_FOLDER_YEAR=2026` in `.env.local` to choose an initial year. If the setting is missing, invalid or unavailable, the filter starts at the latest indexed year. An empty index starts at **Все годы**. The filter only affects customer search.
- The year defaults to the current year. Cards show selection for the active email, object and year. Presets add missing variants. The preview always includes all years and emails.
- Under **Объекты и письма**, add a measurement object or another email. Select the destination email before adding its items. The **Для объекта** selector includes **Общие документы** for shared accounting or contracts. Each email has its own recipient. To move an item, remove it from its current email and select it in the other.
- Expand **Дополнительно** for a custom document and note. Add an item note in the preview or general instructions at the end. Use **Копировать заказ** for a WhatsApp summary.
- Requester edits save a previous requirements snapshot, advance the order version and set **Требует уточнения**. A concurrent change raises a conflict. Reopen the current order before editing again. Executors have private notes, completion checkboxes and status controls, including **Отправлен**.

## Index and synchronize the filesystem archive

Run these commands from the repository root on Linux or WSL with GNU Make, `flock` (from util-linux), Node.js and Python available. They work from zsh. Install dependencies and run `npm run migrate` once for a new database before the first import. Set the archive roots and optional minimum year once in `.env.local` and quote the value to preserve spaces.

```dotenv
MIN_ARCHIVE_YEAR=2024
ARCHIVE_PATH="/mnt/d/IMPORTANT/ПАПА РАБОТА/Д_ЭТЛ_Протоколы-замеров"
ACCOUNTING_FOP_PATH="/mnt/d/IMPORTANT/ПАПА РАБОТА/Д_Бухгалтерия_фоп_рахункы-фоп"
ACCOUNTING_TOV_PATH="/mnt/d/IMPORTANT/ПАПА РАБОТА/Д_Бухгалтерия-ТОВ/1 Бухгалтерия ТОВ"
```

```sh
make index-setup # Once on Ubuntu/WSL
make index      # Scan, validate, and synchronize. Use for the first import and each update.
make index-dry  # Preview the same synchronization.
make index-full # Ignore the extraction cache, re-extract and synchronize.
make help       # List commands.
```

For the archive cutoff and selector update on an existing v2 installation, no new SQL migration is required. Run `make index-dry`, check the per-source counts, then run `make index` once. The existing desktop shortcut runs the same synchronization. No full reindex or shrink override is needed. Deploy the updated UI and API together and refresh open clients before editing.

The scanner skips earlier four-digit directories before reading documents in all three trees, including nested accounting years. The cutoff applies to directory years only. A 2015 contract date in a 2025 workbook is preserved. The normal sync marks previously indexed older entries inactive, retaining IDs, aliases, customer links, orders and snapshots. The selector lists active source years after synchronization. Lower the setting and sync again to reactivate matching paths. This setting is independent of the preparation target year, date pickers and `DEFAULT_FOLDER_YEAR`.

To run `make index` manually from Windows without opening a WSL shell, use [scripts/sync-index.cmd](scripts/sync-index.cmd) (which invokes [scripts/sync-index.sh](scripts/sync-index.sh) in the `Ubuntu` WSL distribution, loads `nvm` if installed, uses `.env.local`, prints the summary and exit status, and keeps the window open). A desktop shortcut **«Бюро — синхронизация»** can be created pointing to `cmd.exe /c "\\wsl.localhost\Ubuntu\home\kyrylo\projects\pet\father-work\D_O_B\scripts\sync-index.cmd"` with working directory `%USERPROFILE%`.

A successful `make index` publishes `private/customer-index.json` and creates its directory if needed. The dry run rolls back the database transaction and leaves the saved index alone. Both commands summarize scanned, added, updated, unchanged and newly inactive entries, plus the total number of parsing warnings. The saved JSON includes each warning alongside its folder.

The delivery scanner reads immediate customer directories inside four-digit year directories. It skips files, dot directories, Windows hidden/system entries and reparse points. It retains the exact folder spelling, annotation and relative path. The stable ID is SHA-256 of the UTF-8 relative path using a forward slash. A rename is a new entry. Parsing is heuristic: an isolated final number can be a protocol or part of a name. Inspect warnings and original names when ambiguous. A scan that cannot read the archive fails before replacing the previous snapshot.

Each run checks the archive path and database connection before scanning. It imports only the fresh scan. Missing folders become inactive, and repeating an unchanged import writes zero entries. An empty scan is always rejected. If more than half of the active entries from any in-scope year are missing, the import stops. For intentional bulk removals, verify the mounted archive and run `ALLOW_ARCHIVE_SHRINK=1 make index-dry` followed by `ALLOW_ARCHIVE_SHRINK=1 make index`. On the first import, verify all intended years are present because the database has no prior entries for comparison.

### Preparation extraction, cache and warnings

The WSL-only scanner discovers numbered packages under year directories (including older single-letter groups), recurses through package subfolders and searches accounting trees with a four-digit year component. It ignores lock files, known backups, comments, report covers and templates, and never offers PDFs. A workbook retains its own source ID even when numbers match. IDs hash the archive key and exact relative path. Moving or renaming a file can create a new source.

Static readers use antiword for legacy Word, WordprocessingML for ZIP documents, and Calamine for Excel. They do not start Office, execute macros, recalculate formulas or follow external links. The rules adapt the neighboring automation’s standalone dates, certificate exclusions, heading window and separate invoice, act and contract contexts. A text window approximates Word layout. Scans, drawings, hidden or unusual headers, missing cached formula values and old separate forms can require manual verification. A blank needs a recognizable placeholder. No date comes from a path or filesystem timestamp. Expand **Исходные файлы** for relative names, extracted text, cell or text position and timestamps. Dates outside normal calendar values, ambiguous, missing, unsupported and unreadable values stay distinct. Warnings count uncertain aggregate fields. Failures count unreadable files. A previously reliable date is displayed separately as stale when extraction fails. Check the original locally before resolving it.

The mode-0600 private snapshot contains the delivery index, preparation metadata and per-file parser cache keyed by archive, path, size, microsecond mtime and parser version. The database receives metadata only. Use `make index-full` after same-size changes preserving timestamps, a root replacement or to retry cached failures. This refreshes extraction timestamps. Regular unchanged runs reuse them. Keep `private/` private, including on shared machines.

Configured roots share a PostgreSQL import lock and one transaction. Each archive has its own availability checks and inactivity updates. Missing optional accounting configuration skips that archive. A configured inaccessible root, scan failure, empty accounting index or unexpected shrink aborts the whole run. Correct the mount and retry. A dry run rolls back and never publishes files. The staged snapshot is renamed after commit. If publication fails after commit, correct local permissions and run `make index-full` again. The Makefile always scans afresh. The standalone legacy JSON import is delivery-only.

### Explicit aliases and customer associations

Each source entry stays independent until explicitly associated. The first submitted selection of an unassociated customer folder creates a customer record. To curate mappings in a trusted SQL client, find the entry by its original name and year:

```sql
SELECT id, meta->>'original' AS folder, customer_id, aliases
FROM source_entries WHERE meta->>'year' = '2025'
ORDER BY meta->>'original';
```

For example, in a transaction create a customer with `INSERT INTO customers VALUES (gen_random_uuid(), 'Название заказчика') RETURNING id`, or select an existing ID. Set `source_entries.customer_id` to that UUID and `aliases` to an array of alternate names for each individually verified source ID. Import only updates metadata and availability. Orders retain their original customer and object snapshots. Manual customers are searchable across orders.

For preparation, inspect exact paths in a trusted SQL client. Associate only confirmed matches. The example uses psql variables set to reviewed IDs.

```sql
SELECT id, archive, meta->>'path', customer_id, aliases
FROM preparation_sources WHERE active ORDER BY archive, meta->>'path';
UPDATE preparation_sources
SET customer_id = :'customer_uuid'::uuid, aliases = ARRAY[:'confirmed_alias']
WHERE id = :'source_id';
```

The example replaces the alias array. Keep existing aliases when editing it. Matching protocol paths also inherit delivery search aliases and, absent an explicit preparation association, the linked customer. Imports keep these associations. Similar names never establish a permanent link.

## Configuration and persistence

- `src/config/catalog.ts` defines stable document IDs, display names, descriptions and preparation instructions, format and stamp labels, groups, display order, availability, presets, recipients and statuses. Change the display name to update cards, history and copied text. Preserve existing IDs. Retire a document by setting its availability to false. Assemble presets from the IDs in their desired order.
- `src/config/text.ts` contains interface wording, errors and PWA branding.
- `src/lib/order.ts` defines validation and selection rules. Each order stores a validated JSONB snapshot containing the customer ID, objects, explicit email groups and individually identified items. A null object ID denotes shared documents. Server transactions maintain revisions and completion state. Source metadata, customer identities, sessions and revisions have separate tables.
- The app records what future emails should contain. The executor prepares and sends the files using their existing tools.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Unit tests use Node and Python (`python3` on PATH). On Windows run the Python portion with `py -3 -m unittest discover -s tests -p "*_test.py"`. For the import integration suite on Linux or WSL, set `TEST_DATABASE_URL` to a disposable database and run `npm run test:import`. It exercises both Makefile targets against an isolated schema and temporary archive, then removes its fixtures.

For browser tests, start a migrated **test instance** with the two test password verifiers. Set `TEST_URL` to its origin, `TEST_REQUESTER_PASSWORD` and `TEST_EXECUTOR_PASSWORD` to the corresponding passwords, and `CHROMIUM_PATH` to an installed Chrome/Chromium executable. Run `npm run test:e2e`. This creates synthetic orders and exercises separate requester and executor browser sessions at phone, tablet and desktop widths. Local production-mode browser tests use the loopback secure-context exception.


### V2 integration checks

Use a disposable local PostgreSQL database and test credentials only. Set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DIRECT_DATABASE_URL` and `TEST_DATABASE_URL` to the same test target. Run the migration and synchronization commands above in a separate checkout with the test configuration. Run `npm run test:import` to exercise temporary archives, rollback, stale values, aliases, repeated imports and immutable snapshots. Run `TZ=Pacific/Kiritimati npm test` and `TZ=America/Los_Angeles npm test` for calendar boundaries.

For production-mode browser checks, set `APP_ORIGIN=http://localhost:3741` and `TEST_URL=http://localhost:3741`, set the two test verifiers and their corresponding test password variables, and set `CHROMIUM_PATH`. Start `npm run start -- -p 3741 -H 127.0.0.1` after building. In a second terminal with the same test variables run `npm run test:e2e` and `npm run test:preparation`. The latter expects the default 2024+ archive with a fully dated package, a conflicting package, two TOV workbooks from 2025 and seven TOV workbooks containing year-only acts and complete contract references. It creates and deletes test requests. Avoid sharing browser traces or private database dumps.
