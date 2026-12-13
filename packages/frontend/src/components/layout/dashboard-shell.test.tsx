import { fireEvent, screen, within } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { DashboardShell } from "./dashboard-shell";

const push = jest.fn();

jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/auth/avatar-dropdown", () => ({ AvatarDropdown: () => null }));
jest.mock("@/components/home/language-switcher", () => ({
  LanguageSwitcher: () => <div data-testid="lang" />,
}));
jest.mock("@/components/home/theme-toggle-button", () => ({ ThemeToggleButton: () => null }));
jest.mock("./app-sidebar", () => ({ AppSidebar: () => null }));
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

const SEARCH_LABEL = "Buscar produtos, feedbacks...";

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

describe("DashboardShell: idioma", () => {
  it("oferece o seletor de idioma no cabeçalho", () => {
    renderShell(0);
    expect(screen.getByTestId("lang")).toBeInTheDocument();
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
    it("tem uma busca só abaixo de lg e outra só a partir de lg, ambas com o mesmo nome", () => {
      renderShell(0);

      const inputs = screen.getAllByLabelText(SEARCH_LABEL);
      expect(inputs).toHaveLength(2);
      inputs.forEach((input) => expect(input).toHaveAttribute("name", "search"));

      const forms = inputs.map((input) => input.closest("form")!);
      expect(forms.filter((f) => f.classList.contains("lg:hidden"))).toHaveLength(1);
      const wide = forms.filter((f) => f.classList.contains("lg:flex"));
      expect(wide).toHaveLength(1);
      expect(wide[0]).toHaveClass("hidden");
    });

    it("a lupa fica dentro da caixa de busca, centrada na vertical, nas duas versões", () => {
      renderShell(0);

      for (const input of screen.getAllByLabelText(SEARCH_LABEL)) {
        const box = input.parentElement!;
        expect(box).toHaveClass("relative", "w-full");
        const icon = box.querySelector("svg")!;
        expect(icon).toHaveClass(
          "absolute",
          "start-3",
          "top-1/2",
          "-translate-y-1/2",
          "pointer-events-none"
        );
        expect(icon).toHaveAttribute("aria-hidden", "true");
      }
    });

    it("as duas buscas navegam para /products?search=", () => {
      renderShell(0);

      screen.getAllByLabelText(SEARCH_LABEL).forEach((input, i) => {
        const term = `tênis ${i}`;
        fireEvent.change(input, { target: { value: term } });
        fireEvent.submit(input.closest("form")!);
        expect(push).toHaveBeenLastCalledWith(`/products?search=${encodeURIComponent(term)}`);
      });
      expect(push).toHaveBeenCalledTimes(2);
    });

    it("usa propriedades lógicas no ícone e no campo", () => {
      const { container } = renderShell(0);

      expect(container.querySelector(".start-3")).not.toBeNull();
      expect(container.querySelector(".left-3, .pl-10")).toBeNull();
      screen.getAllByLabelText(SEARCH_LABEL).forEach((i) => expect(i).toHaveClass("ps-10"));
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

    it("a barra superior não usa backdrop-blur e traz título, busca, tema e notificações", async () => {
      renderShell(0);
      const header = screen.getByRole("banner");
      expect(header.outerHTML).not.toContain("backdrop-blur");
      expect(within(header).getByRole("heading", { level: 1 })).toBeInTheDocument();
      expect(within(header).getAllByLabelText(SEARCH_LABEL)).toHaveLength(2);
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
