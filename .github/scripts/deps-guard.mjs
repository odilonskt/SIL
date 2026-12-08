// Barra dependência suspeita num PR (cadeia de suprimento). Só olha o que o PR ACRESCENTA ou MUDA:
//   - versão que não vem do registry npm (git, http, file, link, github:);
//   - `resolved` novo no yarn.lock fora de registry.yarnpkg.com / registry.npmjs.org;
//   - script de ciclo de vida (preinstall/install/postinstall) que roda código na instalação, salvo allowlist;
//   - pacote NOVO publicado há menos de 7 dias (janela em que pacote sequestrado costuma ser retirado), ou depreciado.
// Atualização de pacote que já existia não passa pela regra dos 7 dias: o Dependabot espera 7 dias sozinho (cooldown).
// Allowlist: .github/deps-allowlist.json ({"scripts": ["pacote"], "recente": ["pacote@versao"]}), com o motivo no PR.
// Nome de pacote e versão são DADO e vão ao npm só como argumento (sem shell). A decisão é pura (deps-guard.test.mjs).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const SECOES = ['dependencies', 'devDependencies', 'optionalDependencies'];
const REGISTRY = /^https:\/\/registry\.(yarnpkg|npmjs)\.(com|org)\//;
const NAO_REGISTRY = /^(git|git\+|github:|https?:|file:|link:|portal:)|^[\w.-]+\/[\w.-]+(#.*)?$/;
const LIFECYCLE = ['preinstall', 'install', 'postinstall'];
const MIN_DIAS = 7;

export function acrescentadas(base, head) {
  const out = [];
  for (const s of SECOES)
    for (const [nome, versao] of Object.entries(head[s] ?? {}))
      if (base[s]?.[nome] !== versao) out.push({ nome, versao, novo: !SECOES.some((x) => base[x]?.[nome]) });
  return out;
}

export function resolvedSuspeitos(diffLock) {
  return [...diffLock.matchAll(/^\+\s+resolved "([^"]+)"/gm)].map((m) => m[1]).filter((u) => !REGISTRY.test(u));
}

export function julgar({ nome, versao, novo, meta, dias, allow = {} }) {
  const motivos = [];
  if (NAO_REGISTRY.test(versao)) motivos.push(`versão "${versao}" não vem do registry npm`);
  if (!meta) return motivos;
  const scripts = LIFECYCLE.filter((k) => meta.scripts?.[k]);
  if (scripts.length && !allow.scripts?.includes(nome)) motivos.push(`roda código na instalação (${scripts.join(', ')})`);
  if (novo && dias !== undefined && dias < MIN_DIAS && !allow.recente?.includes(`${nome}@${meta.version}`))
    motivos.push(`versão ${meta.version} publicada há ${dias.toFixed(1)} dia(s) (mínimo ${MIN_DIAS})`);
  if (meta.deprecated) motivos.push(`depreciada: ${String(meta.deprecated).slice(0, 120)}`);
  return motivos;
}

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 50e6 });
const json = (s) => { try { return JSON.parse(s); } catch { return undefined; } };

function npmMeta(nome, versao) {
  // intervalo (^1.2.0) resolve para a maior versão que o satisfaz: confere a que o lock vai instalar
  const lista = json(run('npm', ['view', `${nome}@${versao}`, 'version', '--json'])) ?? [];
  const v = [].concat(lista).pop();
  if (!v) return {};
  const info = { ...(json(run('npm', ['view', `${nome}@${v}`, 'scripts', 'deprecated', '--json'])) ?? {}), version: v };
  const time = json(run('npm', ['view', nome, 'time', '--json'])) ?? {};
  return { meta: info, dias: time[v] ? (Date.now() - Date.parse(time[v])) / 864e5 : undefined };
}

function main() {
  const { BASE_SHA, HEAD_SHA } = process.env;
  const allow = json(readFileSync('.github/deps-allowlist.json', 'utf8')) ?? {};
  const arquivos = run('git', ['ls-files', 'package.json', 'packages/*/package.json']).trim().split('\n');
  const falhas = [];
  for (const f of arquivos) {
    const base = json(run('git', ['show', `${BASE_SHA}:${f}`])) ?? {};
    const head = json(run('git', ['show', `${HEAD_SHA}:${f}`])) ?? {};
    for (const d of acrescentadas(base, head)) {
      let extra = {};
      if (!NAO_REGISTRY.test(d.versao)) {
        try { extra = npmMeta(d.nome, d.versao); } catch (e) { falhas.push(`${f}: ${d.nome}@${d.versao} não consultável no npm (${e.message.split('\n')[0]})`); continue; }
      }
      for (const m of julgar({ ...d, ...extra, allow })) falhas.push(`${f}: ${d.nome}@${d.versao}: ${m}`);
    }
  }
  for (const u of resolvedSuspeitos(run('git', ['diff', `${BASE_SHA}...${HEAD_SHA}`, '--', 'yarn.lock']))) falhas.push(`yarn.lock: resolved fora do registry: ${u}`);
  if (falhas.length) {
    for (const x of falhas) console.log(`::error::${x}`);
    console.log('Se for legítimo, confirme a fonte (repositório, mantenedor) e acrescente em .github/deps-allowlist.json com o motivo no PR.');
    process.exit(1);
  }
  console.log('Nenhuma dependência suspeita acrescentada.');
}

if (process.argv[1]?.endsWith('deps-guard.mjs')) main();
