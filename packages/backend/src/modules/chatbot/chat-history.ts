import type { ChatTurn } from './agent/chat-agent';

/**
 * Histórico do banco -> turnos para o modelo, que nunca pode receber dois turnos seguidos do mesmo papel nem
 * começar por turno do assistente. Turnos seguidos do mesmo papel (execução anterior falhou) são fundidos; um
 * usuário final sem resposta é descartado, porque a mensagem nova vai depois dele. Entrada em ordem cronológica.
 */
export function normalizeHistory(turns: readonly ChatTurn[]): ChatTurn[] {
  const merged: ChatTurn[] = [];
  for (const turn of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === turn.role) {
      last.text = `${last.text}\n\n${turn.text}`;
    } else {
      merged.push({ role: turn.role, text: turn.text });
    }
  }
  while (merged.length > 0 && merged[0].role === 'assistant') merged.shift();
  while (merged.length > 0 && merged[merged.length - 1].role === 'user') merged.pop();
  return merged;
}
