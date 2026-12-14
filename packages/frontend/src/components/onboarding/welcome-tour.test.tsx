import { act, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { isNewAccount, openWelcomeTour, tourStorageKey, WelcomeTour } from "./welcome-tour";

const mockUser: { current: { id: string; createdAt?: string } | null } = { current: null };
jest.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ user: mockUser.current }),
}));

const DAY = 24 * 60 * 60 * 1000;

function asNewUser(id = "u1") {
  mockUser.current = { id, createdAt: new Date(Date.now() - DAY).toISOString() };
}

describe("WelcomeTour", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockUser.current = null;
  });

  it("abre sozinho para conta nova e percorre os 5 passos até Começar a usar", async () => {
    asNewUser();
    renderWithIntl(<WelcomeTour />);

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Boas-vindas ao SIL")).toBeInTheDocument();
    expect(screen.getByText("Passo 1 de 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Voltar" })).not.toBeInTheDocument();

    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    }
    expect(screen.getByText("Passo 5 de 5")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByText("Passo 4 de 5")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));

    fireEvent.click(screen.getByRole("button", { name: "Começar a usar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(tourStorageKey("u1"))).toBe("done");
  });

  it("Pular tutorial fecha e não volta a abrir para a mesma pessoa", async () => {
    asNewUser();
    const { unmount } = renderWithIntl(<WelcomeTour />);

    fireEvent.click(await screen.findByRole("button", { name: "Pular tutorial" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(tourStorageKey("u1"))).toBe("skipped");

    unmount();
    renderWithIntl(<WelcomeTour />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Esc conta como pular", async () => {
    asNewUser();
    renderWithIntl(<WelcomeTour />);
    await screen.findByRole("dialog");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(tourStorageKey("u1"))).toBe("skipped");
  });

  it("não abre sozinho para conta antiga, mas abre pelo botão Rever", async () => {
    mockUser.current = { id: "old", createdAt: new Date(Date.now() - 60 * DAY).toISOString() };
    renderWithIntl(<WelcomeTour />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    act(() => openWelcomeTour());
    expect(await screen.findByText("Boas-vindas ao SIL")).toBeInTheDocument();
  });

  it("sem usuário não renderiza nada", () => {
    const { container } = renderWithIntl(<WelcomeTour />);
    expect(container).toBeEmptyDOMElement();
  });

  it("isNewAccount respeita a janela de 14 dias e datas inválidas", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(isNewAccount("2026-12-01T12:00:00Z", now)).toBe(true);
    expect(isNewAccount("2026-11-29T12:00:00Z", now)).toBe(false);
    expect(isNewAccount("não é data", now)).toBe(false);
    expect(isNewAccount(undefined, now)).toBe(false);
  });
});
