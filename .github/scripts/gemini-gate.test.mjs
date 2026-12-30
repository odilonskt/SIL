import test from 'node:test';
import assert from 'node:assert/strict';
import { pathAllowed, applyEdit, withRetry, regrasRelevantes, fence } from './gemini-gate.mjs';

test('fence usa cerca maior que as crases do trecho', () => {
  assert.equal(fence('a'), '```\na\n```');
  assert.equal(fence('x ```` y'), '`````\nx ```` y\n`````');
});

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

test('withRetry repete só erro temporário e desiste no limite', async () => {
  const flaky = (failures) => {
    let n = 0;
    return async () => {
      n++;
      if (n <= failures) throw Object.assign(new Error('503'), { retryable: true });
      return n;
    };
  };
  assert.equal(await withRetry(flaky(2), { tries: 3, delayMs: 1 }), 3);
  await assert.rejects(withRetry(flaky(3), { tries: 3, delayMs: 1 }), /503/);
  let calls = 0;
  await assert.rejects(
    withRetry(
      async () => {
        calls++;
        throw new Error('400');
      },
      { tries: 3, delayMs: 1 }
    ),
    /400/
  );
  assert.equal(calls, 1);
});

test('regrasRelevantes escolhe o domínio pelo caminho e ignora teste, doc e CI', () => {
  assert.deepEqual(
    regrasRelevantes([
      'packages/backend/src/modules/payments/stripe.service.ts',
      'packages/backend/src/modules/payments/stripe.service.spec.ts',
      'packages/backend/src/modules/coupons/coupons.service.ts',
    ]).sort(),
    ['COUPONS', 'SUBSCRIPTIONS_AND_PAYMENTS']
  );
  assert.deepEqual(
    regrasRelevantes([
      'docs/x.md',
      '.github/workflows/a.yml',
      'packages/backend/src/modules/payments/a.spec.ts',
    ]),
    []
  );
  assert.deepEqual(regrasRelevantes(['packages/backend/src/modules/novo-modulo/a.ts']), []);
});
