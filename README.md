# Бюро документов

A private Russian-language document order builder for a requester and an executor. The requester chooses a customer, taps a preset or individual document cards, reviews each email, and creates the order. The executor opens **Заказы** on another device to prepare the files and track progress.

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
| ARCHIVE_PATH | Path to the archive root for `make index` and `make index-dry`. |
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

## Building an order

- Search by name, original folder, number or alias. Use the year filter for historical folders. Tap the manual-entry action for a new customer. The search result includes the source year and original folder name.
- **Год папки** lists active indexed years from newest to oldest and includes **Все годы**. Set `DEFAULT_FOLDER_YEAR=2026` in `.env.local` to choose an initial year. If the setting is missing, invalid or unavailable, the filter starts at the latest indexed year. An empty index starts at **Все годы**. The filter only affects customer search.
- The year defaults to the current year. Cards show selection for the active email, object and year. Presets add missing variants. The preview always includes all years and emails.
- Under **Объекты и письма**, add a measurement object or another email. Select the destination email before adding its items. The **Для объекта** selector includes **Общие документы** for shared accounting or contracts. Each email has its own recipient. To move an item, remove it from its current email and select it in the other.
- Expand **Дополнительно** for a custom document and note. Add an item note in the preview or general instructions at the end. Use **Копировать заказ** for a WhatsApp summary.
- Requester edits save a previous requirements snapshot, advance the order version and set **Требует уточнения**. A concurrent change raises a conflict. Reopen the current order before editing again. Executors have private notes, completion checkboxes and status controls, including **Отправлен**.

## Index and synchronize the filesystem archive

Run these commands from the repository root on Linux or WSL with GNU Make, `flock` (from util-linux), Node.js and Python available. They work from zsh. Install dependencies and run `npm run migrate` once for a new database before the first import. Set the archive root once in `.env.local` and quote the value to preserve spaces.

```dotenv
ARCHIVE_PATH="/mnt/d/IMPORTANT/ПАПА РАБОТА/Д_ЭТЛ_Протоколы-замеров"
```

```sh
make index      # Scan, validate, and synchronize. Use for the first import and each update.
make index-dry  # Preview the same synchronization.
make help       # List commands.
```

To run `make index` manually from Windows without opening a WSL shell, use [scripts/sync-index.cmd](scripts/sync-index.cmd) (which invokes [scripts/sync-index.sh](scripts/sync-index.sh) in the `Ubuntu` WSL distribution, loads `nvm` if installed, uses `.env.local`, prints the summary and exit status, and keeps the window open). A desktop shortcut **«Бюро — синхронизация»** can be created pointing to `cmd.exe /c "\\wsl.localhost\Ubuntu\home\kyrylo\projects\pet\father-work\D_O_B\scripts\sync-index.cmd"` with working directory `%USERPROFILE%`.

A successful `make index` publishes `private/customer-index.json` and creates its directory if needed. The dry run rolls back the database transaction and leaves the saved index alone. Both commands summarize scanned, added, updated, unchanged and newly inactive entries, plus the total number of parsing warnings. The saved JSON includes each warning alongside its folder.

The scanner reads immediate customer directories inside four-digit year directories. It skips files, dot directories, Windows hidden/system entries and reparse points. It retains the exact folder spelling, annotation and relative path. The stable ID is SHA-256 of the UTF-8 relative path using a forward slash. A rename is a new entry. Parsing is heuristic: an isolated final number can be a protocol or part of a name. Inspect warnings and original names when ambiguous. A scan that cannot read the archive fails before replacing the previous snapshot.

Each run checks the archive path and database connection before scanning. It imports only the fresh scan. Missing folders become inactive, and repeating an unchanged import writes zero entries. An empty scan is always rejected. If more than half of the active entries from any year are missing, the import stops. For intentional bulk removals, verify the mounted archive and run `ALLOW_ARCHIVE_SHRINK=1 make index-dry` followed by `ALLOW_ARCHIVE_SHRINK=1 make index`. On the first import, verify all intended years are present because the database has no prior entries for comparison.

### Explicit aliases and customer associations

Each source entry stays independent until explicitly associated. The first submitted selection of an unassociated customer folder creates a customer record. To curate mappings in a trusted SQL client, find the entry by its original name and year:

```sql
SELECT id, meta->>'original' AS folder, customer_id, aliases
FROM source_entries WHERE meta->>'year' = '2025'
ORDER BY meta->>'original';
```

For example, in a transaction create a customer with `INSERT INTO customers VALUES (gen_random_uuid(), 'Название заказчика') RETURNING id`, or select an existing ID. Set `source_entries.customer_id` to that UUID and `aliases` to an array of alternate names for each individually verified source ID. Import only updates metadata and availability. Orders retain their original customer and object snapshots. Manual customers are searchable across orders.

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
