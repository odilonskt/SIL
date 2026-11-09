// node --test .claude/hooks/triage-issues.test.js  (Node puro, sem gh nem rede)
const test = require('node:test');
const assert = require('node:assert/strict');
const { triage, brief, listAll, nextUp, versionOf, versionName, claimedNumbers } = require('./triage-issues');

const BODY = '**Área:** backend\n\n- [ ] critério um\n- [ ] critério dois';
const issue = (number, labels, extra = {}) => ({
  number,
  title: `[backend] item ${number}`,
  body: BODY,
  labels: labels.map((name) => ({ name })),
  comments: [],
  ...extra,
});

test('versionOf: v1 e mvp = 1.0; v1.1, v1.2, v1.3 e v2 ordenam; sem label vai por último', () => {
  assert.deepEqual(versionOf(issue(1, ['v1'])), [1, 0]);
  assert.deepEqual(versionOf(issue(1, ['v1', 'mvp'])), [1, 0]);
  assert.deepEqual(versionOf(issue(1, ['v1.3'])), [1, 3]);
  assert.deepEqual(versionOf(issue(1, ['v2'])), [2, 0]);
  assert.deepEqual(versionOf(issue(1, ['enhancement'])), [99, 0]);
  assert.equal(versionName([1, 2]), 'v1.2');
  assert.equal(versionName([1, 0]), 'v1');
  assert.equal(versionName([99, 0]), 'sem versão');
});

test('a fila sai na ordem v1 -> v1.1 -> v1.2 -> v1.3 -> v2, e dentro da versão pelo número', () => {
  const issues = [issue(50, ['v2']), issue(9, ['v1.3']), issue(7, ['v1.1']), issue(30, ['v1']), issue(8, ['v1.2']), issue(3, ['v1'])];
  const { ready } = triage(issues);
  assert.deepEqual(
    ready.map((i) => i.number),
    [3, 30, 7, 8, 9, 50],
  );
});

test('pula issue com dono (comentário "Em andamento" ou PR que a cita) e conta quantas', () => {
  const issues = [
    issue(1, ['v1'], { comments: [{ body: 'Em andamento, branch fix/x' }] }),
    issue(2, ['v1']),
    issue(3, ['v1']),
    issue(4, ['v1']),
  ];
  const prs = [
    { number: 900, title: 'fix(x): algo (#3)', body: '' },
    { number: 901, title: 'sem número', body: 'Refs #4\n\n🤖' },
  ];
  const claimed = claimedNumbers(issues, prs);
  assert.deepEqual([...claimed].sort(), [1, 3, 4]);
  const result = triage(issues, { claimed });
  assert.deepEqual(
    result.ready.map((i) => i.number),
    [2],
  );
  assert.equal(result.inProgress, 3);
});

test('PR que cita várias issues ("Refs #1, #2 e #3") reivindica todas, não só a primeira', () => {
  const claimed = claimedNumbers([], [{ title: 'x', body: 'Refs #284, #92, #93 e #105.\n\nCloses #7' }]);
  assert.deepEqual([...claimed].sort((a, b) => a - b), [7, 92, 93, 105, 284]);
});

test('listAll não quebra com defeitos e decisões (sem blockedBy)', () => {
  const triaged = triage([{ ...issue(5, ['v1']), title: '[qa] defeito' }, issue(6, ['v1', 'tipo:decisao'])]);
  const out = listAll(triaged);
  assert.match(out, /\[defeito\] #5/);
  assert.match(out, /\[decisão do dono\] #6/);
});

test('decisão do dono (label ou título) sai da fila acionável e vai para decisions', () => {
  const issues = [
    issue(1, ['v1', 'tipo:decisao']),
    { ...issue(2, ['v1']), title: '[backend] payments: (decisão) provedores' },
    issue(3, ['v1']),
  ];
  const result = triage(issues);
  assert.deepEqual(result.decisions.map((i) => i.number), [1, 2]);
  assert.deepEqual(result.ready.map((i) => i.number), [3]);
});

test('--next: versão menor primeiro; na mesma versão o defeito [qa]/[devops] (volta ao dono, sem spec) vem antes da pronta', () => {
  const issues = [
    { ...issue(5, ['v1.1']), title: '[qa] algo quebrou' },
    issue(6, ['v1']),
    { ...issue(7, ['v1']), title: '[qa] outro defeito' },
  ];
  const result = triage(issues);
  assert.deepEqual(result.defects.map((i) => i.number), [7, 5]); // já ordenados por versão
  assert.deepEqual(nextUp(result, 5).map((i) => [i.number, i.kind]), [
    [7, 'defeito'],
    [6, 'pronta'],
    [5, 'defeito'],
  ]);
});

test('--next ignora bloqueadas (por issue aberta ou por algo externo) e respeita N', () => {
  const issues = [
    issue(1, ['v1'], { body: `${BODY}\n\n**Ordem e dependências:** depende de #2` }),
    issue(2, ['v1']),
    issue(3, ['v1'], { body: `${BODY}\n\n**Bloqueada:** aguarda decisão externa` }),
    issue(4, ['v1.1']),
  ];
  const result = triage(issues);
  assert.deepEqual(nextUp(result, 1).map((i) => i.number), [2]);
  assert.deepEqual(nextUp(result, 5).map((i) => i.number), [2, 4]);
});

test('área vem do corpo ou, na falta, de UM label area:*; dois labels = misto; sem área e sem critério = falta detalhe', () => {
  const noBodyArea = { ...issue(1, ['v1', 'area:frontend']), body: '- [ ] a\n- [ ] b' };
  const two = { ...issue(2, ['v1', 'area:frontend', 'area:backend']), body: '- [ ] a' };
  const bare = { ...issue(3, ['v1']), body: 'sem nada' };
  const result = triage([noBodyArea, two, bare]);
  assert.deepEqual(result.ready.map((i) => [i.number, i.area]), [[1, 'frontend'], [2, 'misto']]);
  assert.deepEqual(result.needsDetail.map((i) => i.number), [3]);
});

test('brief respeita o teto de 10 linhas de itens e avisa o que ficou de fora', () => {
  const many = Array.from({ length: 14 }, (_, k) => issue(k + 1, ['v1']));
  const text = brief(triage(many));
  const items = text.split('\n').filter((l) => l.startsWith('- '));
  assert.equal(items.length, 11); // 10 itens + a linha "+4 issues a mais"
  assert.match(text, /\+4 issues a mais/);
  assert.match(text, /mvp-queue/);
});

test('brief vazio quando não há nada acionável; listAll agrupa por versão e conta as que têm dono', () => {
  assert.equal(brief(triage([])), '');
  const out = listAll(triage([issue(1, ['v1']), issue(2, ['v1.2']), issue(3, ['v1'], { comments: [{ body: 'em andamento' }] })], { claimed: new Set([3]) }));
  assert.ok(out.indexOf('## v1') < out.indexOf('## v1.2'));
  assert.match(out, /1 issues já com dono/);
});
