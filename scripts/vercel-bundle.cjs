'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dest = path.join(root, 'api', '_runtime');

if (!fs.existsSync(path.join(root, 'dist', 'web', 'app.js'))) {
  throw new Error('dist/web/app.js missing — run npm run build first');
}

fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });
fs.cpSync(path.join(root, 'dist'), path.join(dest, 'dist'), { recursive: true });
fs.cpSync(path.join(root, 'src', 'web', 'public'), path.join(dest, 'public'), { recursive: true });
