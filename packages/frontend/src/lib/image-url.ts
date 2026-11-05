/** Só `https:` vira `src` de imagem; qualquer outra coisa (http, data:, javascript:, relativa) é descartada. */
export function safeImageUrl(url: string | null | undefined): string | undefined {
  if (!url) {
    return undefined;
  }
  try {
    return new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}
