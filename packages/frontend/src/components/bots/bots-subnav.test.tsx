import { render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";

import { BotsSubNav } from "./bots-subnav";

jest.mock("next/navigation", () => ({ usePathname: jest.fn() }));

describe("BotsSubNav", () => {
  it("marca só o canal da página atual e dá link para os outros", () => {
    jest.mocked(usePathname).mockReturnValue("/bots/telegram");
    render(<BotsSubNav />);

    expect(screen.getByRole("link", { name: "Telegram" }).getAttribute("aria-current")).toBe(
      "page"
    );
    expect(screen.getByRole("link", { name: "Discord" }).getAttribute("href")).toBe(
      "/bots/discord"
    );
    expect(
      screen.getByRole("link", { name: "Todos os bots" }).getAttribute("aria-current")
    ).toBeNull();
  });

  it("a página de um grupo conta como WhatsApp em grupos", () => {
    jest.mocked(usePathname).mockReturnValue("/bots/whatsapp/abc");
    render(<BotsSubNav />);

    expect(
      screen.getByRole("link", { name: "WhatsApp em grupos" }).getAttribute("aria-current")
    ).toBe("page");
  });

  it("na raiz só 'Todos os bots' fica marcado", () => {
    jest.mocked(usePathname).mockReturnValue("/bots");
    render(<BotsSubNav />);

    expect(screen.getByRole("link", { name: "Todos os bots" }).getAttribute("aria-current")).toBe(
      "page"
    );
    expect(screen.getByRole("link", { name: "Telegram" }).getAttribute("aria-current")).toBeNull();
  });
});
