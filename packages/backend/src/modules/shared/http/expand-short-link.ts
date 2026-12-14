import { BadRequestException } from '@nestjs/common';
import { assertSafeEgressUrl } from './egress-guard';
import { fetchWithTimeout } from './fetch-with-timeout';

/**
 * Encurtadores de compartilhamento das lojas (o que o usuário copia no app). Só estes hosts, exatos, são abertos
 * pelo backend; o destino do redirect NUNCA é buscado, só lido do cabeçalho `Location`, então um redirect
 * malicioso não leva o servidor a nenhum outro host (SSRF). NÃO VERIFICADO na doc oficial de cada loja: lista
 * pelo uso comum; confirme ao acrescentar um host.
 */
export const SHORT_LINK_HOSTS: readonly string[] = [
  'amzn.to',
  'a.co',
  'amzn.eu',
  'shope.ee',
  's.shopee.com.br',
  'meli.la',
  'a.aliexpress.com',
  's.click.aliexpress.com',
];

const MAX_HOPS = 3;
const CANT_OPEN = 'Não foi possível abrir o link encurtado. Cole o link completo do produto';

/**
 * Devolve a URL do produto: se `url` é um encurtador conhecido, segue os redirects (no máximo 3, só entre
 * encurtadores) e devolve o primeiro destino que não é encurtador, sem acessá-lo. Qualquer outra URL volta igual.
 * O destino ainda passa pela checagem de loja do registry (host exato do provider) quem chama.
 */
export async function expandShortLink(url: URL): Promise<URL> {
  let current = url;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!SHORT_LINK_HOSTS.includes(current.hostname.toLowerCase())) {
      return current;
    }
    if (hop === MAX_HOPS) {
      break;
    }
    // Só https, porta padrão e host da lista: sem DNS próprio, sem rede interna.
    await assertSafeEgressUrl(current.toString(), { allowedHosts: SHORT_LINK_HOSTS }).catch(() => {
      throw new BadRequestException(CANT_OPEN);
    });
    const response = await fetchWithTimeout(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      // Host vindo do usuário (lista exata): transporte que valida o IP na conexão e nunca segue redirect (#808).
      egress: 'public-only',
    }).catch(() => {
      throw new BadRequestException(CANT_OPEN);
    });
    void response.body?.cancel().catch(() => undefined);

    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) {
      throw new BadRequestException(CANT_OPEN);
    }
    try {
      current = new URL(location, current);
    } catch {
      throw new BadRequestException(CANT_OPEN);
    }
    // Alguns encurtadores (amzn.to, a.co) respondem com http://; o destino não é acessado aqui,
    // então subir para https é seguro e o provider da loja confere o host depois.
    if (current.protocol === 'http:') {
      current.protocol = 'https:';
    }
    if (current.protocol !== 'https:' || current.username || current.password || current.port) {
      throw new BadRequestException(CANT_OPEN);
    }
  }
  throw new BadRequestException(CANT_OPEN);
}
