import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { QuickActions } from "./quick-actions";

describe("QuickActions", () => {
  it("leva às 4 tarefas mais comuns", () => {
    renderWithIntl(<QuickActions />);

    const links = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/bots", "/affiliate-links", "/compose", "/settings/billing"]);
    expect(screen.getByRole("navigation", { name: "Atalhos" })).toBeTruthy();
  });
});
