'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getRequestListener } = require('@hono/node-server');

// Literal path so Vercel's file tracer can follow the dashboard into the bundle.
if (false) require('../vercel-bundle/dist/web/app.js');

let listenerPromise = null;

function appModulePath() {
  const candidates = [
    path.join(__dirname, '..', 'vercel-bundle', 'dist', 'web', 'app.js'),
    path.join(process.cwd(), 'vercel-bundle', 'dist', 'web', 'app.js'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return file;
  }
  const listed = [];
  for (const dir of [path.join(__dirname, '..'), path.join(process.cwd(), 'vercel-bundle'), process.cwd()]) {
    try {
      listed.push(`${dir}: ${fs.readdirSync(dir).join(', ')}`);
    } catch {
      listed.push(`${dir}: (missing)`);
    }
  }
  throw new Error(`Cannot find vercel-bundle/dist/web/app.js. Looked in:\n${listed.join('\n')}`);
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
    const { app } = require(appModulePath());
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