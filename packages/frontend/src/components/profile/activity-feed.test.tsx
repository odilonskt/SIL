import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ActivityFeed } from "./activity-feed";

const mockGet = jest.fn<Promise<unknown>, [string, unknown]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  getMyActivity: async (pageNo: number, limit: number) =>
    (
      (await mockGet("/activity/me", { params: { page: pageNo, limit } })) as {
        data: unknown;
      }
    ).data,
}));
jest.mock("@/components/magicui/blur-fade", () => ({
  BlurFade: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function page(ids: string[], pageNumber: number, totalPages: number) {
  return {
    data: {
      items: ids.map((id) => ({
        id,
        action: "AFFILIATE_LINK_GENERATED",
        entity: "AffiliateLink",
        entityId: null,
        createdAt: "2026-01-01T12:00:00.000Z",
      })),
      meta: { total: 20, page: pageNumber, limit: 10, totalPages },
    },
  };
}

describe("ActivityFeed", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("falha na carga mostra alerta e não o estado vazio", async () => {
    mockGet.mockRejectedValue(new Error("Network Error"));
    renderWithIntl(<ActivityFeed />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar sua atividade.");
    expect(screen.queryByText(/Sua atividade vai aparecer aqui/)).not.toBeInTheDocument();
  });

  it("tentar novamente refaz a chamada e mostra os itens", async () => {
    mockGet.mockRejectedValueOnce(new Error("Network Error"));
    mockGet.mockResolvedValueOnce(page(["a1"], 1, 1));
    renderWithIntl(<ActivityFeed />);

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Link de afiliado gerado")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("carregar mais com falha mantém os itens e reabilita o botão", async () => {
    mockGet.mockResolvedValueOnce(page(["a1"], 1, 2));
    mockGet.mockRejectedValueOnce(new Error("Network Error"));
    renderWithIntl(<ActivityFeed />);

    fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar mais atividades."
    );
    expect(screen.getByText("Link de afiliado gerado")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Carregar mais" })).toBeEnabled()
    );
  });

  it("em inglês traduz o título, a ação e o tempo relativo", async () => {
    mockGet.mockResolvedValue(page(["a"], 1, 1));
    renderWithIntl(<ActivityFeed />, "en");

    expect(screen.getByText("Recent activity")).toBeInTheDocument();
    expect(await screen.findByText("Affiliate link generated")).toBeInTheDocument();
    expect(screen.getByText(/ago$/)).toBeInTheDocument();
  });
});
