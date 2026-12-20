'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dest = path.join(root, 'api', '_runtime');

if (!fs.existsSync(path.join(root, 'dist', 'web', 'app.js'))) {
  throw new Error('dist/web/app.js missing — run npm run build first');
}

/** Vercel treats catalog.js and catalog.json as the same path. */
function uniquifyJsonBesideJs(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) uniquifyJsonBesideJs(path.join(dir, ent.name));
  }
  const files = new Set(fs.readdirSync(dir));
  for (const file of files) {
    if (!file.endsWith('.js')) continue;
    const base = file.slice(0, -3);
    const json = `${base}.json`;
    if (!files.has(json)) continue;
    const renamed = `${base}.data.json`;
    fs.renameSync(path.join(dir, json), path.join(dir, renamed));
    const jsPath = path.join(dir, file);
    const src = fs.readFileSync(jsPath, 'utf8').replaceAll(`require("./${json}")`, `require("./${renamed}")`);
    fs.writeFileSync(jsPath, src);
  }
}

fs.rmSync(path.join(root, 'api', 'runtime'), { recursive: true, force: true });
fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });
fs.cpSync(path.join(root, 'dist'), path.join(dest, 'dist'), { recursive: true });
fs.cpSync(path.join(root, 'src', 'web', 'public'), path.join(dest, 'public'), { recursive: true });
uniquifyJsonBesideJs(path.join(dest, 'dist'));
