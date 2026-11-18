import { ZapiGroupMetadata } from './zapi.types';

export type GroupProblem = 'BOT_NOT_IN_GROUP' | 'BOT_NOT_ADMIN' | 'GROUP_NOT_ADMIN_ONLY';

export const GROUP_PROBLEM_MESSAGES: Readonly<Record<GroupProblem, string>> = {
  BOT_NOT_IN_GROUP: 'O número conectado à instância não está neste grupo',
  BOT_NOT_ADMIN: 'O número conectado à instância precisa ser administrador do grupo',
  GROUP_NOT_ADMIN_ONLY:
    'O grupo precisa estar configurado para que apenas administradores enviem mensagens',
};

/**
 * Regra do produto: só se divulga em grupo onde o bot é administrador E só administradores falam.
 * Devolve os problemas encontrados; lista vazia = grupo aprovado. Mude a regra só aqui.
 */
export function findGroupProblems(metadata: ZapiGroupMetadata, botPhone: string): GroupProblem[] {
  const bot = metadata.participants.find((p) => p.phone !== '' && p.phone === botPhone);
  if (!bot) {
    return ['BOT_NOT_IN_GROUP'];
  }
  const problems: GroupProblem[] = [];
  if (!bot.isAdmin && !bot.isSuperAdmin) {
    problems.push('BOT_NOT_ADMIN');
  }
  if (!metadata.adminOnlyMessage) {
    problems.push('GROUP_NOT_ADMIN_ONLY');
  }
  return problems;
}

export function describeProblems(problems: GroupProblem[]) {
  return problems.map((code) => ({ code, message: GROUP_PROBLEM_MESSAGES[code] }));
}
