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

/** `*` casa qualquer sequência e `$` ancora o fim; o resto é literal (escapado, sem regex do site). */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path);
}

export function isAllowedByRobots(robotsTxt: string, path: string, agentToken: string): boolean {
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
