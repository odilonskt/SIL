/** Mock de next-intl para testes: resolve as chaves em messages/pt.json (com {var}). */
import pt from "../../messages/pt.json";

function lookup(namespace: string, key: string): string {
  const found = `${namespace}.${key}`
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], pt);
  return typeof found === "string" ? found : `${namespace}.${key}`;
}

/** Plural ICU simples ({n, plural, one {..} other {..}}) com as regras do pt. */
function plural(message: string, values?: Record<string, unknown>): string {
  const m = /^\{(\w+), plural, (.*)\}$/.exec(message);
  if (!m) {
    return message;
  }
  const n = Number(values?.[m[1]]);
  const branches = Object.fromEntries(
    [...m[2].matchAll(/\b(\w+) \{([^}]*)\}/g)].map((b) => [b[1], b[2]])
  );
  const form = new Intl.PluralRules("pt").select(n);
  return (branches[form] ?? branches.other).replace("#", String(n));
}

export const intlMock = {
  useLocale: () => "pt",
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) =>
    plural(lookup(namespace, key), values).replace(/\{(\w+)\}/g, (m, k: string) =>
      values && k in values ? String(values[k]) : m
    ),
};
