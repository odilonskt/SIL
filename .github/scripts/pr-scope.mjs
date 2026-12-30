// Escopo do PR: quais áreas mudaram (o CI roda só o necessário) e a regra do tipo de tarefa (título do PR).
// Arquivo fora das pastas conhecidas (raiz, lockfile, .github, scripts) roda tudo: na dúvida, falha fechada.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import path from 'node:path';

export const AREAS = ['backend', 'frontend', 'mcp'];
const DOCS = /(\.md$|^docs\/|^openspec\/)/;
export const TEST = /(\.(spec|test|e2e-spec|eval)\.[cm]?[jt]sx?$|(^|\/)(test|__tests__|test-utils)\/)/;
const SOURCE = /^packages\/(backend|frontend|mcp)\/src\/.*\.[jt]sx?$/;
const all = (value) => Object.fromEntries(AREAS.map((area) => [area, value]));

export function areas(files) {
  const touched = all(false);
  for (const file of files) {
    if (DOCS.test(file)) continue;
    const area = AREAS.find((name) => file.startsWith(`packages/${name}/`));
    if (!area) return all(true);
    touched[area] = true;
  }
  return touched;
}

const code = (files) => files.some((file) => SOURCE.test(file) && !TEST.test(file));

const needsTest = (files, labels) =>
  !labels.includes('sem-teste') && code(files) && !files.some((file) => TEST.test(file))
    ? 'PR "feat"/"fix" muda código e nenhum teste: inclua um teste ou use o label sem-teste'
    : '';

const RULES = {
  feat: needsTest,
  fix: needsTest,
  docs: (files) =>
    files.every((file) => DOCS.test(file)) ? '' : 'PR "docs" só pode mudar documentação',
  test: (files) =>
    files.every((file) => TEST.test(file) || DOCS.test(file))
      ? ''
      : 'PR "test" só pode mudar testes e documentação',
  ci: (files) => (code(files) ? 'PR "ci" não pode mudar código de pacote' : ''),
};

// Só PR para develop: release e hotfix para a main juntam vários tipos.
export function problem({ files, title, base, labels }) {
  if (base !== 'develop') return '';
  const type = /^([a-z]+)(\([^)]*\))?!?:/.exec(title)?.[1];
  return RULES[type]?.(files, labels) ?? '';
}

function main() {
  const { REPO, PR, BASE_REF = '', PR_TITLE = '', PR_LABELS = '', GITHUB_OUTPUT } = process.env;
  let result = { ...all(true), problem: '' };
  if (PR) {
    const files = execFileSync(
      'gh',
      [
        'api',
        '--paginate',
        `repos/${REPO}/pulls/${PR}/files?per_page=100`,
        '--jq',
        '.[] | .filename, (.previous_filename // empty)',
      ],
      { encoding: 'utf8', maxBuffer: 64e6 }
    )
      .split('\n')
      .filter(Boolean);
    result = {
      // A API corta a lista em 3000 arquivos.
      ...(files.length >= 3000 ? all(true) : areas(files)),
      problem: problem({ files, title: PR_TITLE, base: BASE_REF, labels: PR_LABELS.split(',') }),
    };
  }
  result.code = AREAS.some((area) => result[area]);
  const lines = Object.entries(result).map(([key, value]) => `${key}=${value}`);
  console.log(lines.join('\n'));
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `${lines.join('\n')}\n`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
