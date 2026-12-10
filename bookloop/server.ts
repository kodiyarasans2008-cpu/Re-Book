import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createDatabase, seedDemoMarketplaceData } from './server/db.ts';
import { attachAuth } from './server/middleware.ts';
import { createAdminRouter } from './server/routes/admin.ts';
import { createAuthRouter } from './server/routes/auth.ts';
import { createDeliveryRouter } from './server/routes/delivery.ts';
import { createMarketplaceRouter } from './server/routes/marketplace.ts';
import { createSellerRouter } from './server/routes/seller.ts';
import { ensureUploadsDir, UPLOADS_BOOKS_DIR } from './server/security.ts';

export function createApp(options?: { dbPath?: string; seedDemo?: boolean }) {
  const app = express();
  app.set('trust proxy', 1);

  const db = createDatabase(options?.dbPath);
  if (options?.seedDemo !== false) {
    seedDemoMarketplaceData(db);
  }
  ensureUploadsDir();

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use(express.json({ limit: '25mb' }));
  app.use(
    '/uploads/books',
    express.static(UPLOADS_BOOKS_DIR, {
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  app.use(attachAuth(db));

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createMarketplaceRouter(db));
  app.use('/api/seller', createSellerRouter(db));
  app.use('/api/delivery', createDeliveryRouter(db));
  app.use('/api/admin', createAdminRouter(db));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('[BookLoop Server Error]', err);
      res.status(500).json({ error: 'An unexpected server error occurred.' });
    }
  );

  return { app, db };
}

async function startServer() {
  const { app } = createApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BookLoop running at http://0.0.0.0:${PORT}`);
  });
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('server.ts');

if (isDirectRun) {
  startServer();
}
