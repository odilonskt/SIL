/**
 * User-Agent de robôs/crawlers conhecidos (busca, monitoramento de link,
 * preview de chat, CLI/HTTP client). Classificação simples por substring —
 * suficiente pra excluir das contagens de clique "honestas" do usuário
 * (ver AnalyticsService) sem bloquear o clique em si (AffiliateLinksService
 * grava normalmente, só marca `isBot: true`).
 *
 * Função livre (não um service) de propósito: é pura, sem dependência de
 * Nest/Prisma, e reaproveitável por qualquer módulo que precise da mesma
 * classificação sem precisar injetar nada.
 */
const BOT_USER_AGENT_PATTERN =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|slackbot|curl|wget|python-requests|axios|headlesschrome|preview|monitor|pingdom|uptimerobot/i;

export function isBotUserAgent(userAgent?: string | null): boolean {
  return !!userAgent && BOT_USER_AGENT_PATTERN.test(userAgent);
}
