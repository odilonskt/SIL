import test from 'node:test';
import assert from 'node:assert/strict';
import { pathAllowed, applyEdit } from './gemini-gate.mjs';

test('pathAllowed aceita código do produto e recusa o resto', () => {
  assert.equal(pathAllowed('packages/backend/src/app.ts'), true);
  assert.equal(pathAllowed('docs/WORKFLOW.md'), true);
  for (const bad of [
    '.github/workflows/deploy.yml',
    'packages/backend/.env',
    'packages/backend/.env.example',
    'yarn.lock',
    'packages/backend/package.json',
    'packages/backend/prisma/migrations/2026_x/migration.sql',
    '../etc/passwd',
    'packages/../.github/x.yml',
    '/etc/passwd',
    'README.md',
  ]) {
    assert.equal(pathAllowed(bad), false, bad);
  }
});

test('applyEdit troca um trecho único e recusa ausente ou ambíguo', () => {
  assert.equal(applyEdit('a b c', 'b', 'X'), 'a X c');
  assert.throws(() => applyEdit('a b c', 'z', 'X'), /não encontrado/);
  assert.throws(() => applyEdit('b b', 'b', 'X'), /ambíguo/);
  assert.throws(() => applyEdit('abc', '', 'X'), /não encontrado/);
});
