export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalSectionWithId extends LegalSection {
  id: string;
}

/** "3. Cadastro e conta" -> "cadastro-e-conta": sem número, acento ou pontuação. */
export function slugifyTitle(title: string): string {
  return title
    .replace(/^\s*\d+[.)]?\s*/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .split("-")
    .filter(Boolean)
    .join("-");
}

/** Ids estáveis (derivados do título, com sufixo só se repetir) para as âncoras do índice. */
export function withSectionIds(sections: LegalSection[]): LegalSectionWithId[] {
  const seen = new Map<string, number>();
  return sections.map((section) => {
    const base = slugifyTitle(section.title) || "secao";
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { ...section, id: count === 0 ? base : `${base}-${count + 1}` };
  });
}
