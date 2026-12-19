import type { IncomingMessage, ServerResponse } from 'node:http';
import { getRequestListener } from '@hono/node-server';
import type { Hono } from 'hono';

let listenerPromise: Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>> | null = null;

async function getListener(): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>> {
  if (!listenerPromise) {
    process.env.NODE_ENV = 'production';
    if (process.env.VERCEL && !process.env.WEB_ALLOWED_HOSTS) {
      process.env.WEB_ALLOWED_HOSTS = '.vercel.app';
    }
    listenerPromise = import('../dist/web/app.js').then((m: { app: Hono }) =>
      getRequestListener(m.app.fetch, { overrideGlobalObjects: false }),
    );
  }
  return listenerPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.url === '/favicon.ico') {
    res.statusCode = 204;
    res.end();
    return;
  }
  process.env.DATABASE_URL ||= process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL;
  if (!process.env.DATABASE_URL) {
    res.statusCode = 503;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end(
      'ApplyPack requires DATABASE_URL (Postgres 16). Set DATABASE_URL in Vercel → Settings → Environment Variables and redeploy.',
    );
    return;
  }
  try {
    const listener = await getListener();
    await listener(req, res);
  } catch (err) {
    listenerPromise = null;
    console.error('vercel handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      res.end(`Startup error: ${msg}`);
    }
  }
}
