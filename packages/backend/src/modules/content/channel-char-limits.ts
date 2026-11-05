import { SocialPlatform } from '../../../generated/prisma/client';

/**
 * Limite de caracteres do CORPO da publicação por canal (design.md D3 da
 * change `validar-templates-de-conteudo`). Construída do zero: nenhum
 * publisher em `automation/publishers/` tinha limite de corpo antes desta
 * change (só `NOTION_TITLE_MAX_LENGTH`/`WECHAT_TITLE_MAX_LENGTH`, que são
 * limite de TÍTULO).
 *
 * Valores vêm do limite documentado publicamente de cada API; quando a
 * plataforma não documenta um teto fixo pro tipo de conteúdo que publicamos,
 * o valor é uma aproximação conservadora (marcado abaixo).
 *
 * Único lugar que define isso — reaproveitado por `POST /content-templates/preview`
 * e, depois, pela change `gerar-copy-ia-por-canal-e-idioma` (nunca duplicar
 * esta tabela em outro módulo).
 */
export const CHANNEL_CHAR_LIMITS: Record<SocialPlatform, number> = {
  X: 280, // limite real da API
  TELEGRAM: 4096, // sendMessage/caption
  WHATSAPP: 4096, // Cloud API
  INSTAGRAM: 2200, // legenda
  DISCORD: 4096, // embed.description (payload atual usa embed)
  LINE: 5000, // mensagem de texto
  WECHAT: 2000, // corpo do artigo (aproximação; título já tem teto próprio)
  WEIBO: 2000, // aproximação — limite varia por tipo de conta
  VK: 4096, // post de wall
  TIKTOK_SHOP: 2200, // descrição de produto, aproximação
  POSTIZ: 2200, // agregador — usa o menor teto comum entre canais
  SAAS_FEED: 4096, // feed interno, sem limite externo real; teto alto de segurança
  NOTION: 2000, // corpo de página, aproximação
};

export function getChannelCharLimit(platform: SocialPlatform): number {
  return CHANNEL_CHAR_LIMITS[platform];
}
