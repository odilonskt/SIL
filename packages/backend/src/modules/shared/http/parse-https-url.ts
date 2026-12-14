import { BadRequestException } from '@nestjs/common';

/**
 * URL de produto vinda do usuário: só https, sem credenciais embutidas e sem porta diferente da padrão.
 * A loja é conferida depois pelo host exato do provider; aqui só se fecha o que o host não cobre.
 */
export function parseHttpsUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new BadRequestException('URL do produto inválida');
  }
  if (url.protocol !== 'https:') {
    throw new BadRequestException('Use uma URL https:// do produto');
  }
  if (url.username || url.password) {
    throw new BadRequestException('A URL do produto não pode conter usuário ou senha');
  }
  // `url.port` vem vazio na porta padrão (443), mesmo quando escrita na URL.
  if (url.port) {
    throw new BadRequestException('A URL do produto não pode usar uma porta diferente da padrão');
  }
  return url;
}
