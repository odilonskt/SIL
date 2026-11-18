import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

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

const limits = {
  dailyLimitByPlan: 60,
  hourlyLimitPerInstance: 10,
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
    };
    return Promise.resolve({ data: data[url] });
  });
}

function fillInstance(): void {
  fireEvent.change(screen.getByLabelText("Instance ID"), { target: { value: "INSTANCE01" } });
  fireEvent.change(screen.getByLabelText("Token da instância"), {
    target: { value: "TOKEN00001" },
  });
  fireEvent.change(screen.getByLabelText("Client-Token"), { target: { value: "client-token-1" } });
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
    render(<ZapiWhatsappPage />);

    expect(await screen.findByText("1. Termo de risco")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Instance ID").disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Aceitar e continuar" }).disabled
    ).toBe(true);
  });

  it("aceita o termo (só com a caixa marcada) e libera o pareamento", async () => {
    mockGets(false);
    post.mockResolvedValue({ data: { accepted: true, acceptedAt: "2026-11-18T12:00:00Z" } });
    render(<ZapiWhatsappPage />);

    await screen.findByText("1. Termo de risco");
    fireEvent.click(screen.getByRole("checkbox", { name: "Li e aceito os riscos" }));
    fireEvent.click(screen.getByRole("button", { name: "Aceitar e continuar" }));

    await waitFor(() => expect(post).toHaveBeenCalledWith("/zapi/consent", { acceptRisks: true }));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>("Instance ID").disabled).toBe(false)
    );
  });

  it("mostra o QR Code, repete a consulta e confirma o número ao conectar", async () => {
    jest.useFakeTimers();
    mockGets(true);
    post
      .mockResolvedValueOnce({ data: { connected: false, qrCode: "data:image/png;base64,AAAA" } })
      .mockResolvedValueOnce({ data: { connected: true, botPhone: "5531999990000" } });
    render(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    fillInstance();
    fireEvent.click(screen.getByRole("button", { name: GENERATE_QR }));

    const qr = await screen.findByAltText<HTMLImageElement>("QR Code para conectar o WhatsApp");
    expect(qr.src).toBe("data:image/png;base64,AAAA");
    expect(post).toHaveBeenCalledWith("/zapi/instance/pairing", {
      instanceId: "INSTANCE01",
      token: "TOKEN00001",
      clientToken: "client-token-1",
    });

    await act(async () => {
      jest.advanceTimersByTime(PAIRING_POLL_MS);
      await Promise.resolve();
    });
    expect(await screen.findByText("Número conectado: 5531999990000")).toBeTruthy();
    expect(screen.queryByAltText("QR Code para conectar o WhatsApp")).toBeNull();

    // conectou: não consulta mais
    await act(async () => {
      jest.advanceTimersByTime(PAIRING_POLL_MS * 3);
      await Promise.resolve();
    });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("aparelho com Passkey: orienta a concluir no painel da Z-API", async () => {
    mockGets(true);
    post.mockResolvedValue({ data: { connected: false, passkeyRequired: true } });
    render(<ZapiWhatsappPage />);

    await screen.findByText("Aceito");
    fillInstance();
    fireEvent.click(screen.getByRole("button", { name: GENERATE_QR }));

    expect(await screen.findByText(/exige Passkey/)).toBeTruthy();
  });

  it("mostra os limites de proteção do número", async () => {
    mockGets(true);
    render(<ZapiWhatsappPage />);

    expect(await screen.findByText("Limites de proteção do número")).toBeTruthy();
    expect(screen.getByText(/Nenhum envio entre 22h e 07h/)).toBeTruthy();
  });
});
