import { fireEvent, screen, within } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { DashboardShell } from "./dashboard-shell";

const push = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/dashboard",
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/auth/avatar-dropdown", () => ({ AvatarDropdown: () => null }));
jest.mock("./app-sidebar", () => ({ AppSidebar: () => null, navigation: [] }));
jest.mock("./mobile-dock", () => ({ MobileDock: () => <nav aria-label="Principal móvel" /> }));
jest.mock("@/lib/api", () => ({ __esModule: true, default: { get: jest.fn() } }));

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

const SEARCH_LABEL = "Buscar produtos";

function renderShell(unread: number, locale: "pt" | "en" = "pt") {
  (useAuth as jest.Mock).mockReturnValue({ user: { id: "1", name: "Ana" } });
  (api.get as jest.Mock).mockResolvedValue({ data: { count: unread } });
  return renderWithIntl(
    <DashboardShell title="Painel">
      <p>conteúdo</p>
    </DashboardShell>,
    locale
  );
}

describe("DashboardShell: cabeçalho", () => {
  it("idioma e tema saíram do cabeçalho (ficam no menu da conta)", () => {
    renderShell(0);
    const header = screen.getByRole("banner");
    expect(within(header).queryByRole("button", { name: /Idioma|Tema/ })).toBeNull();
  });

  it("botão do menu: 40 px, nome que diz o que faz, aria-expanded e atalho Ctrl/⌘+B", () => {
    renderShell(0);
    const button = screen.getByRole("button", { name: "Recolher menu" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-keyshortcuts", "Control+B Meta+B");
    expect(button).toHaveClass("h-10", "w-10", "pointer-coarse:h-11", "focus-visible:ring-2");

    fireEvent.click(button);
    const collapsed = screen.getByRole("button", { name: "Expandir menu" });
    expect(collapsed).toHaveAttribute("aria-expanded", "false");
  });

  it("em en o botão do menu vem do i18n", () => {
    renderShell(0, "en");
    expect(screen.getByRole("button", { name: "Collapse menu" })).toBeInTheDocument();
  });

  it("o cabeçalho fica fixo no topo com fundo sólido", () => {
    renderShell(0);
    expect(screen.getByRole("banner")).toHaveClass("sticky", "top-0", "bg-background");
  });
});

describe("DashboardShell", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("em en o skip link usa Nav.skipToContent e aponta para o main", () => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "1", name: "Ana" } });
    (api.get as jest.Mock).mockResolvedValue({ data: { count: 0 } });
    renderShell(0, "en");
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#conteudo-principal"
    );
  });

  describe("busca", () => {
    it("a partir de lg a busca fica no cabeçalho; abaixo, abre por um botão com aria-expanded", () => {
      renderShell(0);

      const inline = screen.getAllByLabelText(SEARCH_LABEL);
      expect(inline).toHaveLength(1);
      expect(inline[0].closest("div.hidden")).toHaveClass("lg:block");

      const toggle = screen.getByRole("button", { name: "Abrir busca" });
      expect(toggle).toHaveClass("lg:hidden");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      const row = document.getElementById(toggle.getAttribute("aria-controls")!)!;
      expect(row).not.toBeVisible();

      fireEvent.click(toggle);
      expect(screen.getByRole("button", { name: "Fechar busca" })).toHaveAttribute(
        "aria-expanded",
        "true"
      );
      expect(row).toBeVisible();
      const field = within(row).getByLabelText(SEARCH_LABEL);
      expect(field).toHaveFocus();

      // Esc fecha e devolve o foco ao botão.
      fireEvent.keyDown(field, { key: "Escape" });
      expect(screen.getByRole("button", { name: "Abrir busca" })).toHaveFocus();
      expect(row).not.toBeVisible();
    });

    it("a lupa fica dentro da caixa de busca, centrada na vertical", () => {
      renderShell(0);

      const input = screen.getByLabelText(SEARCH_LABEL);
      const box = input.closest("form")!;
      expect(box).toHaveClass("relative", "w-full");
      expect(box).toHaveAttribute("role", "search");
      const icon = box.querySelector("svg")!;
      expect(icon).toHaveClass(
        "absolute",
        "start-3",
        "top-1/2",
        "-translate-y-1/2",
        "pointer-events-none"
      );
      expect(icon).toHaveAttribute("aria-hidden", "true");
    });

    it("as duas buscas navegam para /products?search=", () => {
      renderShell(0);

      const wide = screen.getByLabelText(SEARCH_LABEL);
      fireEvent.change(wide, { target: { value: "tênis 0" } });
      fireEvent.submit(wide.closest("form")!);
      expect(push).toHaveBeenLastCalledWith(`/products?search=${encodeURIComponent("tênis 0")}`);

      fireEvent.click(screen.getByRole("button", { name: "Abrir busca" }));
      const narrow = screen.getAllByLabelText(SEARCH_LABEL)[1];
      fireEvent.change(narrow, { target: { value: "tênis 1" } });
      fireEvent.submit(narrow.closest("form")!);
      expect(push).toHaveBeenLastCalledWith(`/products?search=${encodeURIComponent("tênis 1")}`);
      expect(push).toHaveBeenCalledTimes(2);
      // Depois de buscar, a linha da busca no celular fecha.
      expect(screen.getByRole("button", { name: "Abrir busca" })).toHaveAttribute(
        "aria-expanded",
        "false"
      );
    });

    it("usa propriedades lógicas no ícone e no campo", () => {
      const { container } = renderShell(0);

      expect(container.querySelector(".start-3")).not.toBeNull();
      expect(container.querySelector(".left-3, .pl-10")).toBeNull();
      expect(screen.getByLabelText(SEARCH_LABEL)).toHaveClass("ps-10");
    });
  });

  describe("notificações", () => {
    it("sem não lidas: link para /notifications chamado só 'Notificações'", async () => {
      renderShell(0);
      await screen.findByRole("link", { name: "Notificações" });

      const link = screen.getByRole("link", { name: "Notificações" });
      expect(link).toHaveAttribute("href", "/notifications");
      expect(link.querySelector("[aria-hidden='true'].absolute")).toBeNull();
    });

    it("com N não lidas, o nome acessível carrega a contagem e o badge fica aria-hidden", async () => {
      renderShell(3);

      const link = await screen.findByRole("link", { name: "Notificações, 3 não lidas" });
      expect(link).toHaveAttribute("href", "/notifications");
      const badge = screen.getByText("3");
      expect(badge.closest("[aria-hidden='true']")).not.toBeNull();
    });

    it("acima de 9 o texto visual é 9+, mas o nome acessível tem o número real", async () => {
      renderShell(12);

      const link = await screen.findByRole("link", { name: "Notificações, 12 não lidas" });
      const badge = screen.getByText("9+");
      expect(link).toContainElement(badge);
      expect(badge.closest("[aria-hidden='true']")).not.toBeNull();
    });
  });

  describe("estrutura", () => {
    it("o skip link é o primeiro focável e leva ao único main#conteudo-principal", () => {
      const { container } = renderShell(0);

      const first = container.querySelector<HTMLElement>(
        "a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])"
      );
      expect(first).toHaveTextContent("Pular para o conteúdo principal");
      expect(first).toHaveAttribute("href", "#conteudo-principal");

      const mains = screen.getAllByRole("main");
      expect(mains).toHaveLength(1);
      expect(mains[0]).toHaveAttribute("id", "conteudo-principal");
      expect(mains[0]).toHaveAttribute("tabindex", "-1");
      expect(mains[0]).toHaveClass("focus:outline-none");
      expect(mains[0]).toHaveTextContent("conteúdo");
    });

    it("a barra superior não usa backdrop-blur e traz título, busca e notificações", async () => {
      renderShell(0);
      const header = screen.getByRole("banner");
      expect(header.outerHTML).not.toContain("backdrop-blur");
      expect(within(header).getByRole("heading", { level: 1 })).toBeInTheDocument();
      expect(within(header).getAllByLabelText(SEARCH_LABEL)).toHaveLength(1);
      expect(await within(header).findByRole("link", { name: "Notificações" })).toBeInTheDocument();
    });

    it("mostra o dock móvel na navegação padrão e não com sidebar custom", () => {
      renderShell(0);
      expect(screen.getByRole("navigation", { name: "Principal móvel" })).toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveClass("pb-24", "md:pb-gutter");

      (useAuth as jest.Mock).mockReturnValue({ user: { id: "1", name: "Ana" } });
      (api.get as jest.Mock).mockResolvedValue({ data: { count: 0 } });
      renderWithIntl(
        <DashboardShell title="Admin" sidebar={<aside>custom</aside>}>
          <p>x</p>
        </DashboardShell>,
        "pt"
      );
      expect(screen.getAllByRole("navigation", { name: "Principal móvel" })).toHaveLength(1);
    });

    it("mantém o título h1", () => {
      renderShell(0);
      expect(screen.getByRole("heading", { level: 1, name: "Painel" })).toBeInTheDocument();
    });
  });
});
