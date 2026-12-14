import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/**
 * Barreira contra SSRF (#28) para URLs que o usuário controla (webhook do Discord, Postiz self-hosted, imagem do
 * Weibo): só `https`, sem credencial na URL e, fora de uma lista de hosts oficiais, nenhum endereço resolvido pode
 * cair em rede privada, loopback, link-local (inclui o metadata da nuvem, 169.254.169.254) ou faixa reservada.
 * Quem chama usa `redirect: 'manual'`, senão um 3xx levaria a requisição para dentro da rede.
 *
 * Rebinding (#808): `assertSafeEgressUrl` é só uma checagem antecipada (ex.: ao salvar a fonte). Quem de fato busca
 * a URL usa `fetchWithTimeout(..., { egress: 'public-only' })`, cujo `safe-fetch.ts` valida o IP no `lookup` da
 * própria conexão: o IP que passou na validação é o IP em que o socket conecta.
 */
export class EgressBlockedError extends Error {
  constructor(reason: string) {
    super(`Destino de saída recusado: ${reason}`);
    this.name = 'EgressBlockedError';
  }
}

const BLOCKED = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  BLOCKED.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001::', 32], // Teredo
  ['2001:db8::', 32],
  ['2002::', 16], // 6to4
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  BLOCKED.addSubnet(net, prefix, 'ipv6');
}

export function isBlockedAddress(address: string): boolean {
  return BLOCKED.check(address, address.includes(':') ? 'ipv6' : 'ipv4');
}

/** Ponto de troca para os testes (sem DNS real). */
export const egressDns = {
  lookup: async (host: string): Promise<{ address: string; family?: number }[]> =>
    lookup(host, { all: true, verbatim: true }),
};

export interface EgressOptions {
  /** Hosts oficiais aceitos (comparação exata, sem subdomínio). Sem lista, vale qualquer host público. */
  allowedHosts?: readonly string[];
}

/** Parte síncrona da barreira: URL válida, só `https` e sem credencial embutida. */
export function parseHttpsUrl(raw: string | URL): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new EgressBlockedError('URL inválida');
  }
  if (url.protocol !== 'https:') {
    throw new EgressBlockedError('só https');
  }
  if (url.username || url.password) {
    throw new EgressBlockedError('credencial embutida na URL');
  }
  return url;
}

export async function assertSafeEgressUrl(raw: string, options: EgressOptions = {}): Promise<URL> {
  const url = parseHttpsUrl(raw);
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();

  if (options.allowedHosts) {
    // Host oficial: o DNS dele não é do usuário, então basta o nome e a porta padrão.
    if (!options.allowedHosts.includes(host) || url.port !== '') {
      throw new EgressBlockedError('host fora da lista do canal');
    }
    return url;
  }

  let addresses: { address: string }[];
  try {
    addresses = isIP(host) ? [{ address: host }] : await egressDns.lookup(host);
  } catch {
    throw new EgressBlockedError('host não resolve');
  }
  if (addresses.length === 0 || addresses.some((a) => isBlockedAddress(a.address))) {
    throw new EgressBlockedError('endereço privado ou reservado');
  }
  return url;
}

/** Hosts oficiais dos webhooks do Discord (#28, #97). */
export const DISCORD_WEBHOOK_HOSTS: readonly string[] = ['discord.com', 'discordapp.com'];

/** Webhook do Discord aceitável: `https`, host oficial, porta padrão, sem credencial e caminho `/api/webhooks/`. */
export function isDiscordWebhookUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') {
    return false;
  }
  try {
    const url = new URL(raw);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.port === '' &&
      DISCORD_WEBHOOK_HOSTS.includes(url.hostname.toLowerCase()) &&
      url.pathname.startsWith('/api/webhooks/')
    );
  } catch {
    return false;
  }
}
