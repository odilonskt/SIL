import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { AdminBotTemplatesPage } from "./admin-bot-templates-page";

const get = jest.fn<Promise<unknown>, [string, { params?: Record<string, string> }?]>();
const post = jest.fn<Promise<unknown>, [string, unknown?]>();
const del = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string, config?: { params?: Record<string, string> }) => get(url, config),
    post: (url: string, body?: unknown) => post(url, body),
    patch: jest.fn(),
    delete: (url: string) => del(url),
  },
}));

// jsdom não tem estes recursos, usados pelo Select e pelo DropdownMenu do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const CATEGORY_ID = "11111111-1111-4111-8111-111111111111";

const BOT = {
  id: "bot-1",
  name: "Ofertas Tech",
  description: "Achadinhos",
  body: "{nome}",
  categoryIds: [CATEGORY_ID],
  platforms: ["WHATSAPP_ZAPI"],
  minTier: "PRO",
  intervalMinutes: 60,
  approvalMode: "AUTOMATIC",
  minPrice: null,
  maxPrice: null,
  minDiscountPercent: null,
  minRating: null,
  repeatCooldownHours: 24,
  ownerUserId: null,
  owner: null,
  isActive: true,
};

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), {
    isAxiosError: true,
    response: { status, data: { message } },
  });
}

describe("AdminBotTemplatesPage", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    get.mockImplementation((url: string) =>
      Promise.resolve({
        data: url === "/categories" ? [{ id: CATEGORY_ID, name: "Tecnologia" }] : [BOT],
      })
    );
  });

  it("lista com rótulos, não com o valor cru", async () => {
    renderWithIntl(<AdminBotTemplatesPage />);
    expect(await screen.findByText("Ofertas Tech")).toBeInTheDocument();
    expect(screen.getByText(/Genérico do SIL/)).toBeInTheDocument();
    expect(screen.getByText(/Profissional/)).toBeInTheDocument();
    expect(screen.getByText(/WhatsApp \(grupos\)/)).toBeInTheDocument();
    expect(screen.queryByText(/WHATSAPP_ZAPI/)).not.toBeInTheDocument();
  });

  async function pick(label: string, option: string) {
    fireEvent.keyDown(await screen.findByRole("combobox", { name: label }), { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("option", { name: option }), { key: "Enter" });
  }

  const botCalls = () => get.mock.calls.filter(([url]) => url === "/admin/bot-templates");

  it("sem filtro não manda parâmetros", async () => {
    renderWithIntl(<AdminBotTemplatesPage />);
    await screen.findByText("Ofertas Tech");
    expect(botCalls()[0][1]).toEqual({ params: {} });
  });

  it("mudar o filtro recarrega com a query certa", async () => {
    renderWithIntl(<AdminBotTemplatesPage />);
    await screen.findByText("Ofertas Tech");
    await pick("Tipo", "Personalizados");
    await pick("Status", "Inativos");
    await pick("Plano mínimo", "Agência");
    await waitFor(() => {
      expect(botCalls().at(-1)?.[1]).toEqual({
        params: { kind: "custom", isActive: "false", minTier: "BUSINESS" },
      });
    });
  });

  it("descarta a resposta antiga depois de mudar o filtro", async () => {
    let resolveOld: ((v: unknown) => void) | undefined;
    get.mockImplementation((url: string, config) => {
      if (url === "/categories") {
        return Promise.resolve({ data: [] });
      }
      if (!config?.params?.kind) {
        return new Promise((r) => {
          resolveOld = r;
        });
      }
      return Promise.resolve({ data: [{ ...BOT, id: "bot-2", name: "Novo filtrado" }] });
    });
    renderWithIntl(<AdminBotTemplatesPage />);
    await pick("Tipo", "Personalizados");
    expect(await screen.findByText("Novo filtrado")).toBeInTheDocument();
    resolveOld?.({ data: [BOT] });
    await Promise.resolve();
    expect(screen.queryByText("Ofertas Tech")).not.toBeInTheDocument();
    expect(screen.getByText("Novo filtrado")).toBeInTheDocument();
  });

  it("mostra o nome do dono, não o id", async () => {
    get.mockImplementation(() =>
      Promise.resolve({
        data: [{ ...BOT, ownerUserId: "user-99", owner: { id: "user-99", name: "Maria Souza" } }],
      })
    );
    renderWithIntl(<AdminBotTemplatesPage />);
    expect(await screen.findByText(/Maria Souza/)).toBeInTheDocument();
    expect(screen.queryByText(/user-99/)).not.toBeInTheDocument();
  });

  it("vazio com filtro oferece limpar e volta a chamar sem filtros", async () => {
    get.mockImplementation((url: string, config) =>
      Promise.resolve({ data: url !== "/admin/bot-templates" || config?.params?.kind ? [] : [BOT] })
    );
    renderWithIntl(<AdminBotTemplatesPage />);
    await screen.findByText("Ofertas Tech");
    await pick("Tipo", "Personalizados");
    expect(await screen.findByText("Nenhum bot com esses filtros")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(await screen.findByText("Ofertas Tech")).toBeInTheDocument();
    expect(botCalls().at(-1)?.[1]).toEqual({ params: {} });
  });

  async function fillValidForm(interval: string) {
    fireEvent.click(await screen.findByRole("button", { name: "Novo bot" }));
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "Novo" } });
    fireEvent.change(screen.getByLabelText(/^Texto/), { target: { value: "Oi {nome}" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Tecnologia" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Telegram" }));
    fireEvent.change(screen.getByLabelText(/^Intervalo/), { target: { value: interval } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  }

  it("recusa intervalo menor que 5 sem chamar a API", async () => {
    renderWithIntl(<AdminBotTemplatesPage />);
    await fillValidForm("4");
    expect(await screen.findByText("O intervalo mínimo é de 5 minutos")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("cria com o corpo certo", async () => {
    post.mockResolvedValue({ data: { ...BOT, id: "bot-2", name: "Novo" } });
    renderWithIntl(<AdminBotTemplatesPage />);
    await fillValidForm("30");
    await waitFor(() => {
      expect(post).toHaveBeenCalledWith(
        "/admin/bot-templates",
        expect.objectContaining({
          name: "Novo",
          body: "Oi {nome}",
          categoryIds: [CATEGORY_ID],
          platforms: ["TELEGRAM"],
          intervalMinutes: 30,
          minTier: "FREE",
          ownerUserId: undefined,
        })
      );
    });
  });

  it("exclui só depois de confirmar no diálogo", async () => {
    del.mockResolvedValue({});
    renderWithIntl(<AdminBotTemplatesPage />);
    const trigger = await screen.findByRole("button", { name: "Ações de Ofertas Tech" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    await waitFor(() => {
      expect(del).toHaveBeenCalledWith("/admin/bot-templates/bot-1");
    });
  });

  it("mostra a mensagem do 403", async () => {
    get.mockRejectedValue(httpError(403, "Acesso restrito a administradores"));
    renderWithIntl(<AdminBotTemplatesPage />);
    expect(await screen.findByText("Acesso restrito a administradores")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
  });
});
