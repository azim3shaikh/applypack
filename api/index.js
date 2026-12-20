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

function cleanEnv(value) {
  return String(value ?? '')
    .trim()
    .replace(/^['"]|['"]$/g, '');
}

function postgresUrlFromEnv() {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.DATABASE_URL_UNPOOLED,
  ];
  for (const raw of candidates) {
    const value = cleanEnv(raw);
    if (value.startsWith('postgresql://') || value.startsWith('postgres://')) return value;
  }
  return '';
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

    const dbUrl = postgresUrlFromEnv();
    if (!dbUrl) {
      sendText(
        res,
        503,
        'ApplyPack requires DATABASE_URL as a postgres:// or postgresql:// connection string. Set it in Vercel → Settings → Environment Variables (Production) and redeploy.',
      );
      return;
    }
    process.env.DATABASE_URL = dbUrl;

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