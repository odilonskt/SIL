import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl as render } from "@/test-utils/intl";

import { PlatformBotsPage } from "./platform-bots-page";

const get = jest.fn<Promise<unknown>, [string, unknown?]>();
const post = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string, config?: unknown) => get(url, config),
    post: (url: string) => post(url),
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

  it.each([
    ["TELEGRAM", "/telegram-bot", { botUsername: "sil_bot" }],
    ["DISCORD", "/discord-bot", { inviteUrl: "https://discord.com/oauth2/authorize?client_id=1" }],
  ] as const)("%s conecta pelo bot do SIL, sem pedir credencial", async (platform, base, extra) => {
    get.mockImplementation((url: string) =>
      Promise.resolve({ data: url === `${base}/status` ? { linked: true } : [] })
    );
    post.mockResolvedValue({
      data: { command: "/conectar ABC123", expiresInMinutes: 15, ...extra },
    });
    render(<PlatformBotsPage platform={platform} />);

    const button = await screen.findByRole("button", { name: "Conectar agora" });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Gerar comando" }));

    expect(await screen.findByText("/conectar ABC123")).toBeTruthy();
    expect(post).toHaveBeenCalledWith(`${base}/connect-code`);
    expect(screen.queryByLabelText(/token|webhook/i)).toBeNull();
    const invite = screen.queryByRole("link", { name: "Adicionar o bot ao servidor" });
    expect(Boolean(invite)).toBe(platform === "DISCORD");

    fireEvent.click(screen.getByRole("button", { name: "Já enviei o comando" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });
});
