import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '.env'),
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
const port = process.env.PORT || 5000;
app.listen(port, '0.0.0.0');
