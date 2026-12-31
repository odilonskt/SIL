const FALLBACK = "/dashboard";

/** Só caminho interno com um único `/` (recusa `//x`, barra invertida, controles e `%0d`/`%0a`/`%5c`). */
export function safeRedirect(path: string | null | undefined): string {
  // eslint-disable-next-line no-control-regex
  if (!path || !/^\/(?![/\\])/.test(path) || /[\x00-\x1f\\]|%0[da]|%5c/i.test(path)) {
    return FALLBACK;
  }
  return path;
}

/** URL de provedor externo (OAuth, checkout): só `https:`; recusado vira o caminho padrão. */
export function safeExternalRedirect(url: string | null | undefined): string {
  try {
    return url && new URL(url).protocol === "https:" ? url : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

/** Destinos do Checkout Pro (produção e teste) para uma conta brasileira. */
const CHECKOUT_HOSTS = ["www.mercadopago.com.br", "sandbox.mercadopago.com.br"] as const;

/** URL de checkout devolvida pela API: só o Mercado Pago; qualquer outra vira `null`. */
export function safeCheckoutUrl(url: string | null | undefined): string | null {
  return safeHttpsUrl(url, CHECKOUT_HOSTS);
}

/** href vindo da API: só `https:` (e, se `hosts` for dado, só esses hosts); inválido vira `null` e o link não é renderizado. */
export function safeHttpsUrl(
  url: string | null | undefined,
  hosts?: readonly string[]
): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" && (!hosts || hosts.includes(u.hostname)) ? url! : null;
  } catch {
    return null;
  }
}
