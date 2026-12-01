#!/usr/bin/env node
// Relatório de vulnerabilidades das dependências npm, a partir do yarn.lock (yarn 1, sem instalar nada).
// Separa o que roda em produção do que é só ferramenta de desenvolvimento e diz a versão que corrige.
// Node puro, sem dependências. Uso:
//   node scripts/deps-audit.js            relatório (sempre sai 0)
//   node scripts/deps-audit.js --strict   sai 1 se houver vulnerabilidade alta ou crítica em dependência de PRODUÇÃO
//   node scripts/deps-audit.js --json     mesmo relatório em JSON
// O Dependabot do GitHub mede os alertas na branch PADRÃO (main); este relatório mede a branch em que você está.
const { spawnSync } = require('node:child_process');

const ORDER = ['critical', 'high', 'moderate', 'low', 'info'];

/** Agrupa as linhas `auditAdvisory` do `yarn audit --json` por advisory e pacote. */
function parseAudit(jsonLines) {
  const byAdvisory = new Map();
  for (const line of jsonLines.split('\n')) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.type !== 'auditAdvisory') continue;
    const { advisory, resolution } = entry.data;
    const key = String(advisory.id);
    const current = byAdvisory.get(key) ?? {
      id: advisory.id,
      package: advisory.module_name,
      severity: advisory.severity,
      title: advisory.title,
      patched: advisory.patched_versions,
      url: advisory.url,
      versions: new Set(),
      dev: true,
      paths: [],
    };
    for (const finding of advisory.findings ?? []) current.versions.add(finding.version);
    // Basta UM caminho que não seja só de desenvolvimento para o pacote contar como produção.
    if (!resolution.dev) current.dev = false;
    current.paths.push(resolution.path);
    byAdvisory.set(key, current);
  }
  return [...byAdvisory.values()]
    .map((a) => ({ ...a, versions: [...a.versions].sort() }))
    .sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || a.package.localeCompare(b.package));
}

/** Resume por severidade e por escopo (produção x desenvolvimento). */
function summarize(advisories) {
  const out = { production: {}, development: {} };
  for (const a of advisories) {
    const scope = a.dev ? out.development : out.production;
    scope[a.severity] = (scope[a.severity] ?? 0) + 1;
  }
  return out;
}

/** Há alta ou crítica em produção? É a condição de falha do modo --strict. */
function hasBlockingProductionIssue(advisories) {
  return advisories.some((a) => !a.dev && (a.severity === 'high' || a.severity === 'critical'));
}

function format(advisories) {
  if (advisories.length === 0) return 'Nenhuma vulnerabilidade conhecida no yarn.lock.';
  const lines = [];
  const summary = summarize(advisories);
  const fmt = (s) => ORDER.filter((k) => s[k]).map((k) => `${s[k]} ${k}`).join(', ') || 'nenhuma';
  lines.push(`Produção:        ${fmt(summary.production)}`);
  lines.push(`Desenvolvimento: ${fmt(summary.development)}`);
  lines.push('');
  for (const a of advisories) {
    const scope = a.dev ? 'dev ' : 'PROD';
    const fix = a.patched && a.patched !== '<0.0.0' ? `corrige em ${a.patched}` : 'sem correção publicada';
    lines.push(`[${a.severity.padEnd(8)}] ${scope} ${a.package}@${a.versions.join(',')}  ${fix}`);
    lines.push(`           ${a.title}`);
    lines.push(`           via ${a.paths[0]}${a.paths.length > 1 ? ` (+${a.paths.length - 1})` : ''}`);
  }
  return lines.join('\n');
}

function main(argv) {
  const result = spawnSync('yarn', ['audit', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) {
    console.error(`Não consegui rodar o yarn: ${result.error.message}`);
    return 2;
  }
  const advisories = parseAudit(result.stdout);
  // Sem nenhuma linha de auditoria e com erro do yarn (rede, registro): não declarar "tudo limpo".
  if (!result.stdout.includes('"type":"auditSummary"')) {
    console.error('O yarn audit não devolveu o resumo (sem rede ou registro fora do ar?). Nada foi verificado.');
    return 2;
  }
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ summary: summarize(advisories), advisories }, null, 2));
  } else {
    console.log(format(advisories));
  }
  return argv.includes('--strict') && hasBlockingProductionIssue(advisories) ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { parseAudit, summarize, hasBlockingProductionIssue, format };
