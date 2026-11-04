import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { MobileDock } from "./mobile-dock";

const setOpenMobile = jest.fn();

jest.mock("next/navigation", () => ({ usePathname: () => "/products" }));
jest.mock("@/components/ui/sidebar", () => ({ useSidebar: () => ({ setOpenMobile }) }));
jest.mock("./app-sidebar", () => ({
  navigation: [
    { key: "dashboard", href: "/dashboard", icon: () => null },
    { key: "products", href: "/products", icon: () => null },
    { key: "affiliateLinks", href: "/affiliate-links", icon: () => null },
    { key: "automations", href: "/automations", icon: () => null },
    { key: "feedback", href: "/feedback", icon: () => null },
  ],
}));

describe("MobileDock", () => {
  it("mostra só os 4 primeiros links, com aria-current na rota ativa", () => {
    renderWithIntl(<MobileDock />);

    expect(screen.getByRole("navigation", { name: "Principal móvel" })).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.getByRole("link", { name: "Automações" })).toHaveAttribute(
      "href",
      "/automations"
    );
    expect(screen.queryByRole("link", { name: "Feedback" })).toBeNull();
    expect(screen.getByRole("link", { name: "Produtos" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Painel" })).not.toHaveAttribute("aria-current");
  });

  it("'Mais' abre a sidebar móvel", () => {
    renderWithIntl(<MobileDock />);
    fireEvent.click(screen.getByRole("button", { name: "Mais" }));
    expect(setOpenMobile).toHaveBeenCalledWith(true);
  });
});
