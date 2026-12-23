import { weekSeries } from "./clicks-week";

describe("weekSeries", () => {
  it("soma os canais por dia UTC, preenche dias vazios e descarta o 8º dia parcial", () => {
    const point = (day: string, clicks: number) => ({
      bucket: `${day}T00:00:00.000Z`,
      platform: null,
      clicks,
    });
    const week = weekSeries(
      [
        point("2026-03-03", 9),
        point("2026-03-04", 1),
        point("2026-03-10", 2),
        point("2026-03-10", 3),
      ],
      new Date("2026-03-10T23:30:00Z")
    );
    expect(week.map((d) => d.clicks)).toEqual([1, 0, 0, 0, 0, 0, 5]);
    expect(week[0].day).toBe("2026-03-04");
  });
});
