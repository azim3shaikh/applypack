'use strict';

const { execSync } = require('node:child_process');

function run(cmd) {
  execSync(cmd, { stdio: 'inherit', env: process.env });
}

run('npm run build');
run('npm run vercel:bundle');

process.env.DATABASE_URL ||= process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL;
const dbUrl = process.env.DATABASE_URL ?? '';
if (dbUrl.startsWith('postgresql://') || dbUrl.startsWith('postgres://')) {
  run('npm run prisma:migrate:deploy');
} else {
  console.warn('vercel-build: no postgres DATABASE_URL at build time — skip prisma migrate deploy');
}
