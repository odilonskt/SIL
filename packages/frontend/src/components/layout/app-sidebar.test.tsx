import { existsSync } from "node:fs";
import path from "node:path";

import { screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { SidebarProvider } from "@/components/ui/sidebar";
import { renderWithIntl } from "@/test-utils/intl";

import { AdminSidebar } from "./admin-sidebar";
import { AppSidebar, navigation } from "./app-sidebar";

jest.mock("next/navigation", () => ({ usePathname: jest.fn() }));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));

// jsdom não tem matchMedia, usado pelo useIsMobile do SidebarProvider.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
});

function setup(
  pathname: string,
  sidebar: React.ReactNode,
  locale: "pt" | "en" = "pt",
  role = "USER"
) {
  (usePathname as jest.Mock).mockReturnValue(pathname);
  (useAuth as jest.Mock).mockReturnValue({
    user: { name: "Ana Silva", email: "ana@exemplo.com", role },
  });
  return renderWithIntl(<SidebarProvider>{sidebar}</SidebarProvider>, locale);
}

describe("AppSidebar", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("envolve o menu em uma nav nomeada 'Principal'", () => {
    setup("/products", <AppSidebar />);

    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(within(nav).getAllByRole("link")).toHaveLength(12);
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
  });

  it("tem o item Compor apontando para /compose", () => {
    setup("/products", <AppSidebar />);

    expect(screen.getByRole("link", { name: "Compor" })).toHaveAttribute("href", "/compose");
  });

  it("tem o item Análises apontando para /analytics", () => {
    setup("/products", <AppSidebar />);

    expect(screen.getByRole("link", { name: "Análises" })).toHaveAttribute("href", "/analytics");
  });

  it("só o item ativo tem aria-current=page", () => {
    setup("/products", <AppSidebar />);

    const nav = screen.getByRole("navigation", { name: "Principal" });
    const active = within(nav).getByRole("link", { name: "Produtos" });
    expect(active).toHaveAttribute("aria-current", "page");
    within(nav)
      .getAllByRole("link")
      .filter((link) => link !== active)
      .forEach((link) => expect(link).not.toHaveAttribute("aria-current"));
  });
});

describe("AppSidebar por papel (#295)", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("USER não vê Usuários", () => {
    setup("/dashboard", <AppSidebar />, "pt", "USER");
    expect(screen.queryByRole("link", { name: "Usuários" })).toBeNull();
    expect(screen.getByRole("link", { name: "Relatórios" })).toBeInTheDocument();
  });

  it("ADMIN vê Usuários", () => {
    setup("/dashboard", <AppSidebar />, "pt", "ADMIN");
    expect(screen.getByRole("link", { name: "Usuários" })).toHaveAttribute("href", "/users");
  });
});

describe("AppSidebar agrupado", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("tem 5 grupos nomeados e rótulos de en vêm do i18n", () => {
    setup("/products", <AppSidebar />, "en");
    for (const name of ["Promote", "Find offers", "My operation", "Account", "Help"]) {
      expect(screen.getByRole("list", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Affiliate links" })).toBeInTheDocument();
  });

  it("todo href aponta para uma página existente em src/app", () => {
    const app = path.resolve(__dirname, "../../app");
    for (const { href } of navigation) {
      expect(existsSync(path.join(app, href, "page.tsx"))).toBe(true);
    }
  });
});

describe("SectionSidebar (primitiva compartilhada com admin e staff)", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("AdminSidebar continua renderizando e marca o item ativo", () => {
    setup("/admin/users", <AdminSidebar />);

    expect(screen.getByRole("link", { name: "Usuários" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Bots" })).not.toHaveAttribute("aria-current");
  });
});
