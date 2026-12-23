import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { QuickActions } from "./quick-actions";

describe("QuickActions", () => {
  it("leva aos 3 atalhos (compor fica no cabeçalho)", () => {
    renderWithIntl(<QuickActions />);

    const links = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/bots", "/affiliate-links", "/settings/billing"]);
    expect(screen.getByRole("navigation", { name: "Atalhos" })).toBeTruthy();
  });
});
