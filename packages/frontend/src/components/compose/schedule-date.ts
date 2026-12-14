const MINUTE_MS = 60_000;
const MAX_AHEAD_MS = 30 * 24 * 60 * MINUTE_MS;
const FORMAT = /^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})$/;

export type ScheduleParse =
  | { readonly ok: true; readonly date: Date }
  | { readonly ok: false; readonly reason: "format" | "range" };

/** Lê "dd/mm/aaaa hh:mm" (horário local) e confere a janela do backend: de 1 minuto a 30 dias a partir de `now`. */
export function parseSchedule(raw: string, now: number = Date.now()): ScheduleParse {
  const match = FORMAT.exec(raw.trim());
  if (!match) {
    return { ok: false, reason: "format" };
  }
  const [day, month, year, hour, minute] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  // O Date "rola" datas impossíveis (31/02 vira março): se voltar diferente, a data não existe.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return { ok: false, reason: "format" };
  }
  const ahead = date.getTime() - now;
  if (ahead < MINUTE_MS || ahead > MAX_AHEAD_MS) {
    return { ok: false, reason: "range" };
  }
  return { ok: true, date };
}
