import { screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { LinkAccount } from "./link-account";

const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
jest.mock("@/lib/api");
jest.mock("@/components/home/theme-toggle-button", () => ({ ThemeToggleButton: () => null }));

const mockedApi = api as jest.Mocked<typeof api>;

describe("LinkAccount (vínculo do Google por e-mail)", () => {
  afterEach(() => jest.resetAllMocks());

  it("com token válido confirma pelo POST e leva ao dashboard", async () => {
    mockedApi.post.mockResolvedValue({ data: { user: { id: "u1" } } });
    renderWithIntl(<LinkAccount token="abc" />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
    // eslint-disable-next-line @typescript-eslint/unbound-method -- jest mock assertion
    expect(mockedApi.post).toHaveBeenCalledWith("/auth/oauth/confirm-link", { token: "abc" });
  });

  it("conta com 2FA segue para o passo do código no login", async () => {
    mockedApi.post.mockResolvedValue({ data: { requires2FA: true } });
    renderWithIntl(<LinkAccount token="abc" />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?requires2fa=1"));
  });

  it("enquanto confirma, avisa que a senha antiga será removida", () => {
    mockedApi.post.mockReturnValue(new Promise(() => undefined));
    renderWithIntl(<LinkAccount token="abc" />);

    expect(screen.getByText(/senha antiga/i)).toBeInTheDocument();
  });

  it("link recusado mostra a mensagem de link inválido, sem aviso de senha", async () => {
    mockedApi.post.mockRejectedValue(new Error("400"));
    renderWithIntl(<LinkAccount token="velho" />);

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeInTheDocument();
    expect(screen.queryByText(/senha antiga/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ir para o login/ })).toHaveAttribute("href", "/login");
    expect(replace).not.toHaveBeenCalled();
  });

  it("sem token não chama a API e já mostra o link inválido", async () => {
    renderWithIntl(<LinkAccount token="" />);

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeInTheDocument();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- jest mock assertion
    expect(mockedApi.post).not.toHaveBeenCalled();
  });
});
