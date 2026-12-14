# Production deployment and cross-origin policy

NaGotcha currently uses two Render origins:

- Frontend static site: `https://nagotcha-1.onrender.com`
- Express API: `https://nagotcha.onrender.com`

`render.yaml` records this topology for a new Blueprint deployment. Existing
manually-created Render services are not automatically adopted by a Blueprint;
compare their dashboard settings with the file instead of creating duplicates.

## Required frontend settings

- Root directory: `client`
- Build command: `npm ci && npm run build`
- Publish directory: `dist`
- `VITE_API_URL=https://nagotcha.onrender.com`
- Rewrite `/*` to `/index.html` so React Router deep links work

`VITE_API_URL` is public build configuration, not a secret.

## Required API settings

- Root directory: `server`
- Build command: `npm ci`
- Start command: `npm start`
- Health check: `/api/health`
- `FRONTEND_URL=https://nagotcha-1.onrender.com`
- Keep Supabase, JWT, OTP, Brevo, and Cloudinary secrets server-only

The server binds to `process.env.PORT` and falls back to port 5000 locally.
Render supplies its own `PORT`, so do not hardcode a production port.

## Cross-origin authentication policy

The API allows credentialed CORS only for the exact comma-separated origins in
`FRONTEND_URL`. Never use `*` together with credentialed requests. The client
uses `credentials: 'include'`; production session cookies are HTTP-only,
Secure, SameSite=None, and partitioned for browser compatibility across the two
Render origins. JWTs and session cookies must never be exposed to JavaScript.

Keep `JWT_SECRET` stable across deployments. Replacing it intentionally signs
out every user. `OTP_HASH_SECRET` is separate and protects OTP and IP hashes.

## Same-origin alternative

For a future custom-domain deployment, routing the browser and API through one
origin removes cross-origin cookie complexity. Keep `/api/*` routed to Express
and all other extensionless paths routed to the React `index.html`. Do not make
this change without also updating `VITE_API_URL`, `FRONTEND_URL`, cookie tests,
and the deployment smoke test.

## Deployment verification

After deployment:

1. Open `/signup` directly and refresh it; it must not return a host-level 404.
2. Sign in, refresh a protected page, and submit a report.
3. Confirm `/api/health` returns `{ "ok": true }`.
4. In PowerShell, set `$env:TEST_API_URL='https://nagotcha.onrender.com'`
   and run `npm test` from `server`.
5. Confirm the browser never receives password hashes, OTP rows, claim proof,
   service-role keys, or administrator-only account details from public routes.
