import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { checkDbHealth } from './config/db.js';
import { initializeDatabase } from './config/initDb.js';
import { attachUser, requireCsrf } from './middleware/authMiddleware.js';
import { attachAdmin } from './middleware/adminMiddleware.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import accountRoutes from './routes/accountRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

export async function createApp({ skipDbInit = false, pool = null } = {}) {
  if (!skipDbInit) {
    await initializeDatabase(pool);
  }

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: env.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com'],
              imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
              scriptSrc: ["'self'"],
              connectSrc: ["'self'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: true,
    })
  );

  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());
  app.use('/api', apiRateLimiter);
  app.use('/api', attachUser);
  app.use('/api', attachAdmin);
  app.use('/api', requireCsrf);

  app.get('/api/health', async (req, res) => {
    try {
      const ok = await checkDbHealth(pool);
      return res.json({ status: ok ? 'ok' : 'degraded', brand: 'Elaré', database: 'postgresql' });
    } catch {
      return res.status(503).json({ status: 'degraded', brand: 'Elaré', database: 'unavailable' });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', productRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/admin', adminRoutes);

  // Serve built frontend in production
  const distDir = path.join(env.rootDir, 'dist');
  if (env.isProduction && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    if (
      err &&
      Number.isInteger(err.statusCode) &&
      ((err.statusCode >= 400 && err.statusCode < 500) || err.expose === true)
    ) {
      return res.status(err.statusCode).json({
        error: err.message,
        ...(err.code ? { code: err.code } : {}),
      });
    }
    console.error('[Elaré Server Error]', err);
    return res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
