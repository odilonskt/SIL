import { fireEvent, screen, waitFor, within } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { activeKeys } from "./integrations";
import { McpPage } from "./mcp-page";

const mockGet = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  API_BASE_URL: "http://localhost:3001",
  default: { get: (url: string) => mockGet(url) },
}));

const key = (over: object) => ({
  id: "1",
  name: "Claude Desktop",
  keyPrefix: "sk_x",
  lastUsedAt: "2026-12-30T12:00:00.000Z",
  requestsCount: 3,
  expiresAt: null,
  revokedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

const card = (name: string) =>
  screen.getByRole("heading", { level: 2, name }).closest("li") as HTMLElement;

describe("activeKeys", () => {
  it("ignora chaves revogadas, vencidas ou de outro nome", () => {
    const keys = [
      key({ id: "revogada", revokedAt: "2026-12-02T00:00:00.000Z" }),
      key({ id: "vencida", expiresAt: "2020-01-01T00:00:00.000Z" }),
      key({ id: "outra", name: "n8n" }),
      key({ id: "nunca", name: " claude desktop ", lastUsedAt: null }),
      key({ id: "usada" }),
    ];
    expect(activeKeys(keys, "Claude Desktop").map((k) => k.id)).toEqual(["usada", "nunca"]);
  });
});

describe("McpPage", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "u1" }, isLoading: false });
    mockGet.mockImplementation((url) =>
      Promise.resolve({
        data:
          url === "/automation/connections"
            ? [
                { platform: "DISCORD", isActive: true },
                { platform: "WHATSAPP_ZAPI", isActive: false },
              ]
            : [key({}), key({ name: "Cursor", lastUsedAt: null })],
      })
    );
  });
  afterEach(() => jest.resetAllMocks());

  it("só marca como conectado o cliente cuja chave já foi usada", async () => {
    renderWithIntl(<McpPage />);
    await waitFor(() =>
      expect(within(card("Claude Desktop")).getByText("Conectado")).toBeInTheDocument()
    );
    expect(within(card("Cursor")).getByText("Disponível")).toBeInTheDocument();
    expect(within(card("Telegram")).getByText("Canal")).toBeInTheDocument();
    expect(within(card("WhatsApp")).getByText("Canal")).toBeInTheDocument();
    expect(within(card("Discord")).getByText("Conectado")).toBeInTheDocument();
  });

  it("sem ler as chaves não afirma que está disponível", async () => {
    mockGet.mockRejectedValue(new Error("rede"));
    renderWithIntl(<McpPage />);
    expect(await screen.findByText("Não foi possível ler suas chaves de API.")).toBeInTheDocument();
    expect(screen.queryByText("Disponível")).not.toBeInTheDocument();
  });

  it("busca e filtra", async () => {
    renderWithIntl(<McpPage />);
    await screen.findAllByText("Conectado");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "claude" } });
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Conectados" }));
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca e filtros" }));
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(7);
  });

  it("o teste relê as chaves e diz que a chave ainda não foi usada", async () => {
    renderWithIntl(<McpPage />);
    await screen.findAllByText("Conectado");
    fireEvent.click(screen.getByRole("button", { name: "Conectar Cursor" }));
    const panel = screen.getByRole("dialog", { name: "Cursor" });
    expect(panel).toHaveTextContent("http://127.0.0.1:3001/api/v1");
    mockGet.mockClear();
    fireEvent.click(within(panel).getByRole("button", { name: "Testar conexão" }));
    await waitFor(() => expect(panel).toHaveTextContent("A chave “Cursor” ainda não foi usada"));
    expect(mockGet).toHaveBeenCalledWith("/api-keys");
  });

  it("canal não tem passos de MCP, só o caminho para a própria tela", async () => {
    renderWithIntl(<McpPage />);
    await screen.findAllByText("Conectado");
    fireEvent.click(screen.getByRole("button", { name: "Ver Telegram" }));
    const panel = screen.getByRole("dialog", { name: "Telegram" });
    expect(within(panel).getByRole("link", { name: "Abrir Telegram" })).toHaveAttribute(
      "href",
      "/bots/telegram"
    );
    expect(within(panel).queryByRole("button", { name: "Testar conexão" })).toBeNull();
  });
});

describe("McpPage: teclado", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "u1" }, isLoading: false });
    mockGet.mockResolvedValue({ data: [] });
  });
  afterEach(() => jest.resetAllMocks());

  it("devolve o foco ao botão do cartão quando o painel fecha", async () => {
    renderWithIntl(<McpPage />);
    const button = await screen.findByRole("button", { name: "Ver Telegram" });
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  });
});
