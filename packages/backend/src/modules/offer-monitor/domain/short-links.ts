/**
 * Encurtadores que aparecem em ofertas de grupo (Amazon, Shopee, Mercado Livre, AliExpress e genéricos). Um link
 * desses só serve para descobrir a loja: o resolvedor segue o redirect e PARA quando o destino é uma loja suportada,
 * sem baixar a página dela.
 */
const SHORT_LINK_HOSTS: ReadonlySet<string> = new Set([
  'amzn.to',
  'a.co',
  'amzn.com',
  'shope.ee',
  's.shopee.com.br',
  'shp.ee',
  'meli.la',
  's.click.aliexpress.com',
  'a.aliexpress.com',
  'bit.ly',
  'tinyurl.com',
  'cutt.ly',
  'is.gd',
]);

export function isShortLinkHost(hostname: string): boolean {
  return SHORT_LINK_HOSTS.has(hostname.toLowerCase());
}
