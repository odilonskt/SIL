import { fireEvent, screen, within } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { AvatarDropdown } from "./avatar-dropdown";

let mockPathname = "/dashboard";
const mockLogout = jest.fn();
let mockUser: Record<string, unknown> | null = null;

jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ refresh: jest.fn() }),
}));
const mockSetTheme = jest.fn();
jest.mock("next-themes", () => ({ useTheme: () => ({ theme: "dark", setTheme: mockSetTheme }) }));
jest.mock("./auth-provider", () => ({
  useAuth: () => ({ user: mockUser, logout: mockLogout }),
}));

const asUser = (role: string) => {
  mockUser = { id: "u1", name: "Ana Souza", email: "ana@example.com", role, profile: null };
};

// Radix abre o menu pelo teclado no jsdom (o clique depende de pointer events).
const openMenu = () => {
  const trigger = screen.getByRole("button", { name: /Menu da conta$/ });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return screen.getByRole("menu");
};

beforeEach(() => {
  mockPathname = "/dashboard";
  mockLogout.mockReset();
  asUser("USER");
});

describe("AvatarDropdown", () => {
  it("o gatilho tem nome acessível e anel de foco visível", () => {
    renderWithIntl(<AvatarDropdown />);
    const trigger = screen.getByRole("button", { name: /Menu da conta$/ });
    expect(trigger).toHaveClass("focus-visible:ring-2", "rounded-full");
    expect(trigger).not.toHaveClass("focus:outline-none");
  });

  it("abre um painel com nome, e-mail, papel por extenso e links reais", () => {
    renderWithIntl(<AvatarDropdown />);
    const menu = openMenu();

    expect(within(menu).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(menu).getByText("ana@example.com")).toBeInTheDocument();
    expect(within(menu).getByText("Usuário")).toBeInTheDocument();
    expect(menu).toHaveClass("bg-popover", "border", "shadow-md");

    const hrefs = within(menu)
      .getAllByRole("menuitem")
      .map((item) => item.getAttribute("href"));
    expect(hrefs).toEqual([
      "/profile",
      "/notifications",
      "/settings",
      "/settings/billing",
      null, // Idioma (submenu)
      null, // Tema (submenu)
      "/support",
      null, // Sair
    ]);
    expect(within(menu).getByRole("menuitem", { name: "Meu perfil" })).toHaveAttribute(
      "href",
      "/profile"
    );
    expect(within(menu).queryByRole("menuitem", { name: "Painel admin" })).not.toBeInTheDocument();
  });

  it("ADMIN: atalho para o painel admin; dentro do admin, para voltar ao painel", () => {
    asUser("ADMIN");
    const { unmount } = renderWithIntl(<AvatarDropdown />);
    expect(within(openMenu()).getByRole("menuitem", { name: "Painel admin" })).toHaveAttribute(
      "href",
      "/admin"
    );
    unmount();

    mockPathname = "/admin/clientes";
    renderWithIntl(<AvatarDropdown />);
    expect(within(openMenu()).getByRole("menuitem", { name: "Voltar ao painel" })).toHaveAttribute(
      "href",
      "/dashboard"
    );
  });

  it("idioma e tema ficam no menu, com o valor atual visível", () => {
    renderWithIntl(<AvatarDropdown />);
    const menu = openMenu();
    expect(within(menu).getByRole("menuitem", { name: /Idioma.*Português/ })).toHaveAttribute(
      "aria-haspopup",
      "menu"
    );
    expect(within(menu).getByRole("menuitem", { name: /Tema.*Escuro/ })).toBeInTheDocument();
  });

  it("Sair chama o logout", () => {
    renderWithIntl(<AvatarDropdown />);
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: "Sair" }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("em inglês os itens vêm do i18n", () => {
    renderWithIntl(<AvatarDropdown />, "en");
    const trigger = screen.getByRole("button", { name: /Account menu$/i });
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "My profile" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Log out" })).toBeInTheDocument();
  });

  it("sem sessão não renderiza nada", () => {
    mockUser = null;
    const { container } = renderWithIntl(<AvatarDropdown />);
    expect(container).toBeEmptyDOMElement();
  });
});
