import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { PeriodFilter, parseDays } from "./period-filter";

describe("parseDays", () => {
  it.each([
    ["7", 7],
    ["30", 30],
    ["90", 90],
  ])("?days=%s vira %d", (raw, expected) => {
    expect(parseDays(raw)).toBe(expected);
  });

  it.each([null, "", "0", "15", "abc", "-7", "30.5"])("%j vira Tudo (sem filtro)", (raw) => {
    expect(parseDays(raw)).toBeUndefined();
  });
});

describe("PeriodFilter", () => {
  it("marca o período atual e avisa a escolha de cada opção", () => {
    const onChange = jest.fn();
    renderWithIntl(<PeriodFilter value={30} onChange={onChange} />);

    expect(screen.getByRole("button", { name: "30 dias" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Tudo" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "7 dias" }));
    expect(onChange).toHaveBeenLastCalledWith(7);
    fireEvent.click(screen.getByRole("button", { name: "90 dias" }));
    expect(onChange).toHaveBeenLastCalledWith(90);
    fireEvent.click(screen.getByRole("button", { name: "Tudo" }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});
