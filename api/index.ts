import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let listenerPromise: Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>> | null = null;

function handlerDir(): string {
  if (typeof __dirname === 'string') return __dirname;
  return path.dirname(fileURLToPath(import.meta.url));
}

function createLocalRequire(): NodeRequire {
  if (typeof __filename === 'string') return createRequire(__filename);
  return createRequire(fileURLToPath(import.meta.url));
}

function requireApp(): { app: { fetch: (request: Request, env?: unknown) => Response | Promise<Response> } } {
  return createLocalRequire()('./runtime/dist/web/app.js') as {
    app: { fetch: (request: Request, env?: unknown) => Response | Promise<Response> };
  };
}

function basicAuthConfigError(): string | null {
  const raw = process.env.WEB_BASIC_AUTH?.trim();
  if (!raw) return null;
  const colon = raw.indexOf(':');
  if (colon <= 0 || colon === raw.length - 1) {
    return 'WEB_BASIC_AUTH must be user:password (one colon, non-empty on both sides). Fix it in Vercel → Settings → Environment Variables and redeploy.';
  }
  return null;
}

async function getListener(): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>> {
  if (!listenerPromise) {
    process.env.NODE_ENV = 'production';
    if (process.env.VERCEL && !process.env.WEB_ALLOWED_HOSTS) {
      process.env.WEB_ALLOWED_HOSTS = '.vercel.app';
    }
    const { getRequestListener } = await import('@hono/node-server');
    const { app } = requireApp();
    listenerPromise = Promise.resolve(getRequestListener(app.fetch, { overrideGlobalObjects: false }));
  }
  return listenerPromise;
}

function sendText(res: ServerResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end(body);
}

function requestPath(req: IncomingMessage): string {
  const url = req.url ?? '/';
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (requestPath(req) === '/favicon.ico') {
      res.statusCode = 204;
      res.end();
      return;
    }

    process.env.DATABASE_URL ||= process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL;
    if (!process.env.DATABASE_URL) {
      sendText(
        res,
        503,
        'ApplyPack requires DATABASE_URL (Postgres 16). Set DATABASE_URL in Vercel → Settings → Environment Variables and redeploy.',
      );
      return;
    }

    const authErr = basicAuthConfigError();
    if (authErr) {
      sendText(res, 503, authErr);
      return;
    }

    const listener = await getListener();
    await listener(req, res);
  } catch (err) {
    listenerPromise = null;
    console.error('vercel handler error:', err);
    if (!res.headersSent) {
      const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      sendText(res, 500, `Startup error: ${msg}`);
    }
  }
}