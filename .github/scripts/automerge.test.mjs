import test from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './automerge.mjs';

const REPO = 'o/r';
const pr = (over = {}) => ({
  base: { ref: 'develop' },
  draft: false,
  head: { sha: 'abc', repo: { full_name: REPO } },
  labels: [{ name: 'automerge' }],
  mergeable: true,
  ...over,
});
const green = [
  { name: 'Build', status: 'completed', conclusion: 'success' },
  { name: 'Lint', status: 'completed', conclusion: 'skipped' },
];
const gate = (over = {}) => ({ user: { login: 'github-actions[bot]' }, state: 'APPROVED', commit_id: 'abc', ...over });
const run = (over = {}) => decide({ pr: pr(), checkRuns: green, reviews: [gate()], repo: REPO, ...over });

test('tudo verde, label, aprovação do Gemini no commit atual: merge', () => {
  assert.equal(run().merge, true);
});

test('main nunca faz merge automático', () => {
  assert.equal(run({ pr: pr({ base: { ref: 'main' } }) }).merge, false);
});

test('sem label, rascunho, fork e conflito recusam', () => {
  assert.equal(run({ pr: pr({ labels: [] }) }).merge, false);
  assert.equal(run({ pr: pr({ draft: true }) }).merge, false);
  assert.equal(run({ pr: pr({ head: { sha: 'abc', repo: { full_name: 'x/y' } } }) }).merge, false);
  assert.equal(run({ pr: pr({ mergeable: false }) }).merge, false);
});

test('CI pendente, vermelho ou ausente recusa; o próprio automerge não conta', () => {
  const base = { name: 'Build', status: 'completed', conclusion: 'success' };
  assert.equal(run({ checkRuns: [base, { name: 'Testes', status: 'in_progress' }] }).merge, false);
  assert.equal(run({ checkRuns: [base, { name: 'Testar Backend', status: 'completed', conclusion: 'failure' }] }).merge, false);
  assert.equal(run({ checkRuns: [] }).merge, false);
  assert.equal(run({ checkRuns: [base, { name: 'Automerge', status: 'in_progress' }] }).merge, true);
});

test('sem aprovação do Gemini, aprovação de commit antigo ou humano pedindo mudança recusam', () => {
  assert.equal(run({ reviews: [] }).merge, false);
  assert.equal(run({ reviews: [gate({ commit_id: 'velho' })] }).merge, false);
  assert.equal(run({ reviews: [gate({ state: 'DISMISSED' })] }).merge, false);
  const humano = { user: { login: 'ana' }, state: 'CHANGES_REQUESTED', commit_id: 'abc' };
  assert.equal(run({ reviews: [gate(), humano] }).merge, false);
  assert.equal(run({ reviews: [gate(), humano, { ...humano, state: 'APPROVED' }] }).merge, true);
});
