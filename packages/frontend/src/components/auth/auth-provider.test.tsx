import { render, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";

import { AuthProvider, useAuth } from "./auth-provider";

jest.mock("@/lib/api");
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

const mockedApi = api as jest.Mocked<typeof api>;

function Probe() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return <div>loading</div>;
  }
  return <div>{user ? `logged in as ${user.name}` : "anonymous"}</div>;
}

describe("AuthProvider", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("sempre chama GET /auth/me ao montar, mesmo sem checar document.cookie primeiro", async () => {
    // O cookie access_token é httpOnly (nunca aparece em document.cookie) -
    // este teste existe pra impedir a reintrodução de uma pré-checagem via
    // document.cookie que sempre falha e nunca chama /auth/me de verdade,
    // deixando qualquer usuário logado aparentando "deslogado" a cada reload.
    mockedApi.get.mockResolvedValue({ data: { id: "u1", name: "Ana" } });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByText("logged in as Ana")).toBeInTheDocument());
    // eslint-disable-next-line @typescript-eslint/unbound-method -- jest mock assertion, no `this` binding involved.
    expect(mockedApi.get).toHaveBeenCalledWith("/auth/me");
  });

  it("trata um 401 em /auth/me como visitante anônimo, sem lançar erro", async () => {
    mockedApi.get.mockRejectedValue({
      isAxiosError: true,
      response: { status: 401 },
    });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByText("anonymous")).toBeInTheDocument());
  });
});
