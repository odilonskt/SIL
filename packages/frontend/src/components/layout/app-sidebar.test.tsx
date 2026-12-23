import { existsSync } from "node:fs";
import path from "node:path";

import { screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { SidebarProvider } from "@/components/ui/sidebar";
import { renderWithIntl } from "@/test-utils/intl";

import { AdminSidebar } from "./admin-sidebar";
import { AppSidebar, navigation } from "./app-sidebar";

jest.mock("next/navigation", () => ({
  usePathname: jest.fn(),
  useRouter: () => ({ refresh: jest.fn(), push: jest.fn() }),
}));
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
    expect(within(nav).getAllByRole("link")).toHaveLength(17);
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
  });

  it("tem o item Compor apontando para /compose", () => {
    setup("/products", <AppSidebar />);

    expect(screen.getByRole("link", { name: "Compor" })).toHaveAttribute("href", "/compose");
  });

  it("tem o item Monitor de ofertas apontando para /monitor", () => {
    setup("/products", <AppSidebar />);

    expect(screen.getByRole("link", { name: "Monitor de ofertas" })).toHaveAttribute(
      "href",
      "/monitor"
    );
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

describe("AppSidebar em sub-rotas", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it.each([
    ["/bots/whatsapp/1", "Bots", "true"],
    ["/settings/billing", "Configurações", "true"],
    ["/dashboard/coupons", "Cupons", "page"],
    ["/docs/tutorial", "Tutorial", "page"],
    ["/affiliations", "Minhas afiliações", "page"],
  ])("%s marca só %s (aria-current=%s)", (pathname, name, current) => {
    setup(pathname, <AppSidebar />);

    const nav = screen.getByRole("navigation", { name: "Principal" });
    const marked = within(nav)
      .getAllByRole("link")
      .filter((link) => link.hasAttribute("aria-current"));
    expect(marked).toEqual([within(nav).getByRole("link", { name })]);
    expect(marked[0]).toHaveAttribute("aria-current", current);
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

  it("tem 7 grupos nomeados, na ordem de uso, e rótulos de en vêm do i18n", () => {
    setup("/products", <AppSidebar />, "en");
    const names = ["Start", "Find offers", "Promote", "Automate", "Results", "Account", "Help"];
    const labels = [...document.querySelectorAll('[id^="nav-group-"]')].map((el) => el.textContent);
    expect(labels).toEqual(names);
    for (const name of names) {
      expect(screen.getByRole("list", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Affiliate links" })).toBeInTheDocument();
  });

  it("o primeiro item é o Painel e a Ajuda leva ao tutorial, à documentação e ao suporte", () => {
    expect(navigation[0]).toMatchObject({ key: "dashboard", href: "/dashboard" });
    const help = navigation.slice(-3).map(({ key, href }) => [key, href]);
    expect(help).toEqual([
      ["tutorial", "/docs/tutorial"],
      ["docs", "/docs"],
      ["support", "/support"],
    ]);
  });

  it("todo href aponta para uma página existente em src/app (ou para uma página da documentação)", () => {
    const app = path.resolve(__dirname, "../../app");
    const docs = path.resolve(__dirname, "../../../content/docs");
    for (const { href } of navigation) {
      if (href === "/docs" || href.startsWith("/docs/")) {
        const slug = href.replace(/^\/docs\/?/, "") || "index";
        expect(existsSync(path.join(docs, `${slug}.mdx`))).toBe(true);
      } else {
        expect(existsSync(path.join(app, href, "page.tsx"))).toBe(true);
      }
    }
  });
});

describe("AppSidebar no celular", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("o rodapé traz idioma e tema só abaixo de sm (no cabeçalho eles somem para o título caber)", () => {
    setup("/dashboard", <AppSidebar />);
    const language = screen.getByRole("button", { name: /Idioma/ });
    expect(language.closest("div.sm\\:hidden")).not.toBeNull();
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

  it("em sub-rota marca o pai mais próximo, não a Visão geral", () => {
    setup("/admin/users/42", <AdminSidebar />);

    expect(screen.getByRole("link", { name: "Usuários" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Visão geral" })).not.toHaveAttribute("aria-current");
  });
});
