/**
 * `robots.txt` (RFC 9309), só o que o scanner precisa: o grupo mais específico para o nosso `User-Agent` (ou `*`),
 * regras `Allow`/`Disallow` com `*` e `$`, e a regra mais longa vence (empate favorece `Allow`). Pura. O scanner só
 * lê a página se esta função permitir.
 */
interface Rule {
  allow: boolean;
  pattern: string;
}

interface Group {
  agents: string[];
  rules: Rule[];
}

function parseGroups(robotsTxt: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const separator = line.indexOf(':');
    if (separator === -1) {
      continue;
    }
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === 'user-agent') {
      if (current === null || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (current !== null && (field === 'allow' || field === 'disallow')) {
      current.rules.push({ allow: field === 'allow', pattern: value });
    }
  }
  return groups;
}

/** Teto de caminho+query lido (acima dele não se lê, não se permite) e de custo por regra: ver `matches`. */
const MAX_PATH_CHARS = 2048;
const MAX_STARS_PER_RULE = 5;
const MAX_PATTERN_CHARS = 512;

/**
 * `*` casa qualquer sequência e `$` ancora o fim; o resto é literal. Sem regex (o padrão vem do site): cada trecho entre
 * `*` é procurado em ordem com `indexOf`, então o custo é linear no caminho. Regra com mais de 5 `*` ou mais de 512
 * caracteres é IGNORADA (tratada como não casando), para não dar a um robots.txt hostil custo ilimitado.
 */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const parts = body.split('*');
  if (parts.length - 1 > MAX_STARS_PER_RULE || pattern.length > MAX_PATTERN_CHARS) {
    return false;
  }
  if (!path.startsWith(parts[0])) {
    return false;
  }
  let pos = parts[0].length;
  if (parts.length === 1) {
    return !anchored || path.length === pos;
  }
  const last = parts[parts.length - 1];
  for (const part of parts.slice(1, -1)) {
    const found = path.indexOf(part, pos);
    if (found === -1) {
      return false;
    }
    pos = found + part.length;
  }
  if (anchored) {
    return path.length - last.length >= pos && path.endsWith(last);
  }
  return path.indexOf(last, pos) !== -1;
}

export function isAllowedByRobots(robotsTxt: string, path: string, agentToken: string): boolean {
  if (path.length > MAX_PATH_CHARS) {
    return false;
  }
  const groups = parseGroups(robotsTxt);
  const token = agentToken.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && token.includes(a)));
  const chosen = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes('*'));
  const rules = chosen.flatMap((g) => g.rules).filter((r) => r.pattern !== '');
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) {
      continue;
    }
    const longer = best === null || rule.pattern.length > best.pattern.length;
    const tieFavoursAllow =
      best !== null && rule.pattern.length === best.pattern.length && rule.allow;
    if (longer || tieFavoursAllow) {
      best = rule;
    }
  }
  return best === null ? true : best.allow;
}
