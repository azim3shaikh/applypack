/**
 * Local smoke for the Vercel entrypoint (api/index.ts).
 * Run after: npm run build && npm run vercel:bundle
 *
 * Usage:
 *   DATABASE_URL=postgresql://... npx tsx scripts/verify-vercel-handler.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const appJs = path.join('api', '_runtime', 'dist', 'web', 'app.js');
if (!fs.existsSync(appJs)) {
  console.error('Missing', appJs, '— run: npm run build && npm run vercel:bundle');
  process.exit(1);
}

const { createRequire } = await import('node:module');
const handler = createRequire(import.meta.url)('../api/index.js');

function request(port, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: urlPath, method: 'GET', headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function withServer(run) {
  const srv = http.createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    await run(port);
  } finally {
    srv.close();
  }
}

async function main() {
  process.env.VERCEL = '1';
  process.env.WEB_ALLOWED_HOSTS = '.vercel.app';
  process.env.NODE_ENV = 'production';
  delete process.env.WEB_BASIC_AUTH;

  if (!process.env.DATABASE_URL?.trim()) {
    console.error('Set DATABASE_URL (e.g. docker Postgres on 5435) for full verification.');
    process.exit(1);
  }

  await withServer(async (port) => {
    const host = 'applypack-chi.vercel.app';
    const favicon = await request(port, '/favicon.ico', {});
    const home = await request(port, '/', { host });
    const css = await request(port, '/static/tailwind.css', { host });
    const health = await request(port, '/health', { host });

    console.log('favicon.ico     ', favicon.status, favicon.status === 204 ? 'OK' : 'FAIL');
    console.log('GET /           ', home.status, home.body.slice(0, 80).replace(/\s+/g, ' '));
    console.log(
      'GET /static/...  ',
      css.status,
      css.status === 200 ? `OK (${css.body.length} bytes)` : css.body.slice(0, 60),
    );
    console.log('GET /health     ', health.status, health.body.slice(0, 80));

    const homeOk = home.status === 200 ? home.body.includes('<!') : home.status === 303 || home.status === 302 || home.status === 307;
    const ok = favicon.status === 204 && homeOk && css.status === 200 && health.status === 200;

    if (!ok) {
      console.error('\nVerification failed — see statuses above.');
      process.exit(1);
    }
    console.log('\nVercel handler verification passed (bundle path + dashboard respond).');
  });
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});