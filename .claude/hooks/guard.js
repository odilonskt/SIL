// Guardrails the agents can't talk their way around. Node puro: roda no Windows e no WSL sem yarn/npx.
// PreToolUse: exit 2 bloqueia a chamada e devolve o motivo ao agente. PostToolUse: injeta lembrete de contexto.
const input = JSON.parse(require('fs').readFileSync(0, 'utf8') || '{}');
const { hook_event_name: event, tool_name: tool, tool_input: args = {} } = input;
const file = String(args.file_path || '').replaceAll('\\', '/');
const cmd = String(args.command || '');

const block = (why) => {
  console.error(`Bloqueado: ${why}`);
  process.exit(2);
};

if (event === 'PreToolUse') {
  if (/(^|\/)\.env(\.(?!example$)[\w.-]+)?$/.test(file)) {
    block('arquivo .env real (segredos). Edite o .env*.example e peça ao usuário para copiar o valor.');
  }
  if (/(^|\/)yarn\.lock$/.test(file)) block('yarn.lock só muda via `yarn add`/`yarn install`.');
  if (/(^|[;&|]\s*)git\s+push\b[^;&|\n]*(\s--force\b|\s-f\b|--force-with-lease)/.test(cmd)) block('force push.');
  if (/(^|[;&|]\s*)specify\s+init\b/.test(cmd)) block('o repo usa OpenSpec, não Spec Kit (ver CLAUDE.md).');
}

if (event === 'PostToolUse' && /(^|\/)schema\.prisma$/.test(file)) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext:
          'schema.prisma mudou: rode `yarn --cwd packages/backend prisma:generate` e crie a migration (`yarn db:migrate`) antes de seguir.',
      },
    }),
  );
}
