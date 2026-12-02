import { act, fireEvent, screen, waitFor } from "@testing-library/react";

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
      "/zapi/limits": limits,
      "/zapi/groups": {
        groups: [
          { groupId: "120363019502650977@g.us", subject: "Ofertas Tech", problems: [] },
          {
            groupId: "120363000000000001@g.us",
            subject: "Grupo aberto",
            problems: [
              {
                code: "GROUP_NOT_ADMIN_ONLY",
                message:
                  "Confirme que o grupo está configurado para que apenas administradores enviem mensagens",
              },
            ],
          },
        ],
        truncated: false,
      },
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

  it("lista os grupos do número e conecta o escolhido só depois de pareado", async () => {
    mockGets(true);
    post
      .mockResolvedValueOnce({ data: { connected: true, botPhone: "5531999990000" } })
      .mockResolvedValueOnce({
        data: { id: "c1", label: "Ofertas", isActive: true, createdAt: "2026-11-18T12:00:00Z" },
      });
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    expect(screen.getByLabelText<HTMLSelectElement>("Grupo").disabled).toBe(true);
    expect(get).not.toHaveBeenCalledWith("/zapi/groups");

    fireEvent.click(screen.getByRole("button", { name: GENERATE_QR }));
    await screen.findByText(CONNECTED_TEXT);

    await screen.findByRole("option", { name: "Ofertas Tech" });
    fireEvent.change(screen.getByLabelText("Grupo"), {
      target: { value: "120363019502650977@g.us" },
    });
    fireEvent.change(screen.getByLabelText("Nome desta conexão"), { target: { value: "Ofertas" } });
    fireEvent.click(screen.getByRole("button", { name: "Conectar grupo" }));

    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith("/zapi/connections", {
        label: "Ofertas",
        groupId: "120363019502650977@g.us",
      })
    );
    expect(await screen.findByText("Ofertas", { selector: "span" })).toBeTruthy();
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

  it("grupo que não serve aparece desativado com o motivo e não dá para conectar", async () => {
    mockGets(true);
    post.mockResolvedValueOnce({ data: { connected: true, botPhone: "5531999990000" } });
    renderWithIntl(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    fireEvent.click(screen.getByRole("button", { name: GENERATE_QR }));
    await screen.findByText(CONNECTED_TEXT);

    const option = await screen.findByRole<HTMLOptionElement>("option", { name: /Grupo aberto/ });
    expect(option.disabled).toBe(true);
    expect(option.textContent).toContain("apenas administradores enviem mensagens");
    fireEvent.change(screen.getByLabelText("Nome desta conexão"), { target: { value: "Ofertas" } });
    expect(screen.getByRole("button", { name: "Conectar grupo" })).toBeDisabled();
  });
});
