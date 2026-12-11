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
  { default: authRouter },
  { default: itemsRouter },
  { default: adminItemsRouter },
] =
  await Promise.all([
    import('express'),
    import('cookie-parser'),
    import('./auth.js'),
    import('./items.js'),
    import('./adminItems.js'),
  ]);

const app = express();
app.use(express.json());
app.use(cookieParser());
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/items', itemsRouter);
app.use('/api/admin/items', adminItemsRouter);
app.listen(5000, () => console.log('API on http://localhost:5000'));
