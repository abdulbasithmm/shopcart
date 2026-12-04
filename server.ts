import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildJsonErrorPayload, getApiApp, safeJsonStringify } from './server/createApiApp.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';

function resolveServerPort(): number {
  const portFlagIndex = process.argv.findIndex((arg) => arg === '--port' || arg.startsWith('--port='));
  if (portFlagIndex !== -1) {
    const raw = process.argv[portFlagIndex].includes('=')
      ? process.argv[portFlagIndex].split('=')[1]
      : process.argv[portFlagIndex + 1];
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }

  const envPort = Number(process.env.PORT);
  // In Cloud Run / AI Studio dev containers, nginx listens on 8080 and proxies to dev server on 3000.
  if (!isProduction && envPort === 8080) {
    return 3000;
  }

  return Number.isInteger(envPort) && envPort > 0 ? envPort : 3000;
}

const PORT = resolveServerPort();
const app = getApiApp();

function isApiRequest(req: Request): boolean {
  const rawPath = String(req.originalUrl || req.path || req.url || '').split('?')[0];
  return rawPath === '/api' || rawPath.startsWith('/api/');
}

// -----------------------------------------------------------------------------
// VITE DEV SERVER / PRODUCTION STATIC SERVING
// -----------------------------------------------------------------------------
async function startServer() {
  // Defense-in-depth: never allow any /api/* request to fall through into static, Vite, or SPA index.html
  app.use('/api', (req: Request, res: Response) => {
    if (res.headersSent || res.writableEnded) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).send(
      safeJsonStringify({
        success: false,
        code: 'API_NOT_FOUND',
        error: 'API endpoint not found.',
        method: req.method,
        path: req.originalUrl || req.url,
      })
    );
  });

  const publicPath = path.resolve(__dirname, 'public');
  app.use(express.static(publicPath, { dotfiles: 'allow' }));

  let viteServer: any = null;
  if (!isProduction) {
    process.env.DISABLE_HMR = 'true';
    const viteReadyPromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
        },
        appType: 'spa',
      }).then((server) => {
        viteServer = server;
        return server;
      })
    );

    app.use(async (req: Request, res: Response, next: express.NextFunction) => {
      if (isApiRequest(req)) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).send(
          safeJsonStringify({
            success: false,
            code: 'API_NOT_FOUND',
            error: 'API endpoint not found.',
            method: req.method,
            path: req.originalUrl || req.url,
          })
        );
      }
      try {
        const server = await viteReadyPromise;
        return server.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (isApiRequest(req)) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).send(
          safeJsonStringify({
            success: false,
            code: 'API_NOT_FOUND',
            error: 'API endpoint not found.',
            method: req.method,
            path: req.originalUrl || req.url,
          })
        );
      }
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  // Final Express error middleware after static/Vite handlers so errors on API or JSON requests never fall back to HTML finalhandler
  app.use((err: any, req: Request, res: Response, next: express.NextFunction) => {
    console.error('[SERVER_FINAL_ERROR_HANDLER]', err);
    if (res.headersSent || res.writableEnded) {
      return next(err);
    }
    if (isApiRequest(req) || String(req.headers.accept || '').includes('application/json')) {
      const { status, payload } = buildJsonErrorPayload(err, 'INTERNAL_SERVER_ERROR');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(status).send(safeJsonStringify(payload));
    }
    return next(err);
  });

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shopcart Full-Stack Server running on port ${PORT}`);
  });

  const shutdown = async () => {
    try {
      if (viteServer) {
        await viteServer.close();
      }
    } catch {
      // ignore close errors during shutdown
    }
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
