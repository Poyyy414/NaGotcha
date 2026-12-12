import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDirectory = dirname(fileURLToPath(import.meta.url));

dotenv.config({
  path: resolve(serverDirectory, '.env'),
  override: true,
  quiet: true,
});

const [
  { default: express },
  { default: cookieParser },
  { default: cors },
  { default: authRouter },
  { default: itemsRouter },
  { default: adminItemsRouter },
  { default: claimsRouter },
  { default: adminClaimsRouter },
  { default: adminUsersRouter },
  { default: profileRouter },
] =
  await Promise.all([
    import('express'),
    import('cookie-parser'),
    import('cors'),
    import('./auth.js'),
    import('./items.js'),
    import('./adminItems.js'),
    import('./claims.js'),
    import('./adminClaims.js'),
    import('./adminUsers.js'),
    import('./profile.js'),
  ]);

const app = express();
app.use(express.json());
app.use(cookieParser());
const allowedOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(cors({
  origin: allowedOrigins.length ? allowedOrigins : false,
  credentials: true,
}));
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/items', itemsRouter);
app.use('/api/claims', claimsRouter);
app.use('/api/profile', profileRouter);
app.use('/api/admin/items', adminItemsRouter);
app.use('/api/admin/users', adminUsersRouter);
app.use('/api/admin', adminClaimsRouter);

// Keep unknown API requests as JSON errors instead of returning the React app.
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'API route not found.' });
});

// When the client has been built, serve it from Express and send index.html for
// extensionless browser routes so React Router can handle refreshes/deep links.
// Separate static-site deployments still need their host's SPA rewrite rule.
const clientDistDirectory = resolve(serverDirectory, '..', 'client', 'dist');
const clientIndexFile = resolve(clientDistDirectory, 'index.html');
if (existsSync(clientIndexFile)) {
  app.use(express.static(clientDistDirectory));
  app.use((req, res, next) => {
    const acceptsHtml = req.accepts('html');
    if (req.method !== 'GET' || !acceptsHtml || extname(req.path)) return next();
    return res.sendFile(clientIndexFile);
  });
}

const port = process.env.PORT || 5000;
app.listen(port, '0.0.0.0');
