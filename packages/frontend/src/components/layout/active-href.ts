/** "page" na própria rota, "true" quando o item é o pai dela. */
export function ariaCurrent(
  pathname: string,
  href: string,
  active: string | undefined
): "page" | "true" | undefined {
  if (href !== active) {
    return undefined;
  }
  return pathname === href ? "page" : "true";
}

/** Item de menu da rota atual: o href mais longo que casa com o caminho em uma fronteira "/". */
export function activeHref(pathname: string, hrefs: readonly string[]): string | undefined {
  return hrefs
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}
