import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from './pr-evidence.mjs';

const ui = ['packages/frontend/src/app/page.tsx'];
const ok = '![antes](https://x/a.png)\n- Verificado: tsc\n- Não verificado: e2e';

test('sem arquivo de interface passa', () => {
  assert.equal(
    check({ files: ['packages/backend/src/a.ts', 'docs/x.md'], body: '', labels: [] }).ok,
    true
  );
});
test('interface com imagem e resultado passa; <img> e anexo do GitHub contam', () => {
  assert.equal(check({ files: ui, body: ok, labels: [] }).ok, true);
  assert.equal(
    check({ files: ui, body: '<img src="a.png">\nVerificado: x\nNão verificado: y', labels: [] })
      .ok,
    true
  );
  assert.equal(
    check({
      files: ui,
      body: 'https://github.com/user-attachments/assets/1\nVerificado: x\nNão verificado: y',
      labels: [],
    }).ok,
    true
  );
});
test('interface sem imagem ou sem resultado falha', () => {
  assert.equal(
    check({ files: ui, body: 'Verificado: x\nNão verificado: y', labels: [] }).ok,
    false
  );
  assert.equal(check({ files: ui, body: '![a](https://x/a.png)', labels: [] }).ok, false);
});
test('label sem-captura libera', () => {
  assert.equal(check({ files: ui, body: '', labels: ['sem-captura'] }).ok, true);
});
test('teste de frontend não é mudança de tela', () => {
  const files = ['packages/frontend/src/app/page.spec.tsx', 'packages/frontend/src/__tests__/a.tsx'];
  assert.equal(check({ files, body: '', labels: [] }).ok, true);
});
