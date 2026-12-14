import { chatSourceSchema, type ChatSource } from '../contract';

/** Teto de fontes por resposta: o mesmo de `chatMessageSchema.sources` (BR-CHAT-015). */
export const MAX_CHAT_SOURCES = 20;

/**
 * Fontes de uma execução, coletadas pelo servidor das ferramentas (nunca do texto do modelo). Cada uma é validada
 * contra o contrato; se só o extra (imagem, preço, loja) é inválido, fica a fonte básica. Duplicata (mesmo tipo e id)
 * e o que passar de 20 são descartados.
 */
export class ChatSourceCollector {
  private readonly sources = new Map<string, ChatSource>();

  add(candidates: readonly unknown[]): void {
    for (const candidate of candidates) {
      if (this.sources.size >= MAX_CHAT_SOURCES) return;
      const source = normalizeSource(candidate);
      if (!source) continue;
      const key = `${source.kind}:${source.id}`;
      if (!this.sources.has(key)) this.sources.set(key, source);
    }
  }

  list(): ChatSource[] {
    return [...this.sources.values()];
  }
}

function normalizeSource(candidate: unknown): ChatSource | undefined {
  const full = chatSourceSchema.safeParse(candidate);
  if (full.success) return full.data;
  if (typeof candidate !== 'object' || candidate === null) return undefined;
  const { kind, id, label } = candidate as Record<string, unknown>;
  const basic = chatSourceSchema.safeParse({ kind, id, label });
  return basic.success ? basic.data : undefined;
}
