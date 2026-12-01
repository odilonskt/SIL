import { screen, waitFor } from "@testing-library/react";

import { renderWithIntl as render } from "@/test-utils/intl";

import { PlatformBotsPage } from "./platform-bots-page";

const get = jest.fn<Promise<unknown>, [string, unknown?]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string, config?: unknown) => get(url, config),
  },
}));

const connection = (id: string, label: string, platform: string) => ({
  id,
  platform,
  label,
  isActive: true,
  createdAt: "2026-11-01T00:00:00Z",
  user: { id: "u1", name: "Ana", email: "ana@example.com" },
});

describe("PlatformBotsPage", () => {
  beforeEach(() => get.mockReset());

  it("pede ao servidor só os bots do canal (filtro por plataforma, não no cliente)", async () => {
    get.mockResolvedValue({ data: [] });
    render(<PlatformBotsPage platform="DISCORD" />);

    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(get).toHaveBeenCalledWith("/automation/connections", {
      params: { platform: "DISCORD" },
    });
  });

  it("mostra os bots que o servidor devolveu, com ações por bot", async () => {
    get.mockImplementation((url: string) =>
      Promise.resolve({
        data:
          url === "/automation/connections" ? [connection("t1", "Canal Ofertas", "TELEGRAM")] : [],
      })
    );
    render(<PlatformBotsPage platform="TELEGRAM" />);

    expect(await screen.findByRole("heading", { name: /Canal Ofertas/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Testar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pausar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remover" })).toBeTruthy();
  });

  it("sem bots, diz que não há nenhum e oferece conectar", async () => {
    get.mockResolvedValue({ data: [] });
    render(<PlatformBotsPage platform="TELEGRAM" />);

    expect(await screen.findByText("Nenhum bot de Telegram conectado ainda.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar agora" })).toBeTruthy();
  });
});
