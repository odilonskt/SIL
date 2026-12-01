/**
 * Regra do produto: só se divulga em grupo onde o número é administrador E só administradores falam.
 *
 * Com o Baileys o sistema LÊ os dois fatos no próprio WhatsApp (lista de participantes e configuração
 * "somente admins"), então a conferência não depende mais de o cliente declarar. Se o número sair do grupo ou
 * perder o admin, a reverificação acusa.
 */
import { ZapiGroup } from './zapi.types';

export type GroupProblem = 'GROUP_NOT_FOUND' | 'BOT_NOT_ADMIN' | 'GROUP_NOT_ADMIN_ONLY';

export const GROUP_PROBLEM_MESSAGES: Readonly<Record<GroupProblem, string>> = {
  GROUP_NOT_FOUND:
    'Este grupo não está entre os grupos do número conectado. Confirme que o número entrou no grupo',
  BOT_NOT_ADMIN:
    'O número conectado não é administrador deste grupo. Peça a um administrador para promovê-lo',
  GROUP_NOT_ADMIN_ONLY:
    'Qualquer membro pode enviar mensagens neste grupo. Nas configurações do grupo, deixe que apenas administradores enviem',
};

export function findGroupProblems(
  group: Pick<ZapiGroup, 'botIsAdmin' | 'adminOnlyMessages'>,
): GroupProblem[] {
  const problems: GroupProblem[] = [];
  if (group.botIsAdmin !== true) {
    problems.push('BOT_NOT_ADMIN');
  }
  if (group.adminOnlyMessages !== true) {
    problems.push('GROUP_NOT_ADMIN_ONLY');
  }
  return problems;
}

export function describeGroupProblems(problems: GroupProblem[]) {
  return problems.map((code) => ({ code, message: GROUP_PROBLEM_MESSAGES[code] }));
}

/** O id guardado pode ser só a parte numérica; o WhatsApp devolve o JID inteiro. */
export const sameGroup = (a: string, b: string) =>
  a.replace(/@g\.us$/, '') === b.replace(/@g\.us$/, '');
