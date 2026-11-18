/**
 * Regra do produto: só se divulga em grupo onde o número é administrador E só administradores falam.
 *
 * O Omni Z-API NÃO expõe lista de grupos, admins nem configuração do grupo (docs: "Limitações", grupos "não
 * suportado" ou "em desenvolvimento"), então o sistema não consegue verificar. A regra vira uma DECLARAÇÃO do
 * cliente, guardada com a data na credencial, exigida para conectar e para publicar. Quando o Omni liberar
 * "metadados do grupo", a verificação real volta aqui (e ao gateway) sem mexer nas camadas de cima.
 */
export interface GroupDeclaration {
  botIsAdmin: boolean;
  adminOnlyMessages: boolean;
}

export type DeclarationProblem = 'BOT_NOT_ADMIN_DECLARED' | 'GROUP_NOT_ADMIN_ONLY_DECLARED';

export const DECLARATION_PROBLEM_MESSAGES: Readonly<Record<DeclarationProblem, string>> = {
  BOT_NOT_ADMIN_DECLARED: 'Confirme que o número conectado é administrador do grupo',
  GROUP_NOT_ADMIN_ONLY_DECLARED:
    'Confirme que o grupo está configurado para que apenas administradores enviem mensagens',
};

export function findDeclarationProblems(declaration: GroupDeclaration): DeclarationProblem[] {
  const problems: DeclarationProblem[] = [];
  if (declaration.botIsAdmin !== true) {
    problems.push('BOT_NOT_ADMIN_DECLARED');
  }
  if (declaration.adminOnlyMessages !== true) {
    problems.push('GROUP_NOT_ADMIN_ONLY_DECLARED');
  }
  return problems;
}

export function describeProblems(problems: DeclarationProblem[]) {
  return problems.map((code) => ({ code, message: DECLARATION_PROBLEM_MESSAGES[code] }));
}
