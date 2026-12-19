import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { SidebarUserCard } from "./sidebar-user-card";

const mockSetOpenMobile = jest.fn();
let mockIsMobile = false;
let mockUser: Record<string, unknown> | null = null;

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("@/components/ui/sidebar", () => ({
  useSidebar: () => ({ isMobile: mockIsMobile, setOpenMobile: mockSetOpenMobile }),
}));

beforeEach(() => {
  mockSetOpenMobile.mockReset();
  mockIsMobile = false;
  mockUser = { id: "u1", name: "Ana Souza", email: "ana@example.com", role: "USER", profile: null };
});

describe("SidebarUserCard", () => {
  it("é um link para o perfil com nome acessível, nome e e-mail", () => {
    renderWithIntl(<SidebarUserCard />);
    const link = screen.getByRole("link", { name: "Abrir meu perfil" });
    expect(link).toHaveAttribute("href", "/profile");
    expect(link).toHaveTextContent("Ana Souza");
    expect(link).toHaveTextContent("ana@example.com");
    expect(link).toHaveClass("focus-visible:ring-2");
  });

  it("no celular fecha a gaveta ao abrir o perfil", () => {
    mockIsMobile = true;
    renderWithIntl(<SidebarUserCard />);
    fireEvent.click(screen.getByRole("link", { name: "Abrir meu perfil" }));
    expect(mockSetOpenMobile).toHaveBeenCalledWith(false);
  });

  it("sem sessão não renderiza nada", () => {
    mockUser = null;
    const { container } = renderWithIntl(<SidebarUserCard />);
    expect(container).toBeEmptyDOMElement();
  });
});
