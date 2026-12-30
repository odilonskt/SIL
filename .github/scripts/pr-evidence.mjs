// PR que muda a interface precisa mostrar o resultado: ao menos uma imagem no corpo (antes/depois) e a seção
// "Resultado" com Verificado / Não verificado (modelo em .github/pull_request_template.md). PR só de backend/docs passa.
// Escape consciente: label `sem-captura` (ex.: mudança visual invisível, como refactor de classe CSS idêntica).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { TEST } from './pr-scope.mjs';

const UI = /^packages\/frontend\/(src|public|messages)\/.*\.(tsx|css|svg|json)$/;
const IMAGE = /!\[[^\]]*\]\([^)\s]+\)|<img\s[^>]*src=|github\.com\/user-attachments\//i;

export function check({ files, body, labels }) {
  const ui = files.filter((f) => UI.test(f) && !TEST.test(f));
  if (!ui.length) return { ok: true, reason: 'sem mudança de interface' };
  if (labels.includes('sem-captura')) return { ok: true, reason: 'label sem-captura' };
  const missing = [];
  if (!IMAGE.test(body)) missing.push('uma imagem (captura de antes/depois) no corpo do PR');
  if (!/verificado/i.test(body) || !/n[aã]o verificado/i.test(body))
    missing.push('as linhas "Verificado" e "Não verificado" na seção Resultado');
  return missing.length
    ? {
        ok: false,
        reason: `o PR mexe em ${ui.length} arquivo(s) de interface e falta: ${missing.join('; ')}`,
      }
    : { ok: true, reason: 'imagem e resultado presentes' };
}

function main() {
  const { REPO, PR, PR_BODY = '', PR_LABELS = '' } = process.env;
  const files = JSON.parse(
    execFileSync(
      'gh',
      [
        'api',
        '--paginate',
        `repos/${REPO}/pulls/${PR}/files?per_page=100`,
        '--jq',
        '[.[].filename]',
      ],
      {
        encoding: 'utf8',
        maxBuffer: 64e6,
      }
    ).replace(/\]\s*\[/g, ',')
  );
  const v = check({ files, body: PR_BODY, labels: PR_LABELS.split(',') });
  console.log(`${v.ok ? 'OK' : 'FALTA'}: ${v.reason}`);
  if (!v.ok) {
    console.log(
      `::error::${v.reason}. Veja .github/pull_request_template.md (ou use o label sem-captura).`
    );
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
