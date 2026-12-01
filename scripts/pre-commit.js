// Husky pre-commit: ESLint só nos .ts/.tsx staged e type-check dos pacotes tocados (backend e frontend).
// Node puro, sem lint-staged (zero dependência nova). Pula se não há node_modules (ex.: worktree sem junction).
// shortcut: type-check do pacote inteiro (tsc --noEmit), sem cache incremental; trocar por `nx affected` se ficar lento.
const { execFileSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

if (!existsSync('node_modules')) {
  console.warn('pre-commit: node_modules ausente, lint e type-check pulados (o CI roda os dois)');
  process.exit(0);
}
const staged = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], { encoding: 'utf8' })
  .split('\n').filter((f) => /\.(ts|tsx)$/.test(f));

try {
  for (const pkg of ['backend', 'frontend']) {
    const dir = `packages/${pkg}`;
    const files = staged.filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1));
    if (!files.length) continue;
    console.log(`pre-commit: eslint + tsc em ${pkg} (${files.length} arquivo(s))`);
    run('npx', ['eslint', ...files], dir);
    // Sem o Prisma Client gerado (clone novo) o tsc do backend falha por motivo alheio ao commit: avisa e segue.
    if (pkg === 'backend' && !existsSync('packages/backend/generated/prisma')) {
      console.warn('pre-commit: Prisma Client não gerado, type-check do backend pulado (rode yarn --cwd packages/backend prisma:generate)');
      continue;
    }
    run('npx', ['tsc', '--noEmit'], dir);
  }
} catch {
  console.error('pre-commit: corrija lint/type-check acima (ou rode o commit de novo depois de ajustar).');
  process.exit(1);
}
