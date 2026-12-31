#!/usr/bin/env node
// `yarn test:security`: Postgres e Redis descartáveis em 127.0.0.1, migrations, build e o spec de segurança.
// Só remove os containers que ele mesmo criou. Exige Docker e Node 24.
const { execFileSync, execSync } = require('child_process');
const { randomBytes } = require('crypto');
const { join } = require('path');

const backend = join(__dirname, '..', 'packages', 'backend');
const password = randomBytes(16).toString('hex');
const pg = { name: 'sil-sectest-pg', port: 55439 };
const redis = { name: 'sil-sectest-redis', port: 56389 };
const env = {
  ...process.env,
  DATABASE_URL: `postgresql://sectest:${password}@127.0.0.1:${pg.port}/sectest`,
  SECURITY_E2E_DATABASE_URL: `postgresql://sectest:${password}@127.0.0.1:${pg.port}/sectest`,
  SECURITY_E2E_REDIS_URL: `redis://127.0.0.1:${redis.port}`,
};

const docker = (...args) => execFileSync('docker', args, { stdio: ['ignore', 'pipe', 'inherit'] });
const run = (command) => execSync(command, { cwd: backend, env, stdio: 'inherit' });
const created = [];

function start(container, internalPort, image, ...options) {
  docker(
    'run',
    '-d',
    '--name',
    container.name,
    '-p',
    `127.0.0.1:${container.port}:${internalPort}`,
    ...options,
    image
  );
  created.push(container.name);
}

function waitFor(...command) {
  for (let i = 0; i < 60; i++) {
    try {
      docker('exec', ...command);
      return;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    }
  }
  throw new Error(`container não ficou pronto: ${command[0]}`);
}

try {
  start(
    pg,
    5432,
    'postgres:16-alpine',
    '-e',
    'POSTGRES_USER=sectest',
    '-e',
    `POSTGRES_PASSWORD=${password}`,
    '-e',
    'POSTGRES_DB=sectest'
  );
  start(redis, 6379, 'redis:7-alpine');
  // -h força TCP: durante o initdb o servidor temporário só escuta no socket.
  waitFor(pg.name, 'pg_isready', '-h', '127.0.0.1', '-U', 'sectest');
  waitFor(redis.name, 'redis-cli', 'ping');
  run('yarn prisma generate');
  run('yarn prisma migrate deploy');
  run('yarn build');
  run('yarn jest --config ./test/jest-e2e.json --testPathPatterns=security --forceExit');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (created.length) docker('rm', '-f', '-v', ...created);
}
