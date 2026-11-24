import { screen } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { VerifyEmail } from "./verify-email";

jest.mock("@/lib/api");
jest.mock("@/components/home/theme-toggle-button", () => ({ ThemeToggleButton: () => null }));

const mockedApi = api as jest.Mocked<typeof api>;

describe("VerifyEmail (#76)", () => {
  afterEach(() => jest.resetAllMocks());

  it("com token válido confirma pelo POST e leva ao login", async () => {
    mockedApi.post.mockResolvedValue({ data: { message: "ok" } });
    renderWithIntl(<VerifyEmail token="abc" />);

    expect(await screen.findByText(/E-mail confirmado/)).toBeInTheDocument();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- jest mock assertion
    expect(mockedApi.post).toHaveBeenCalledWith("/auth/verify-email", { token: "abc" });
    expect(screen.getByRole("link", { name: /Ir para o login/ })).toHaveAttribute("href", "/login");
  });

  it("link recusado pelo servidor mostra a mensagem de link inválido", async () => {
    mockedApi.post.mockRejectedValue(new Error("400"));
    renderWithIntl(<VerifyEmail token="velho" />);

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeInTheDocument();
  });

  it("sem token não chama a API e já mostra o link inválido", async () => {
    renderWithIntl(<VerifyEmail token="" />);

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeInTheDocument();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- jest mock assertion
    expect(mockedApi.post).not.toHaveBeenCalled();
  });
});
