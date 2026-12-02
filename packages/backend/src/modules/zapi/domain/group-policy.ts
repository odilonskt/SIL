import { ZapiGroupInfo } from './zapi.types';

/**
 * Regra do produto: só se divulga em grupo onde o número é administrador E só administradores falam. Os dois fatos
 * vêm do WhatsApp (metadados do grupo), nunca de declaração do cliente.
 */
export type GroupProblem = 'GROUP_NOT_FOUND' | 'BOT_NOT_ADMIN' | 'GROUP_NOT_ADMIN_ONLY';

export interface DescribedProblem {
  code: string;
  message: string;
}

export const GROUP_PROBLEM_MESSAGES: Readonly<Record<GroupProblem, string>> = {
  GROUP_NOT_FOUND: 'Confirme que o número conectado participa deste grupo',
  BOT_NOT_ADMIN: 'Confirme que o número conectado é administrador do grupo',
  GROUP_NOT_ADMIN_ONLY:
    'Confirme que o grupo está configurado para que apenas administradores enviem mensagens',
};

export function findGroupProblems(group: ZapiGroupInfo | undefined): GroupProblem[] {
  if (!group) {
    return ['GROUP_NOT_FOUND'];
  }
  const problems: GroupProblem[] = [];
  if (group.botIsAdmin !== true) {
    problems.push('BOT_NOT_ADMIN');
  }
  if (group.adminOnlyMessages !== true) {
    problems.push('GROUP_NOT_ADMIN_ONLY');
  }
  return problems;
}

export function describeProblems(problems: GroupProblem[]): DescribedProblem[] {
  return problems.map((code) => ({ code, message: GROUP_PROBLEM_MESSAGES[code] }));
}
