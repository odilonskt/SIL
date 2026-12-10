import { parseSchedule } from "./schedule-date";

const NOW = new Date(2026, 11, 9, 12, 0).getTime();

describe("parseSchedule", () => {
  it("aceita dd/mm/aaaa hh:mm dentro da janela", () => {
    expect(parseSchedule("10/12/2026 09:30", NOW)).toEqual({
      ok: true,
      date: new Date(2026, 11, 10, 9, 30),
    });
  });

  it.each(["2026-12-10 09:30", "10/12/26 09:30", "31/02/2026 10:00", "10/12/2026 25:00", ""])(
    "recusa formato inválido: %p",
    (raw) => {
      expect(parseSchedule(raw, NOW)).toEqual({ ok: false, reason: "format" });
    }
  );

  it("recusa menos de 1 minuto e mais de 30 dias", () => {
    expect(parseSchedule("09/12/2026 12:00", NOW)).toEqual({ ok: false, reason: "range" });
    expect(parseSchedule("09/12/2026 11:00", NOW)).toEqual({ ok: false, reason: "range" });
    expect(parseSchedule("09/01/2027 12:01", NOW)).toEqual({ ok: false, reason: "range" });
    expect(parseSchedule("08/01/2027 12:00", NOW).ok).toBe(true);
  });
});
