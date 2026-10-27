// Guardrails the agents can't talk their way around. Node puro: roda no Windows e no WSL sem yarn/npx.
// PreToolUse: exit 2 bloqueia a chamada e devolve o motivo ao agente. PostToolUse: injeta lembretes de contexto.
const fs = require('fs');
const { execFileSync } = require('child_process');
const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
const { hook_event_name: event, tool_name: tool, tool_input: args = {} } = input;
const file = String(args.file_path || '').replaceAll('\\', '/');
const cmd = String(args.command || '');

const block = (why) => {
  console.error(`Bloqueado: ${why}`);
  process.exit(2);
};

// Comando só conta no início de uma instrução: citar o texto numa mensagem de commit ou corpo de PR não bloqueia.
const START = '(^|[;&|]\\s*)';
const cmdRe = (rest) => new RegExp(START + rest);
const RULES = [
  [cmdRe('git\\s+push\\b[^;&|\\n]*(\\s--force\\b|\\s-f\\b|--force-with-lease)'), 'force push.'],
  [cmdRe('specify\\s+init\\b'), 'o repo usa OpenSpec, não Spec Kit (ver CLAUDE.md).'],
  [cmdRe('(npx\\s+|yarn\\s+)?prisma\\s+migrate\\s+reset\\b'), '`migrate reset` apaga dados. Peça ao usuário rodar em dev local (`! <comando>`).'],
  [cmdRe('(npx\\s+|yarn\\s+)?prisma\\s+db\\s+push\\b[^;&|\\n]*--force-reset'), '`db push --force-reset` apaga dados.'],
  [cmdRe('docker(-|\\s+)compose\\s+down\\b[^;&|\\n]*(\\s-v\\b|--volumes)'), '`down -v` apaga os volumes (banco).'],
  [cmdRe('docker\\s+(system|volume)\\s+prune\\b'), '`prune` apaga imagens/volumes de outros projetos.'],
  [/(--label|--add-label)[ =]["']?[\w,-]*ai-task/, 'o label `ai-task` dispara uma execução paga: é decisão do usuário.'],
];

if (event === 'PreToolUse') {
  if (/(^|\/)\.env(\.(?!example$)[\w.-]+)?$/.test(file)) {
    block('arquivo .env real (segredos). Edite o .env*.example e peça ao usuário para copiar o valor.');
  }
  if (/(^|\/)yarn\.lock$/.test(file)) block('yarn.lock só muda via `yarn add`/`yarn install`.');
  if (tool === 'Edit' && /prisma\/migrations\/[^/]+\/migration\.sql$/.test(file)) {
    block('migration já criada é histórico: crie uma nova migration em vez de editar.');
  }
  for (const [re, why] of RULES) if (re.test(cmd)) block(why);
  // Se o próprio comando troca de branch antes do commit, a branch atual não vale.
  if (cmdRe('git\\s+commit\\b').test(cmd) && !/\bgit\s+(switch|checkout)\b/.test(cmd)) {
    try {
      const branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
      if (/^(main|develop)$/.test(branch)) block(`commit direto em ${branch}. Crie uma branch (ver docs/GIT_FLOW.md).`);
    } catch {} // fora de um repo git: nada a checar
  }
}

if (event === 'PostToolUse') {
  const notes = [];
  if (/(^|\/)schema\.prisma$/.test(file)) {
    notes.push('schema.prisma mudou: rode `yarn --cwd packages/backend prisma:generate` e crie a migration (`yarn db:migrate`) antes de seguir.');
  }
  const change = /openspec\/changes\/(?!archive\/)([\w-]+)\/(proposal\.md|design\.md|tasks\.md|specs\/)/.exec(file)?.[1];
  if (change) notes.push(`a change mudou: rode \`openspec validate ${change} --strict\` antes de passar adiante.`);
  if (/\.github\/workflows\/[^/]+\.ya?ml$/.test(file) && fs.existsSync(args.file_path)) {
    const unpinned = [...fs.readFileSync(args.file_path, 'utf8').matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)]
      .map((m) => m[1])
      .filter((u) => !u.startsWith('./') && !u.startsWith('docker://') && !/@[0-9a-f]{40}$/.test(u));
    if (unpinned.length) notes.push(`actions sem pin em SHA de commit (ver harden-github-actions): ${unpinned.join(', ')}.`);
  }
  if (notes.length) {
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: notes.join(' ') } }));
  }
}
