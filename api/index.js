'use strict';

const { createRequire } = require('node:module');
const { getRequestListener } = require('@hono/node-server');

const requireLocal = createRequire(__filename);

let listenerPromise = null;

function requireApp() {
  return requireLocal('./runtime/dist/web/app.js');
}

function basicAuthConfigError() {
  const raw = process.env.WEB_BASIC_AUTH?.trim();
  if (!raw) return null;
  const colon = raw.indexOf(':');
  if (colon <= 0 || colon === raw.length - 1) {
    return 'WEB_BASIC_AUTH must be user:password (one colon, non-empty on both sides). Fix it in Vercel → Settings → Environment Variables and redeploy.';
  }
  return null;
}

async function getListener() {
  if (!listenerPromise) {
    process.env.NODE_ENV = 'production';
    if (process.env.VERCEL && !process.env.WEB_ALLOWED_HOSTS) {
      process.env.WEB_ALLOWED_HOSTS = '.vercel.app';
    }
    const { app } = requireApp();
    listenerPromise = Promise.resolve(getRequestListener(app.fetch, { overrideGlobalObjects: false }));
  }
  return listenerPromise;
}

function sendText(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end(body);
}

function requestPath(req) {
  const url = req.url ?? '/';
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

async function handler(req, res) {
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

module.exports = handler;