// Rodar: node scripts/check-branch-name.test.js
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { isValidBranchName } = require('./check-branch-name');

const valid = ['main', 'develop', 'feat/x', 'feature/x', 'fix/x-1', 'bugfix/a', 'chore/a', 'docs/a', 'ci/a', 'refactor/a',
  'test/a', 'perf/a', 'build/a', 'style/a', 'ai/issue-1-2', 'release/1.2', 'hotfix/urgente'];
const invalid = ['wip/x', 'Feat/x', 'feat', 'feat/', 'release/', 'hotfix/', 'develop/x', 'main/x', ''];
valid.forEach((n) => assert.strictEqual(isValidBranchName(n), true, `deveria ser válido: ${n}`));
invalid.forEach((n) => assert.strictEqual(isValidBranchName(n), false, `deveria ser inválido: ${n}`));

const Z = '0'.repeat(40);
const S = 'a'.repeat(40);
const run = (ref, sha) => spawnSync(process.execPath, [path.join(__dirname, 'check-branch-name.js')],
  { input: `${ref} ${sha} ${ref} ${Z}\n`, encoding: 'utf8' });

assert.strictEqual(run('refs/heads/wip/x', Z).status, 0, 'deleção ignorada');
assert.strictEqual(run('refs/tags/qualquer', S).status, 0, 'tag ignorada');
assert.strictEqual(run('refs/heads/feat/ok', S).status, 0, 'branch válida passa');
const bad = run('refs/heads/wip/x', S);
assert.strictEqual(bad.status, 1, 'branch inválida falha');
assert.match(bad.stderr, /wip\/x/);

console.log(`ok: ${valid.length} válidos, ${invalid.length} inválidos, 4 casos de stdin`);
