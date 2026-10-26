/**
 * Domínio puro (sem framework, sem Prisma): quem pode ler os logs de
 * disparo de automação através do bot. Mesma regra que os controllers REST
 * já aplicam via `@Roles('ADMIN', 'ANALYST')` em `admin/logs` — reafirmada
 * aqui como política de domínio porque o bot não passa pelo RolesGuard
 * (a identidade de quem fala com o bot vem do Discord, não de um JWT).
 */
const ROLES_ALLOWED_TO_READ_AUTOMATION_LOGS: readonly string[] = ['ADMIN', 'ANALYST'];

export function canReadAutomationLogsViaBot(role: string): boolean {
  return ROLES_ALLOWED_TO_READ_AUTOMATION_LOGS.includes(role);
}
