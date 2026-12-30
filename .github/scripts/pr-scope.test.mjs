import test from 'node:test';
import assert from 'node:assert/strict';
import { areas, problem } from './pr-scope.mjs';

const api = 'packages/backend/src/a.service.ts';
const spec = 'packages/backend/src/a.service.spec.ts';
const run = (title, files, base = 'develop', labels = []) =>
  problem({ title, files, base, labels });

test('só a área tocada roda; documentação não roda nada', () => {
  assert.deepEqual(areas([api]), { backend: true, frontend: false, mcp: false });
  assert.deepEqual(areas(['docs/x.md', 'packages/mcp/README.md']), {
    backend: false,
    frontend: false,
    mcp: false,
  });
});
test('raiz, lockfile e CI rodam tudo', () => {
  for (const file of ['yarn.lock', 'package.json', '.github/workflows/x.yml', 'scripts/a.js']) {
    assert.deepEqual(areas([file]), { backend: true, frontend: true, mcp: true }, file);
  }
});
test('feat e fix pedem teste; label sem-teste libera', () => {
  assert.match(run('fix: x', [api]), /nenhum teste/);
  assert.equal(run('feat(api): x', [api, spec]), '');
  assert.equal(run('fix: x', [api], 'develop', ['sem-teste']), '');
});
test('docs, test e ci ficam no próprio escopo', () => {
  assert.match(run('docs: x', [api]), /documentação/);
  assert.match(run('test: x', [api, spec]), /só pode mudar testes/);
  assert.match(run('ci: x', [api]), /código de pacote/);
  assert.equal(run('ci: x', ['.github/workflows/x.yml']), '');
});
test('para a main não há regra de tipo', () => {
  assert.equal(run('fix: x', [api], 'main'), '');
});
