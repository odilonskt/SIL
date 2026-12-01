import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { PAIRING_POLL_MS } from "./use-pairing";
import { ZapiWhatsappPage } from "./zapi-whatsapp-page";

const get = jest.fn<Promise<unknown>, [string]>();
const post = jest.fn<Promise<unknown>, [string, unknown?]>();
const del = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string) => get(url),
    post: (url: string, body?: unknown) => post(url, body),
    delete: (url: string) => del(url),
  },
}));

const GENERATE_QR = "Gerar QR Code";
const CONNECTED_TEXT = "Número conectado: 5531999990000";
const GROUP_OK = {
  id: "120363019502650977@g.us",
  name: "Ofertas SIL",
  size: 120,
  botIsAdmin: true,
  adminOnlyMessages: true,
  eligible: true,
  alreadyConnected: false,
  problems: [],
};
const GROUP_NOT_ADMIN = {
  ...GROUP_OK,
  id: "120363000000000002@g.us",
  name: "Grupo aberto",
  botIsAdmin: false,
  adminOnlyMessages: false,
  eligible: false,
  problems: [
    { code: "BOT_NOT_ADMIN", message: "O número conectado não é administrador deste grupo" },
    { code: "GROUP_NOT_ADMIN_ONLY", message: "Qualquer membro pode enviar mensagens neste grupo" },
  ],
};

const limits = {
  dailyLimitByPlan: 60,
  hourlyLimitPerChannel: 10,
  minGapSeconds: 90,
  gapJitterSeconds: 60,
  quietHours: { startHour: 22, endHour: 7, timeZone: "America/Sao_Paulo" },
  warmup: { days: 3, dailyLimit: 10 },
};

function mockGets(accepted: boolean): void {
  get.mockImplementation((url: string) => {
    const data: Record<string, unknown> = {
      "/zapi/consent": { accepted, acceptedAt: accepted ? "2026-11-18T12:00:00Z" : null },
      "/zapi/connections": [],
      "/zapi/groups": [GROUP_OK, GROUP_NOT_ADMIN],
      "/zapi/limits": limits,
    };
    return Promise.resolve({ data: data[url] });
  });
}

describe("ZapiWhatsappPage", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    del.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it("sem aceite: o QR Code fica bloqueado até aceitar o termo de risco", async () => {
    mockGets(false);
    renderWithIntl(<ZapiWhatsappPage />);

    expect(await screen.findByText("1. Termo de risco")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: GENERATE_QR }).disabled).toBe(
      true
    );
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Aceitar e continuar" }).disabled
    ).toBe(true);
  });

  it("aceita o termo (só com a caixa marcada) e libera o pareamento", async () => {
    mockGets(false);
    post.mockResolvedValue({ data: { accepted: true, acceptedAt: "2026-11-18T12:00:00Z" } });
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("1. Termo de risco");
    fireEvent.click(screen.getByRole("checkbox", { name: "Li e aceito os riscos" }));
    fireEvent.click(screen.getByRole("button", { name: "Aceitar e continuar" }));

    await waitFor(() => expect(post).toHaveBeenCalledWith("/zapi/consent", { acceptRisks: true }));
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>("button", { name: GENERATE_QR }).disabled).toBe(
        false
      )
    );
  });

  it("não pede ID do canal nem Secret Key (o canal é da plataforma)", async () => {
    mockGets(true);
    renderWithIntl(<ZapiWhatsappPage />);
    await screen.findByText("Aceito");
    expect(screen.queryByLabelText(/Secret Key|ID do canal/)).toBeNull();
  });

  it("mostra o QR Code, repete a consulta e confirma o número ao conectar", async () => {
    jest.useFakeTimers();
    mockGets(true);
    post
      .mockResolvedValueOnce({ data: { connected: false, qrCode: "data:image/png;base64,AAAA" } })
      .mockResolvedValueOnce({ data: { connected: true, botPhone: "5531999990000" } });
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    fireEvent.click(screen.getByRole("button", { name: GENERATE_QR }));

    const qr = await screen.findByAltText<HTMLImageElement>("QR Code para conectar o WhatsApp");
    expect(qr.src).toBe("data:image/png;base64,AAAA");
    expect(post.mock.calls[0][0]).toBe("/zapi/instance/pairing");

    await act(async () => {
      jest.advanceTimersByTime(PAIRING_POLL_MS);
      await Promise.resolve();
    });
    expect(await screen.findByText(CONNECTED_TEXT)).toBeTruthy();
    expect(screen.queryByAltText("QR Code para conectar o WhatsApp")).toBeNull();

    // conectou: não consulta mais
    await act(async () => {
      jest.advanceTimersByTime(PAIRING_POLL_MS * 3);
      await Promise.resolve();
    });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("depois de parear lista os grupos e conecta o que o WhatsApp confirma", async () => {
    mockGets(true);
    post
      .mockResolvedValueOnce({ data: { connected: true, botPhone: "5531999990000" } })
      .mockResolvedValueOnce({
        data: { id: "c1", label: "Ofertas SIL", isActive: true, createdAt: "2026-11-18T12:00:00Z" },
      });
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    fireEvent.click(screen.getByRole("button", { name: GENERATE_QR }));
    await screen.findByText(CONNECTED_TEXT);

    const group = (await screen.findByText("Ofertas SIL", { selector: "p" })).closest("li");
    expect(group).not.toBeNull();
    fireEvent.click(within(group as HTMLElement).getByRole("button", { name: "Conectar" }));

    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith("/zapi/connections", {
        label: "Ofertas SIL",
        groupId: GROUP_OK.id,
      })
    );
    expect(await screen.findByText("Já conectado")).toBeTruthy();
  });

  it("mostra os limites de proteção do número", async () => {
    mockGets(true);
    renderWithIntl(<ZapiWhatsappPage />);

    expect(await screen.findByText("Proteção do número")).toBeTruthy();
    expect(
      screen.getByText(/reduzem o risco de bloqueio do número, mas não garantem/)
    ).toBeTruthy();
    expect(screen.getByText(/Sem envios entre 22h e 07h/)).toBeTruthy();
    expect(screen.getByText(/Até 10 envios por hora/)).toBeTruthy();
  });

  it("QR Code bloqueado diz o motivo e a numeração começa no passo 1", async () => {
    mockGets(false);
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("1. Termo de risco");
    const button = screen.getByRole("button", { name: GENERATE_QR });
    const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(reason).toHaveTextContent("Aceite o termo de risco (passo 1)");
  });

  it("plano sem o recurso (403): aviso calmo com Ver planos, sem caixa de erro", async () => {
    get.mockRejectedValue(
      Object.assign(new Error("x"), { isAxiosError: true, response: { status: 403 } })
    );
    renderWithIntl(<ZapiWhatsappPage />);

    const link = await screen.findByRole("link", { name: "Ver planos" });
    expect(link).toHaveAttribute("href", "/settings/billing");
    expect(screen.getByRole("status")).toHaveTextContent("não está no seu plano");
    expect(screen.queryByText("1. Termo de risco")).toBeNull();
  });

  it("falha ao carregar: mensagem amigável e Tentar de novo recarrega", async () => {
    get.mockRejectedValueOnce(new Error("boom")).mockRejectedValueOnce(new Error("boom"));
    get.mockRejectedValueOnce(new Error("boom"));
    renderWithIntl(<ZapiWhatsappPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar a conexão com o WhatsApp.");
    expect(alert).not.toHaveTextContent("boom");
    mockGets(true);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Aceito")).toBeTruthy();
  });

  it("grupo em que o número não é admin fica bloqueado e diz como resolver", async () => {
    mockGets(true);
    post.mockResolvedValueOnce({ data: { connected: true, botPhone: "5531999990000" } });
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    fireEvent.click(screen.getByRole("button", { name: GENERATE_QR }));
    await screen.findByText(CONNECTED_TEXT);

    const group = (await screen.findByText("Grupo aberto", { selector: "p" })).closest("li");
    const button = within(group as HTMLElement).getByRole("button", { name: "Conectar" });
    expect(button).toBeDisabled();
    expect(
      document.getElementById(button.getAttribute("aria-describedby") ?? "")
    ).toHaveTextContent("não é administrador deste grupo");
    expect(within(group as HTMLElement).getByText("Número é administrador: não")).toBeTruthy();
  });

  it("sem parear nesta sessão, o botão lista os grupos de uma sessão já existente", async () => {
    mockGets(true);
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    fireEvent.click(screen.getByRole("button", { name: "Já conectei o número: ver meus grupos" }));

    expect(await screen.findByText("Ofertas SIL", { selector: "p" })).toBeTruthy();
    expect(get).toHaveBeenCalledWith("/zapi/groups");
  });
});
