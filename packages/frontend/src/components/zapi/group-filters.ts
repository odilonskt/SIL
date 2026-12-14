import type { ZapiGroupItem } from "./zapi-types";

export type GroupFilter = "all" | "ready" | "connected" | "blocked";

export const GROUP_FILTERS: readonly { key: GroupFilter; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "ready", label: "Prontos para conectar" },
  { key: "connected", label: "Já conectados" },
  { key: "blocked", label: "Com pendência" },
];

const isReady = (g: ZapiGroupItem) => g.eligible && !g.alreadyConnected;
const isBlocked = (g: ZapiGroupItem) => !g.eligible && !g.alreadyConnected;

const MATCH: Record<GroupFilter, (g: ZapiGroupItem) => boolean> = {
  all: () => true,
  ready: isReady,
  connected: (g) => g.alreadyConnected,
  blocked: isBlocked,
};

export function countGroups(groups: readonly ZapiGroupItem[]): Record<GroupFilter, number> {
  return {
    all: groups.length,
    ready: groups.filter(isReady).length,
    connected: groups.filter(MATCH.connected).length,
    blocked: groups.filter(isBlocked).length,
  };
}

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Filtra por situação e por nome (sem acento, sem caixa). Prontos primeiro, depois pendentes, depois conectados. */
export function filterGroups(
  groups: readonly ZapiGroupItem[],
  filter: GroupFilter,
  query: string
): ZapiGroupItem[] {
  const needle = normalize(query.trim());
  const rank = (g: ZapiGroupItem) => {
    if (isReady(g)) {
      return 0;
    }
    return isBlocked(g) ? 1 : 2;
  };
  return groups
    .filter((g) => MATCH[filter](g) && (!needle || normalize(g.name).includes(needle)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "pt-BR"));
}
