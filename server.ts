import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

// Single source of truth: mount the exact same Vercel Serverless Functions in local Express dev/prod
import smmBalanceHandler from './api/smm/balance.js';
import smmOrderHandler from './api/smm/order.js';
import smmStatusHandler from './api/smm/status.js';
import checkoutCreateHandler from './api/checkout/create.js';
import ordersIndexHandler from './api/orders/index.js';
import orderByIdHandler from './api/orders/[id].js';
import orderApproveHandler from './api/orders/approve.js';
import orderStatusHandler from './api/orders/status.js';
import infinitePayWebhookHandler from './api/webhook/infinitepay.js';
import settingsHandler from './api/settings.js';
import adminLoginHandler from './api/admin/login.js';
import adminCredentialsHandler from './api/admin/credentials.js';
import { formatServerError, ServerlessReq, ServerlessRes } from './server-lib/http.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Convert malformed JSON bodies into clean JSON 400 responses (never HTML)
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (err && req.path.startsWith('/api/')) {
    return res
      .status(400)
      .setHeader('Content-Type', 'application/json; charset=utf-8')
      .json({
        success: false,
        error: 'Corpo JSON inválido na requisição.',
      });
  }
  return next(err);
});

type ServerlessFn = (req: ServerlessReq, res: ServerlessRes) => Promise<any> | any;

function adapt(fn: ServerlessFn, extraQuery?: Record<string, string>) {
  return async (req: Request, res: Response) => {
    try {
      const adaptedReq: ServerlessReq = {
        method: req.method,
        url: req.originalUrl || req.url,
        headers: req.headers as Record<string, string | string[] | undefined>,
        query: {
          ...(req.query as Record<string, string | string[] | undefined>),
          ...(extraQuery || {}),
        },
        params: req.params as Record<string, string | undefined>,
        body: req.body,
        ip: req.ip,
        socket: req.socket,
      };
      await fn(adaptedReq, res as unknown as ServerlessRes);
    } catch (err: unknown) {
      if (!res.headersSent) {
        res
          .status(500)
          .setHeader('Content-Type', 'application/json; charset=utf-8')
          .json({
            success: false,
            error: `Erro interno do servidor: ${formatServerError(err, 'falha inesperada')}`,
          });
      }
    }
  };
}

// ==========================================
// 1. CANONICAL VERCEL SERVERLESS API ROUTES
// ==========================================

// Up Mídias (SMM v2)
app.all('/api/smm/balance', adapt(smmBalanceHandler));
app.all('/api/smm/order', adapt(smmOrderHandler));
app.all('/api/smm/status', adapt(smmStatusHandler));
app.all('/api/smm/sync-all', adapt(smmStatusHandler, { mode: 'sync-all' }));

// Checkout & InfinitePay
app.all('/api/checkout/create', adapt(checkoutCreateHandler));
app.all('/api/infinitepay/create-charge', adapt(checkoutCreateHandler));

// Webhook InfinitePay (+ legacy aliases)
app.all(
  ['/api/webhook/infinitepay', '/api/webhook/infinitepay/callback', '/api/infinitepay/webhook'],
  adapt(infinitePayWebhookHandler)
);

// Orders CRUD, approval & real-time status (+ legacy aliases)
app.all('/api/orders/approve', adapt(orderApproveHandler));
app.all('/api/infinitepay/verify-pix', adapt(orderApproveHandler));
app.all(
  ['/api/orders/status', '/api/infinitepay/check-status'],
  adapt(orderStatusHandler)
);
app.all('/api/infinitepay/status/:id', (req, res, next) => {
  req.query.order_id = req.params.id;
  return adapt(orderStatusHandler)(req, res).catch(next);
});
app.all(['/api/orders', '/api/pedidos'], adapt(ordersIndexHandler));
app.all('/api/pedidos/:id/aprovar', (req, res, next) => {
  req.body = { ...(req.body || {}), orderId: req.params.id };
  return adapt(orderApproveHandler)(req, res).catch(next);
});
app.all(['/api/orders/:id', '/api/pedidos/:id'], adapt(orderByIdHandler));

// Social ADM Settings (Up Mídias, InfinitePay, WhatsApp)
app.all('/api/settings', adapt(settingsHandler));

// Admin Authentication & Credentials
app.all('/api/admin/login', adapt(adminLoginHandler));
app.all('/api/admin/logout', adapt(adminLoginHandler, { action: 'logout' }));
app.all('/api/admin/credentials', adapt(adminCredentialsHandler));

// Instagram Profile & Posts Verification (routed via /api/settings?action=instagram-check)
app.all(
  ['/api/instagram-check', '/api/instagram-check.js'],
  adapt(settingsHandler, { action: 'instagram-check' })
);

// Strict JSON 404 fallback for any unknown /api/* route (never return HTML)
app.all('/api/*', (req: Request, res: Response) => {
  res
    .status(404)
    .setHeader('Content-Type', 'application/json; charset=utf-8')
    .json({
      success: false,
      error: `Rota de API não encontrada: ${req.method} ${req.path}`,
    });
});

// ==========================================
// 2. VITE DEV MIDDLEWARE / STATIC SPA BUILD
// ==========================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Social Networks server running on port ${PORT}`);
  });
}

startServer();
