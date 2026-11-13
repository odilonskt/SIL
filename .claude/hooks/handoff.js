// Comunicação main session <-> subagents (o roteamento é do agent-flow; aqui só o que o harness consegue impor).
// SubagentStart: entrega ao agente o estado do repo que ele não enxerga. SubagentStop: exit 2 devolve o agente ao
// trabalho se faltar o bloco de handoff que o roteador precisa ler (formatos em .claude/agents/).
const { execFileSync } = require('child_process');
const input = JSON.parse(require('fs').readFileSync(0, 'utf8') || '{}');
const { hook_event_name: event, agent_type: agent, last_assistant_message: reply } = input;

// Só agentes cujo bloco é sempre devido. backend/frontend/devops também investigam sem bloco, então não entram.
const REQUIRED = {
  qa: [/QA VERDICT:\s*(PASS|FAIL)\b/, 'QA VERDICT: PASS | FAIL (com cobertura, issues, testes adicionados e destino)'],
  reviewer: [/REVIEW VERDICT:\s*(APPROVE|CHANGES)\b/, 'REVIEW VERDICT: APPROVE | CHANGES (com achados, destino e não verificado)'],
  security: [/SECURITY VERDICT:\s*(PASS|FAIL)\b/, 'SECURITY VERDICT: PASS | FAIL (com achados, destino e não verificado)'],
  migrations: [/MIGRATION VERDICT:\s*(SAFE|RISKY|BLOCKED)\b/, 'MIGRATION VERDICT: SAFE | RISKY | BLOCKED (com migrations, ordem de deploy, reverso e ação humana)'],
  'spec-writer': [/SPEC READY:\s*\S+/, 'SPEC READY: <change-name> (com validate, executor e issue)'],
};

if (event === 'SubagentStart') {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  let context;
  try {
    const dirty = git('status', '--short').split('\n').filter(Boolean).length;
    context =
      `Branch: ${git('branch', '--show-current')}. A árvore tem ${dirty} arquivos modificados/novos que podem não ser ` +
      'seus: toque só no que a tarefa pede, nunca reverta nem faça stage do resto. Não faça commit nem push. ' +
      'Termine com o bloco de handoff do seu agente; o roteador só lê esse bloco. ' +
      'Contexto: com ~25 chamadas de ferramenta ou ~12 arquivos lidos (≈40%), pare e siga ' +
      '.claude/skills/limpar-contexto/SKILL.md (devolva o bloco CONTEXTO CHEIO).';
  } catch {
    process.exit(0); // sem git, sem contexto extra
  }
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: context } }),
  );
}

// stop_hook_active: já foi devolvido uma vez; não prende o agente num laço.
if (event === 'SubagentStop' && REQUIRED[agent] && reply && !input.stop_hook_active) {
  const [pattern, shape] = REQUIRED[agent];
  if (!pattern.test(reply)) {
    console.error(`Falta o bloco de handoff. Termine a resposta com: ${shape}`);
    process.exit(2);
  }
}
