// run_check: allowlist fixa package x kind -> script yarn; execFile sem shell; devolve só as falhas.
import { execFile as realExecFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_BYTES, ROOT, ToolError, cap, redact } from './guard.mjs';

const SCRIPTS = {
  backend: { 'type-check': 'type-check', test: 'test', lint: 'lint:check', build: 'build' }, // nunca `lint` (usa --fix)
  frontend: { 'type-check': 'type-check', test: 'test', lint: 'lint', build: 'build' }, // `lint` = eslint . sem --fix
  mcp: { 'type-check': 'type-check', test: 'test', build: 'build' },
};
const FILTER_RE = /^[\w./-]+$/;
const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;

export function buildCommand({ package: pkg, kind, filter }) {
  const script = Object.hasOwn(SCRIPTS, pkg) && Object.hasOwn(SCRIPTS[pkg], kind) ? SCRIPTS[pkg][kind] : undefined;
  if (!script) throw new ToolError('erro: combinação package/kind fora da allowlist');
  const args = ['--cwd', `packages/${pkg}`, script];
  if (filter !== undefined) {
    if (kind !== 'test') throw new ToolError('erro: filter só vale para test');
    if (typeof filter !== 'string' || !FILTER_RE.test(filter) || filter.includes('..') || filter.startsWith('-')) {
      throw new ToolError('erro: filter inválido');
    }
    args.push('--testPathPattern', filter);
  }
  // Windows: yarn.cmd só roda via cmd.exe; todo argumento já passou pela allowlist (sem metacaracteres).
  return process.platform === 'win32' ? ['cmd.exe', ['/d', '/c', 'yarn.cmd', ...args]] : ['yarn', args];
}

export function parseFailures(kind, text) {
  const lines = text.replace(ANSI, '').split(/\r?\n/);
  const out = [];
  if (kind === 'test') {
    lines.forEach((l, i) => {
      const m = /^\s*●\s+(.+)$/.exec(l);
      if (!m || /^Console\b/.test(m[1])) return;
      const item = `${m[1].trim()} :: ${(lines.slice(i + 1).find((x) => x.trim()) ?? '').trim()}`;
      if (!out.includes(item)) out.push(item);
    });
  } else if (kind === 'lint') {
    let file = '';
    for (const l of lines) {
      if (/^\S/.test(l) && !/^[✖✔]/.test(l)) file = l.trim();
      const m = /^\s+(\d+):\d+\s+error\s+(.*?)\s{2,}([\w@/-]+)\s*$/.exec(l);
      if (m) out.push(`${file}:${m[1]} ${m[3]} ${m[2]}`);
    }
  } else {
    for (const l of lines) {
      const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(l);
      if (m) out.push(`${m[1]}:${m[2]} ${m[3]} ${m[4]}`);
    }
  }
  return out;
}

export async function runCheck(args = {}, { execFile = realExecFile, root = ROOT, tmp = os.tmpdir(), maxLines = 30, maxBytes = MAX_BYTES } = {}) {
  const [cmd, cmdArgs] = buildCommand(args);
  const t0 = Date.now();
  const { err, stdout, stderr } = await new Promise((resolve) => {
    execFile(cmd, cmdArgs, { cwd: root, shell: false, windowsHide: true, timeout: 10 * 60_000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) =>
      resolve({ err, stdout: stdout ?? '', stderr: stderr ?? '' }),
    );
  });
  const code = !err ? 0 : typeof err.code === 'number' ? err.code : 1;
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const dir = path.join(tmp, 'dev-mcp');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${args.package}-${args.kind}.log`);
  const full = redact(`${stdout}\n${stderr}`);
  fs.writeFileSync(log, full);
  if (code === 0) return `ok exit 0 ${secs}s log: ${log}`;
  const strip = (s) => s.split(root).join('').split(root.replaceAll('\\', '/')).join('').slice(0, 300);
  let fails = parseFailures(args.kind, full).map(strip);
  // formato desconhecido: só o rabo do log, nunca o log inteiro
  if (!fails.length) fails = full.replace(ANSI, '').split(/\r?\n/).filter((l) => l.trim()).slice(-maxLines).map(strip);
  const head = `falhou exit ${code}${err?.killed ? ' (timeout)' : ''} ${secs}s: ${fails.length} itens`;
  // cabeçalho + falhas + rodapé <= maxLines, e a resposta inteira <= maxBytes
  let shown = fails.slice(0, Math.max(maxLines - 2, 1));
  const render = () => {
    const omitted = fails.length - shown.length;
    return [head, ...shown, omitted ? `... truncado: ${omitted} falhas omitidas, log completo em ${log}` : `log: ${log}`].join('\n');
  };
  while (shown.length > 1 && Buffer.byteLength(render()) > maxBytes) shown = shown.slice(0, -1);
  return cap(render(), maxBytes);
}
