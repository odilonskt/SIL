import { render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { SidebarProvider } from "@/components/ui/sidebar";

import { AdminSidebar } from "./admin-sidebar";
import { AppSidebar } from "./app-sidebar";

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

function setup(pathname: string, sidebar: React.ReactNode) {
  (usePathname as jest.Mock).mockReturnValue(pathname);
  (useAuth as jest.Mock).mockReturnValue({ user: { name: "Ana Silva", email: "ana@exemplo.com" } });
  return render(<SidebarProvider>{sidebar}</SidebarProvider>);
}

describe("AppSidebar", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("envolve o menu em uma nav nomeada 'Principal'", () => {
    setup("/products", <AppSidebar />);

    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(within(nav).getAllByRole("link")).toHaveLength(10);
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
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
