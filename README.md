# NaGotcha!
Project Demo Link: https://nagotcha-1.onrender.com/

NaGotcha! is a responsive campus lost-and-found web application. Campus users can create and verify an account, report lost or found items, browse approved reports, submit ownership claims, and track their activity. Administrators review reports and claims, record physical handovers, view dashboard counts, and manage user accounts with soft deletion.

## Reproducible project artifacts

The repository includes the clean Supabase base schema, ordered migrations, rollback-safe database tests, read-only API smoke tests, fake demo seed, Render deployment blueprint, environment examples, and documented production CORS policy. Use only the checked-in PostgreSQL files; an older downloaded `schema.sql` containing Baker LMS/MySQL tables is unrelated to NaGotcha.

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
|-- render.yaml                    # Render API and static-site blueprint
|-- database/
|   |-- schema.sql                 # Clean Supabase base schema
|   `-- tests/                     # Transactional SQL workflow/security tests
|-- docs/
|   `-- production-deployment.md  # Production topology and CORS policy
|-- client/
|   |-- public/                 # Favicon and public icons
|   |-- src/                    # React pages, layouts, API clients, and styles
|   |-- .env.example            # Public API-origin build setting
|   |-- package.json
|   `-- vite.config.js          # Proxies /api to localhost:5000 in development
|-- server/
|   |-- migrations/
|   |   |-- 20261208_email_otp.sql
|   |   |-- 20261209_item_approval.sql
|   |   `-- 20261210_claim_review_handover.sql
|   |-- tests/
|   |   `-- api-smoke.test.mjs  # Read-only health/access/data-leak checks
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

Leave `VITE_API_URL` empty locally so Vite sends relative `/api` requests to `http://localhost:5000`. Set it to the public Express origin only for a split production deployment.

### 4. Prepare Supabase

Create or select a Supabase project, then open its SQL Editor. Apply `database/schema.sql` first, then every file in `server/migrations/` in filename order. Finally, run the files in `database/tests/` in filename order against development or staging.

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

| Order | File | Safe to rerun? | Notes |
| ---: | --- | :---: | --- |
| 1 | `database/schema.sql` | Clean projects only | Creates `users`, `items`, and `claims`, constraints, indexes, RLS, and service-role grants. It inserts no accounts or reports. |
| 2 | `server/migrations/20261208_email_otp.sql` | Yes, on the expected schema | Adds verification/session fields, OTP storage, rate-limit functions, RLS, and grants. |
| 3 | `server/migrations/20261209_item_approval.sql` | Yes | Adds report-review fields, constraints, indexes, review function, and approved-report claim guard. Existing reports are auto-approved only when the review column is first installed. |
| 4 | `server/migrations/20261210_claim_review_handover.sql` | Yes | Adds/repairs handover metadata, claim indexes and trigger, claim review, competing-claim rejection, and return recording. |
| 5 | `database/tests/001_workflows.sql` | Yes | Inserts fake transactional data and rolls it all back. |
| 6 | `database/tests/002_auth_otp.sql` | Yes | Tests invalid, valid, and reused OTP hashes inside a rolled-back transaction. |
| 7 | `database/tests/003_security_contract.sql` | Yes | Read-only RLS, privilege, function, and index checks. |

Run each SQL file as a complete script in the Supabase SQL Editor. Do not use older downloaded migration copies when the guarded repository versions are available.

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

Server syntax checks:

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

With the server running in another terminal, run the read-only API suite:

```powershell
cd server
npm test
```

To test a deployed API instead:

```powershell
$env:TEST_API_URL='https://nagotcha.onrender.com'
npm test
```

Database test instructions are in `database/tests/README.md`. They require the full schema and migrations and should be run in development or staging before production.

## Environment variables

The complete server list, placeholders, and one-line descriptions are in `server/.env.example`. `client/.env.example` documents the public `VITE_API_URL` build setting. Variables found in local files but not referenced by source code are intentionally excluded.

## Git and secret-handling audit

The root `.gitignore` now excludes:

- every `.env` variant except `.env.example`
- `node_modules`
- `dist`, `dist-ssr`, `build`, and `coverage`
- runtime/package-manager logs
- common local-only files

Audit results for the current repository:

- The available Git history was scanned during the documentation audit.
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

Check the server terminal for the safe database error code. Confirm the correct Supabase project is configured and that `database/schema.sql` plus every ordered migration were installed successfully.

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

### `npm test` cannot reach the API

Start the server in another terminal with `npm run dev`, or set `TEST_API_URL` to a deployed API origin. The suite is intentionally read-only and does not create users, reports, or claims.

## Project artifact status

The previously missing schema, claim/handover migration, database tests, API smoke tests, deployment configuration, configurable port, and production cross-origin documentation are now checked in. Environment-specific secrets and live service settings remain outside Git by design.
