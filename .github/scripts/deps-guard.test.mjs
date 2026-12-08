import test from 'node:test';
import assert from 'node:assert/strict';
import { acrescentadas, resolvedSuspeitos, julgar } from './deps-guard.mjs';

test('acrescentadas pega pacote novo e versão mudada, ignora o igual', () => {
  const base = { dependencies: { a: '^1.0.0', b: '^1.0.0' } };
  const head = { dependencies: { a: '^1.0.0', b: '^2.0.0' }, devDependencies: { c: '^3.0.0' } };
  assert.deepEqual(acrescentadas(base, head), [{ nome: 'b', versao: '^2.0.0', novo: false }, { nome: 'c', versao: '^3.0.0', novo: true }]);
});

test('resolved fora do registry é suspeito', () => {
  const diff = '+  resolved "https://registry.yarnpkg.com/x/-/x-1.tgz#abc"\n+  resolved "https://evil.example/x.tgz"\n-  resolved "https://other.example/y.tgz"';
  assert.deepEqual(resolvedSuspeitos(diff), ['https://evil.example/x.tgz']);
});

test('julgar barra git, postinstall, recente e depreciado; allowlist libera', () => {
  const ok = { nome: 'p', versao: '^1.0.0', novo: true, meta: { version: '1.0.0', scripts: {} }, dias: 400 };
  assert.deepEqual(julgar(ok), []);
  assert.equal(julgar({ nome: 'p', versao: 'github:u/p' }).length, 1);
  assert.equal(julgar({ nome: 'p', versao: 'user/repo' }).length, 1);
  const post = { ...ok, meta: { version: '1.0.0', scripts: { postinstall: 'node x.js' } } };
  assert.equal(julgar(post).length, 1);
  assert.deepEqual(julgar({ ...post, allow: { scripts: ['p'] } }), []);
  assert.equal(julgar({ ...ok, dias: 1 }).length, 1);
  assert.deepEqual(julgar({ ...ok, novo: false, dias: 1 }), []); // bump de pacote antigo: cooldown fica com o Dependabot
  assert.equal(julgar({ ...ok, meta: { version: '1.0.0', deprecated: 'use outro' } }).length, 1);
});
