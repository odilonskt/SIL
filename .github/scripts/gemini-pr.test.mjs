import test from 'node:test';
import assert from 'node:assert/strict';
import { problemas } from './gemini-pr.mjs';

const corpo = ['O que mudou', 'Por que mudou', 'Antes / Depois', 'Resultado', 'Verificado', 'Não verificado', 'Riscos e rollback'].join('\n');

test('PR no padrão não tem problema', () => {
  assert.deepEqual(problemas({ title: 'feat(ai): pipeline gemini', body: `${corpo}\nRefs #12` }), []);
});
test('acusa título, Closes e seção faltando', () => {
  const p = problemas({ title: 'Ajuste.', body: 'Closes #3' });
  assert.ok(p.some((x) => x.includes('título')) && p.some((x) => x.includes('Refs #N')) && p.length > 3);
});
