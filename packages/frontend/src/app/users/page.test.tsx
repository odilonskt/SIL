import { render, screen } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";

import UsersPage from "./page";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) => Promise.resolve((key: string) => `${namespace}.${key}`),
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/auth/session-required", () => ({
  SessionRequired: ({ message }: { message: string }) => <p>{message}</p>,
}));
jest.mock("@/components/layout/dashboard-shell", () => ({
  DashboardShell: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
const usersList = jest.fn(() => <div>lista de usuários</div>);
jest.mock("@/components/users/users-list", () => ({ UsersList: () => usersList() }));

const mockedUseAuth = useAuth as jest.Mock;
const asRole = (role: string) =>
  mockedUseAuth.mockReturnValue({ user: { id: "u1", role }, isLoading: false });

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Página /users", () => {
  it.each(["USER", "SUPPORT"])("%s: acesso negado, sem montar a lista", async (role) => {
    asRole(role);

    render(await UsersPage());

    expect(
      screen.getByText("Você não tem permissão para acessar esta página.")
    ).toBeInTheDocument();
    expect(screen.queryByText("lista de usuários")).not.toBeInTheDocument();
    expect(usersList).not.toHaveBeenCalled();
  });

  it("ADMIN: mostra a lista", async () => {
    asRole("ADMIN");

    render(await UsersPage());

    expect(screen.getByRole("heading", { level: 1, name: "PageTitles.users" })).toBeInTheDocument();
    expect(screen.getByText("lista de usuários")).toBeInTheDocument();
  });

  it("sem sessão: pede login, sem montar a lista", async () => {
    mockedUseAuth.mockReturnValue({ user: null, isLoading: false });

    render(await UsersPage());

    expect(screen.getByText("Você precisa estar logado para ver esta página.")).toBeInTheDocument();
    expect(usersList).not.toHaveBeenCalled();
  });
});
