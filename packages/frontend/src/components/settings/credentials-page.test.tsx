import { screen } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { CredentialsPage } from "./credentials-page";

const mockGet = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url) },
}));
jest.mock("./api-keys-section", () => ({
  ApiKeysSection: () => <div>Seção de chaves de API</div>,
}));
jest.mock("@/components/affiliate-links/marketplace-tags-card", () => ({
  MarketplaceTagsCard: () => <div>Cartão de tags</div>,
}));

describe("CredentialsPage", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "1" }, isLoading: false });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("falha em /marketplace-tags mostra alerta no lugar do cartão e mantém as chaves de API", async () => {
    mockGet.mockRejectedValue(new Error("Network Error"));
    renderWithIntl(<CredentialsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar suas tags de afiliado.");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(screen.queryByText("Cartão de tags")).not.toBeInTheDocument();
    expect(screen.getByText("Seção de chaves de API")).toBeInTheDocument();
  });

  it("com sucesso mostra o cartão de tags, sem alerta", async () => {
    mockGet.mockResolvedValue({ data: [] });
    renderWithIntl(<CredentialsPage />);

    expect(await screen.findByText("Cartão de tags")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
