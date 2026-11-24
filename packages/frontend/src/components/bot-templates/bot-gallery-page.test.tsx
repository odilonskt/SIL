import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { BotGalleryPage } from "./bot-gallery-page";

const get = jest.fn<Promise<unknown>, [string]>();
const post = jest.fn<Promise<unknown>, [string, unknown?]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string) => get(url),
    post: (url: string, body?: unknown) => post(url, body),
  },
}));

const BOT = {
  id: "bot-1",
  name: "Ofertas Tech",
  description: "Achadinhos de tecnologia",
  body: "{{name}}",
  platforms: ["WHATSAPP_ZAPI"],
  minTier: "PRO",
  intervalMinutes: 60,
  approvalMode: "AUTOMATIC",
  minPrice: null,
  maxPrice: null,
  minDiscountPercent: 30,
  minRating: null,
};

function mockGets(usage: { used: number; limit: number }): void {
  get.mockImplementation((url: string) => {
    const data: Record<string, unknown> = {
      "/bots/templates": [BOT],
      "/bots/templates/usage": usage,
      "/analytics/bots?period=weekly": { period: "weekly", bots: [] },
      "/zapi/consent": { accepted: true, acceptedAt: "2026-11-18T12:00:00Z" },
      "/zapi/connections": [{ id: "conn-1", label: "Grupo Tech", isActive: true, createdAt: "" }],
    };
    return Promise.resolve({ data: data[url] });
  });
}

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), {
    isAxiosError: true,
    response: { status, data: { message } },
  });
}

async function openWizard(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "Usar este bot" }));
  fireEvent.click(await screen.findByRole("button", { name: "Usar este grupo" }));
}

describe("BotGalleryPage", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("mostra o bot, o rótulo da plataforma e o uso do plano", async () => {
    mockGets({ used: 1, limit: 3 });
    renderWithIntl(<BotGalleryPage />);
    expect(await screen.findByText("Ofertas Tech")).toBeTruthy();
    expect(screen.getByText(/Você usa 1 de 3 bots/)).toBeTruthy();
    expect(screen.getByText("WhatsApp (grupos)")).toBeTruthy();
    expect(screen.queryByText("WHATSAPP_ZAPI")).toBeNull();
  });

  it("plano sem bots: avisa e não deixa usar", async () => {
    mockGets({ used: 0, limit: 0 });
    renderWithIntl(<BotGalleryPage />);
    expect(await screen.findByText("Seu plano não inclui bots prontos.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Usar este bot" }).hasAttribute("disabled")).toBe(
      true
    );
  });

  it("teto atingido: não deixa usar", async () => {
    mockGets({ used: 3, limit: 3 });
    renderWithIntl(<BotGalleryPage />);
    expect(
      (await screen.findByRole("button", { name: "Usar este bot" })).hasAttribute("disabled")
    ).toBe(true);
  });

  it("cria a campanha uma vez só com clique duplo e avisa que é rascunho", async () => {
    mockGets({ used: 0, limit: 3 });
    post.mockResolvedValue({ data: { id: "camp-1", name: "Ofertas Tech", status: "DRAFT" } });
    renderWithIntl(<BotGalleryPage />);
    await openWizard();
    const create = screen.getByRole("button", { name: "Criar o bot" });
    fireEvent.click(create);
    fireEvent.click(create);
    expect(await screen.findByText("Bot criado como rascunho")).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/bots/templates/bot-1/activate", {
      connectionId: "conn-1",
    });
  });

  it("403 do teto: mostra a mensagem do backend", async () => {
    mockGets({ used: 0, limit: 3 });
    post.mockRejectedValue(httpError(403, "Limite de 3 bots ativos do seu plano atingido"));
    renderWithIntl(<BotGalleryPage />);
    await openWizard();
    fireEvent.click(screen.getByRole("button", { name: "Criar o bot" }));
    expect(await screen.findByText("Limite de 3 bots ativos do seu plano atingido")).toBeTruthy();
  });

  it("404: mensagem clara", async () => {
    mockGets({ used: 0, limit: 3 });
    post.mockRejectedValue(httpError(404, "Bot não encontrado"));
    renderWithIntl(<BotGalleryPage />);
    await openWizard();
    fireEvent.click(screen.getByRole("button", { name: "Criar o bot" }));
    await waitFor(() => expect(screen.getByText(/Bot ou grupo não encontrado/)).toBeTruthy());
  });
});
