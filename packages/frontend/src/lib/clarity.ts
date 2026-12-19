/** ID do projeto no Microsoft Clarity (análise de usabilidade). Vazio = ferramenta desligada e sem aviso de cookies. */
export function getClarityProjectId(): string | null {
  const id = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID?.trim();
  // O ID do Clarity é curto e alfanumérico; qualquer outra coisa não vai para dentro de uma URL de script.
  return id && /^[a-z0-9]{4,20}$/i.test(id) ? id : null;
}

/** Rotas que nunca são gravadas: o admin e o staff mostram dados de outros clientes. */
export function isClarityExcludedPath(pathname: string | null): boolean {
  if (!pathname) {
    return false;
  }
  return /^\/(admin|staff)(\/|$)/.test(pathname);
}
