// Merge automático de PR para `develop`. Só faz squash quando TUDO isto vale ao mesmo tempo:
//   - base `develop`, PR de branch do próprio repositório, fora de rascunho, com o label `automerge`;
//   - mergeável (sem conflito) e nenhuma revisão humana pedindo mudança;
//   - todo check run do commit atual terminou verde (o próprio automerge fica de fora da conta);
//   - o portão Gemini aprovou ESTE commit (revisão do github-actions[bot] com commit_id == head).
// Nunca mexe em `main`: a promoção develop -> main é manual. A decisão é uma função pura (testada em automerge.test.mjs).
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const LABEL = 'automerge';
const BASE = 'develop';
const GATE_BOT = 'github-actions[bot]';
const OK = new Set(['success', 'skipped', 'neutral']);

export function decide({ pr, checkRuns, reviews, repo }) {
  const no = (reason) => ({ merge: false, reason });
  if (pr.base.ref !== BASE) return no(`base ${pr.base.ref}: só ${BASE} faz merge automático`);
  if (pr.draft) return no('PR em rascunho');
  if (pr.head.repo?.full_name !== repo) return no('PR de fork');
  if (!pr.labels.some((l) => l.name === LABEL)) return no(`sem o label ${LABEL}`);
  if (pr.mergeable !== true) return no(`não mergeável (${pr.mergeable_state ?? 'desconhecido'})`);

  const runs = checkRuns.filter((r) => !/automerge/i.test(r.name));
  if (!runs.length) return no('nenhum check ainda');
  const open = runs.filter((r) => r.status !== 'completed');
  if (open.length) return no(`CI rodando: ${open.map((r) => r.name).join(', ')}`);
  const bad = runs.filter((r) => !OK.has(r.conclusion));
  if (bad.length) return no(`CI vermelho: ${bad.map((r) => r.name).join(', ')}`);

  // Última revisão de cada pessoa vale; revisão de commit antigo do bot não conta.
  const last = new Map();
  for (const r of reviews) {
    if (r.state === 'COMMENTED' || r.state === 'PENDING') continue;
    last.set(r.user.login, r);
  }
  const human = [...last.values()].find((r) => r.user.login !== GATE_BOT && r.state === 'CHANGES_REQUESTED');
  if (human) return no(`${human.user.login} pediu mudanças`);
  const gate = last.get(GATE_BOT);
  if (!gate || gate.state !== 'APPROVED') return no('o portão Gemini ainda não aprovou');
  if (gate.commit_id !== pr.head.sha) return no('a aprovação do Gemini é de um commit antigo');
  return { merge: true, reason: 'tudo verde e aprovado pelo Gemini' };
}

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64e6 });
const ghJson = (...args) => JSON.parse(gh(...args));

function main() {
  const { REPO, PR, DRY_RUN } = process.env;
  const pr = ghJson('api', `repos/${REPO}/pulls/${PR}`);
  const checkRuns = ghJson('api', `repos/${REPO}/commits/${pr.head.sha}/check-runs?per_page=100`).check_runs;
  const reviews = ghJson('api', `repos/${REPO}/pulls/${PR}/reviews?per_page=100`);
  const verdict = decide({ pr, checkRuns, reviews, repo: REPO });
  console.log(`PR #${PR}: ${verdict.merge ? 'MERGE' : 'não'}: ${verdict.reason}`);
  if (!verdict.merge || DRY_RUN === 'true') return;
  // --match-head-commit: se alguém empurrar commit entre a checagem e o merge, o merge é recusado.
  gh('pr', 'merge', PR, '--repo', REPO, '--squash', '--delete-branch', '--match-head-commit', pr.head.sha);
  console.log(`PR #${PR} mesclado em ${BASE}.`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  try {
    main();
  } catch (err) {
    console.error(String(err.message).slice(0, 400));
    process.exit(1);
  }
}
