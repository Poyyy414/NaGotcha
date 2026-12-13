# NaGotcha!
Project Demo Link: https://nagotcha-1.onrender.com/

NaGotcha! is a responsive campus lost-and-found web application. Campus users can create and verify an account, report lost or found items, browse approved reports, submit ownership claims, and track their activity. Administrators review reports and claims, record physical handovers, view dashboard counts, and manage user accounts with soft deletion.

## Repository completeness warning

A clean database cannot currently be built from this repository alone. The application and migration files refer to a base `database/schema.sql`, but that file is not present in the working tree or the only Git commit. The server also calls `review_claim` and `complete_handover` and reads handover columns that are not created by either checked-in migration. No database test SQL is checked in.

If you already have the working Supabase database, the application can use it. For a new Supabase project, restore the missing base schema and the missing claim/handover SQL from the team's authoritative source before continuing. Do not infer or improvise a production schema from the JavaScript files.

## Features

- Email/password registration with Brevo email OTP verification
- Login, logout, password recovery, profile editing, and session invalidation
- Lost/found report creation and editing with Cloudinary photos
- Public browsing with search, filters, pagination, and item details
- Ownership claims and a personal claims list
- Administrator report approval and rejection
- Administrator claim approval, rejection, and handover recording
- Administrator user CRUD with soft delete and restore
- Responsive and accessible green-and-gold interface

## Technology stack

| Area | Technology used in this repository |
| --- | --- |
| Client | React 19, React DOM, React Router, Vite 8, Tailwind CSS 4 |
| Server | Node.js ES modules, Express 5, cookie-parser |
| Database | Supabase Postgres through `@supabase/supabase-js` |
| Authentication | Custom `users` table, bcrypt password hashes, JWT HTTP-only cookie |
| Email | Brevo transactional email REST API |
| Images | Cloudinary Node SDK; `items.image_name` stores a Cloudinary public ID |
| Validation | Server-side validation plus Zod where used by the item routes |
| Lint/build | Oxlint and Vite |

This project does not use Supabase Auth. The Express server uses a server-only Supabase secret/service-role key and implements application sessions itself.

## Prerequisites

- Node.js **22.12.0 or newer**. The repository was checked with Node.js **24.15.0**. Vite's lockfile requires Node `^20.19.0 || >=22.12.0`, while current server dependencies require Node 22 or newer.
- npm (npm 11.12.1 was used during the documentation audit)
- A Supabase project containing the required schema and database functions
- A Cloudinary account for report photos
- A Brevo account with a transactional sender verified
- Git

## Folder structure

```text
NaGotcha/
|-- README.md
|-- .gitignore
|-- client/
|   |-- public/                 # Favicon and public icons
|   |-- src/                    # React pages, layouts, API clients, and styles
|   |-- .env.example            # Documents that the client needs no env values
|   |-- package.json
|   `-- vite.config.js          # Proxies /api to localhost:5000 in development
|-- server/
|   |-- migrations/
|   |   |-- 20261208_email_otp.sql
|   |   `-- 20261209_item_approval.sql
|   |-- scripts/
|   |   `-- seed_demo.mjs       # Explicitly confirmed fake demo data seed
|   |-- .env.example
|   |-- index.js                # Express entry point; listens on port 5000
|   |-- auth.js                 # Registration, OTP, login, and session middleware
|   |-- items.js                # Public and signed-in report routes
|   |-- claims.js               # Signed-in user's claims route
|   |-- adminItems.js           # Administrator report review routes
|   |-- adminClaims.js          # Administrator claim, handover, and stats routes
|   |-- adminUsers.js           # Administrator user-management routes
|   |-- profile.js              # Profile and password-change routes
|   |-- emailOtp.js             # OTP hashing and Brevo delivery
|   |-- supabase.js             # Server-only Supabase client
|   `-- package.json
`-- shared/
    `-- itemCategories.mjs      # Category list shared by client and server
```

The expected `database/schema.sql` directory/file is not currently present.

## Installation

### 1. Clone and check Node.js

```powershell
git clone <repository-url>
cd NaGotcha
node --version
npm --version
```

Use Node 22.12.0 or newer. Node 24 is the version tested with this project.

### 2. Install server dependencies

```powershell
cd server
npm ci
Copy-Item .env.example .env
```

Edit `server/.env` and replace every placeholder. Keep this file local; it is ignored by Git.

### 3. Install client dependencies

From the repository root:

```powershell
cd client
npm ci
Copy-Item .env.example .env
```

The current client does not read environment variables, so copying its example is optional. In development, Vite sends relative `/api` requests to `http://localhost:5000` using `client/vite.config.js`.

### 4. Prepare Supabase

Create or select a Supabase project, then open its SQL Editor. Apply the database files in the ordered list below. A new installation is blocked until the missing base schema and claim/handover definitions are restored.

After applying SQL, obtain these values from the Supabase project settings:

- Project URL -> `SUPABASE_URL`
- Server-side secret/service-role key -> `SUPABASE_SECRET_KEY`

The secret key bypasses normal client restrictions and must exist only in `server/.env`. Never add it to the React client or commit it.

### 5. Configure Cloudinary

1. Create or open a Cloudinary account.
2. Copy the cloud name, API key, and API secret from the Cloudinary dashboard.
3. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `server/.env`.
4. Restart the server after changing the file.

The server performs signed uploads with the API secret and stores only the returned public ID in `items.image_name`. No unsigned upload preset is used by the checked-in code. The `nagotcha/items` folder is supplied by the server during upload.

### 6. Configure Brevo

1. In Brevo, create a transactional email API key (v3 API key).
2. Add and verify a transactional sender email.
3. Put the API key in `BREVO_API_KEY`.
4. Put the **exact verified sender address** in `BREVO_SENDER_EMAIL`.
5. Restart the server.

The application calls `https://api.brevo.com/v3/smtp/email`. It does not use an SMTP key, so an `SMTP_KEY` variable has no effect. Gmail can be a recipient; the sender still has to be verified in Brevo and the Brevo account must be permitted to send transactional email.

### 7. Start the application

Server terminal:

```powershell
cd server
npm run dev
```

Client terminal:

```powershell
cd client
npm run dev
```

Open the URL printed by Vite, normally `http://localhost:5173`. The API health endpoint is `http://localhost:5000/api/health`.

## Database installation order and rerun safety

| Order | File or required definition | Present? | Safe to rerun? | Notes |
| ---: | --- | :---: | :---: | --- |
| 1 | `database/schema.sql` | No | Unknown | Required base tables include at least `users`, `items`, and `claims`. Restore the authoritative file before a clean install. |
| 2 | `server/migrations/20261208_email_otp.sql` | Yes | Yes, on the expected schema | Adds verification/session columns, OTP table, indexes, functions, RLS, and service-role grants with `IF NOT EXISTS`/`CREATE OR REPLACE`. It does not repair an incompatible pre-existing OTP table. |
| 3 | `server/migrations/20261209_item_approval.sql` | Yes | Yes, on the expected schema | Adds report-review fields/index/function and replaces the claim guard. Its guarded first-install data update runs only when `review_status` is first added. It does not repair every possible partially applied older migration. |
| 4 | Claim review/handover SQL | No | Unknown | The running server expects `review_claim`, `complete_handover`, `items.handed_over_by`, and `items.handed_over_at`. These must be in the restored base schema or a missing later migration. |
| 5 | Database test SQL | No | Not applicable | No checked-in SQL test file exists. Restore the project's tests before claiming database verification. |

Run each SQL file as a complete script in the Supabase SQL Editor. Do not rerun an older downloaded non-idempotent copy of the item-approval migration if the repository version is available.

## Creating the first administrator

The admin Users page cannot bootstrap itself because all admin routes already require an administrator. Use this one-time process:

1. Start the application and register the intended administrator through `/signup`.
2. Complete Brevo email verification normally.
3. In the Supabase SQL Editor, confirm the account and promote only that row:

```sql
update public.users
set role = 'admin'
where lower(email) = lower('replace-with-the-verified-admin-email@example.com')
  and deleted_at is null
returning user_id, full_name, email, role;
```

4. Confirm that exactly one intended row was returned.
5. Log out and sign in again, then open `/admin`.

Do not insert a plaintext password through SQL. Normal registration hashes the password with bcrypt before storage.

## Fake demo data

`server/scripts/seed_demo.mjs` is explicitly labeled demo-only and refuses to run without confirmation. It creates three fake accounts under the reserved `example.invalid` domain and four reports whose names, titles, descriptions, and locations are visibly marked `DEMO`.

Only run it against a disposable development Supabase project after the complete schema and migrations are installed:

```powershell
cd server
npm run seed:demo -- --confirm-demo-data
```

All fake demo accounts use `DemoOnly!123`. The script prints this value after completion. Rerunning it updates the same demo users and reports instead of intentionally creating new copies. It resets demo passwords and invalidates their previous sessions.

Never run the demo seed against production. The script cannot determine whether a configured Supabase project is production; the confirmation flag is the deliberate safety boundary.

## Checks and tests

Client checks available in the repository:

```powershell
cd client
npm run lint
npm run build
```

Server syntax and smoke checks:

```powershell
cd server
npm run check
npm run dev
curl.exe http://localhost:5000/api/health
```

Expected health response:

```json
{"ok":true}
```

There is no implemented server test suite: `server/package.json` still contains the default failing `npm test` placeholder. There is also no database test SQL in this repository. These are known documentation gaps, not passing tests.

## Environment variables

The complete server list, placeholders, and one-line descriptions are in `server/.env.example`. The client currently reads no environment variables; `client/.env.example` records that fact. Variables found in local files but not referenced by source code are intentionally excluded.

## Git and secret-handling audit

The root `.gitignore` now excludes:

- every `.env` variant except `.env.example`
- `node_modules`
- `dist`, `dist-ssr`, `build`, and `coverage`
- runtime/package-manager logs
- common local-only files

Audit results for the current repository:

- Git history contains one commit.
- No real `.env` file appears in the tracked file list or history.
- A high-confidence pattern scan found no application API keys, private keys, or JWTs in first-party source or the two DOCX files.
- Similar patterns occur inside tracked third-party `server/node_modules` documentation/source/tests; inspection identified them as vendor examples, parser patterns, or fixtures, not project credentials.
- `server/node_modules` and several server log files were already tracked in the initial commit. Adding ignore rules prevents new untracked copies, but Git continues tracking files that were committed previously.

Remove those generated files from the Git index without deleting local dependencies:

```powershell
git rm -r --cached server/node_modules
git rm --cached server/*.log
git add .gitignore
git commit -m "chore: stop tracking dependencies and runtime logs"
```

That commit removes the files from the current tree but not from the old commit. No history rewrite is justified by the audit because no project secret was detected. If a real key is ever found, revoke/rotate it first, then use an approved history-rewrite procedure with the whole team.

Pattern scanning reduces risk but is not a mathematical proof that arbitrary files contain no secret. Keep GitHub or another repository host's secret scanning enabled when available.

## Troubleshooting

### `EADDRINUSE: address already in use :::5000`

Another server process is listening on port 5000. In PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 5000 -State Listen |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

Stop any old `node --watch` terminal with `Ctrl+C`, then run `npm run dev` again.

### `Missing SUPABASE_URL or SUPABASE_SECRET_KEY`

Create `server/.env` from the example, fill both values, and restart the server. The server resolves `.env` relative to `server/index.js`, not the terminal's current directory.

### Login, registration, or admin pages return HTTP 500

Check the server terminal for the safe database error code. Confirm the correct Supabase project is configured and that the base schema plus all migrations/functions are installed. A clean install is not reproducible until the missing SQL listed above is restored.

### Admin report page says reports could not be loaded

Confirm `20261209_item_approval.sql` was applied, the logged-in account has `users.role = 'admin'`, and the Supabase project has reloaded its PostgREST schema. The checked-in migration ends with a schema reload notification.

### `column "review_status" already exists`

This error comes from an older non-rerunnable migration copy. Use the guarded repository version. If an older script stopped partway through, inspect the actual columns and constraints before rerunning; the current migration does not reconstruct every arbitrary partial state.

### Brevo returns 401, 403, or the app shows HTTP 502

- Create a new Brevo **transactional API v3** key and copy it without extra spaces.
- Verify that `BREVO_SENDER_EMAIL` exactly matches a verified Brevo sender.
- Check Brevo account restrictions or authorized-IP settings.
- Restart the Express server after changing `.env`.
- Read the server log for the provider status/code; the API intentionally sends a generic safe message to the browser.

The recipient being Gmail is not itself a reason to change the sender configuration.

### A deployed React route returns `Not Found` after refresh

The production frontend is a Render Static Site, so React Router needs one Render rewrite rule. In the frontend service, open **Settings > Redirects/Rewrites** and add:

| Source | Destination | Action |
| --- | --- | --- |
| `/*` | `/index.html` | `Rewrite` |

Redeploy, then directly open a nested URL such as `/signup` or `/my-reports`. The Express server also serves `client/dist` with an SPA fallback when both builds are deployed together, but that cannot configure a separate Render Static Site's CDN.

### Photo upload returns 503 or 502

HTTP 503 means one or more Cloudinary variables are missing. HTTP 502 normally means Cloudinary rejected or could not complete the upload. Check the cloud name, API key, API secret, account status, and server output, then restart the server.

### HTTP 401 after previously being signed in

Sessions expire after seven days and are invalidated by password changes, account soft deletion, email/role changes, or session-version changes. `JWT_SECRET` must remain unchanged between deployments or every existing session becomes invalid. `OTP_HASH_SECRET` protects OTP codes and does not control the login lifetime.

The Render frontend and API use different origins, so production cookies are `Secure`, `SameSite=None`, and partitioned for browsers that block ordinary third-party cookies. After deploying a cookie change, sign out and sign in once to replace the old cookie. Deleted or unverified users cannot establish a valid session.

### `npm ci` reports an unsupported Node version

Upgrade to Node 22.12.0 or newer; Node 24 is the tested version. Delete no lockfile to bypass an engine error.

### `npm test` fails immediately in `server`

This is expected until a server test suite is added. The current script is the package-initializer placeholder and intentionally exits with failure.

## Known missing or unclear project artifacts

- `database/schema.sql`
- SQL definitions/migration for claim review and completed handovers, unless they belong to the missing base schema
- Database test scripts referenced by the setup request
- Automated server/API tests
- A production deployment configuration and configurable server port (port 5000 is hardcoded)
- A documented production reverse proxy or cross-origin policy; the current development setup relies on Vite's same-origin `/api` proxy

These items are listed rather than guessed so that the repository documentation remains reproducible and honest.
