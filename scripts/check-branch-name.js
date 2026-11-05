#!/usr/bin/env node
// Guard local de Git Flow (pre-push): espelha o job de CI "Fluxo de branches".
// Node puro, sem dependências. Uso: git passa "<local_ref> <local_sha> <remote_ref> <remote_sha>" no stdin.
const PREFIXES = ['feat', 'feature', 'fix', 'bugfix', 'chore', 'docs', 'ci', 'refactor', 'test', 'perf', 'build', 'style', 'ai', 'release', 'hotfix'];
const PATTERN = new RegExp(`^(main|develop|(${PREFIXES.join('|')})/.+)$`);

const isValidBranchName = (name) => PATTERN.test(name);

// Retorna as branches inválidas de um stdin do pre-push (ignora deleções e refs que não são refs/heads/).
function invalidBranches(stdin) {
  const bad = [];
  for (const line of stdin.split('\n')) {
    const [localRef, localSha] = line.trim().split(/\s+/);
    if (!localRef || !localRef.startsWith('refs/heads/') || /^0+$/.test(localSha || '0')) continue;
    const name = localRef.slice('refs/heads/'.length);
    if (!isValidBranchName(name)) bad.push(name);
  }
  return bad;
}

module.exports = { PREFIXES, isValidBranchName, invalidBranches };

if (require.main === module) {
  const bad = invalidBranches(require('fs').readFileSync(0, 'utf8'));
  if (bad.length) {
    for (const name of bad) console.error(`pre-push: nome de branch inválido: "${name}"`);
    console.error(`Permitido: main, develop ou <prefixo>/<descrição>, com prefixo em: ${PREFIXES.join(', ')}.`);
    console.error('Renomeie com: git branch -m <novo-nome>  (emergência: git push --no-verify; o CI continua validando)');
    process.exit(1);
  }
}
