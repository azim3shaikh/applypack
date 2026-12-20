'use strict';

const { execSync } = require('node:child_process');

function run(cmd) {
  execSync(cmd, { stdio: 'inherit', env: process.env });
}

run('npm run build');
run('npm run vercel:bundle');

process.env.DATABASE_URL ||= process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL;
if (process.env.DATABASE_URL) {
  run('npm run prisma:migrate:deploy');
} else {
  console.warn('vercel-build: DATABASE_URL unset at build time — skip prisma migrate deploy');
}
