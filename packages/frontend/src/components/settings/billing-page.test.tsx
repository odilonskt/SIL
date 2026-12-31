import { act, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { BillingPage } from "./billing-page";
import type { MySubscriptionResponse } from "./types";

const mockGet = jest.fn();
const mockPost = jest.fn();
// Referência estável: o efeito de carga depende de `user`.
const mockAuth = { user: { id: "u1" }, isLoading: false };
let mockStatus: string | null = "success";
let mockPlan: string | null = null;

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (...args: unknown[]) => mockGet(...args) as unknown,
    post: (...args: unknown[]) => mockPost(...args) as unknown,
  },
}));
jest.mock("next/navigation", () => ({
  useSearchParams: () => ({
    get: (key: string) => ({ status: mockStatus, plan: mockPlan })[key] ?? null,
  }),
}));
jest.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => mockAuth,
}));
jest.mock("@/components/referrals/referral-card", () => ({ ReferralCard: () => null }));

const pending = {
  subscription: null,
  payments: [
    { id: "p1", provider: "mercadopago", amount: 19.9, status: "PENDING", createdAt: "2026-12-01" },
  ],
} as MySubscriptionResponse;
const confirmed = {
  subscription: {
    status: "ACTIVE",
    startedAt: "2026-12-01",
    expiresAt: "2027-01-01",
    expired: false,
    plan: { id: "plan-1", name: "Starter" },
  },
  payments: [{ ...pending.payments[0], status: "CONFIRMED" }],
} as unknown as MySubscriptionResponse;

function mockApi(me: () => unknown) {
  mockGet.mockImplementation((url: string) =>
    url === "/payments/plans" ? Promise.resolve({ data: [] }) : Promise.resolve({ data: me() })
  );
}

const meCalls = () => mockGet.mock.calls.filter(([url]) => url === "/payments/me").length;

async function flush(ms = 0) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe("BillingPage ?status=success", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockGet.mockReset();
    mockStatus = "success";
  });
  afterEach(() => jest.useRealTimers());

  it("mostra a mensagem pendente em região aria-live e confirma quando o plano ativa", async () => {
    let calls = 0;
    mockApi(() => (++calls >= 3 ? confirmed : pending));
    renderWithIntl(<BillingPage />);
    await flush();

    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText(/Estamos confirmando seu pagamento\./)).toBeInTheDocument();

    await flush(2000);
    await flush(2000);

    expect(screen.getByText(/Pagamento confirmado/)).toBeInTheDocument();
    const callsAfterConfirm = meCalls();
    await flush(10000);
    expect(meCalls()).toBe(callsAfterConfirm);
  });

  it("sem confirmação em 30 s: para e pede para atualizar", async () => {
    mockApi(() => pending);
    renderWithIntl(<BillingPage />);
    await flush();

    await flush(30000);

    expect(screen.getByText(/atualize em instantes/)).toBeInTheDocument();
    const total = meCalls();
    await flush(10000);
    expect(meCalls()).toBe(total);
  });

  it("para de consultar ao desmontar", async () => {
    mockApi(() => pending);
    const { unmount } = renderWithIntl(<BillingPage />);
    await flush();
    await flush(2000);
    const before = meCalls();

    unmount();
    await flush(10000);

    expect(meCalls()).toBe(before);
  });

  it("plano já ativo no carregamento: confirma sem consultar de novo", async () => {
    mockApi(() => confirmed);
    renderWithIntl(<BillingPage />);
    await flush();
    await flush(10000);

    expect(screen.getByText(/Pagamento confirmado/)).toBeInTheDocument();
    expect(meCalls()).toBe(1);
  });

  it("outros status não disparam consulta", async () => {
    mockStatus = "failure";
    mockApi(() => pending);
    renderWithIntl(<BillingPage />);
    await flush();
    await flush(10000);

    expect(screen.getByText(/pagamento não foi concluído/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tentar de novo" })).toHaveAttribute("href", "#planos");
    expect(meCalls()).toBe(1);
  });
});

describe("BillingPage planos", () => {
  const free = {
    id: "free",
    tier: "FREE",
    billingCycle: "MONTHLY",
    priceInCents: 0,
    apiEnabled: false,
    maxPublicationsPerMonth: null,
    maxTeamMembers: 3,
    automaticModeEnabled: false,
  };
  const pro = { ...free, id: "plan-1", tier: "PRO", priceInCents: 100, automaticModeEnabled: true };

  it("renova o plano pago vencido, não vende o Grátis nem equipe", async () => {
    mockStatus = null;
    const expired = { ...confirmed.subscription, status: "EXPIRED", expired: true };
    mockGet.mockImplementation((url: string) =>
      Promise.resolve({
        data: url === "/payments/plans" ? [free, pro] : { subscription: expired, payments: [] },
      })
    );
    renderWithIntl(<BillingPage />);

    expect(await screen.findByRole("button", { name: "Renovar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Assinar" })).toBeNull();
    expect(screen.queryByText(/membros de equipe/)).toBeNull();
    expect(screen.getByText("Publicações de automação: não incluído")).toBeInTheDocument();
  });
});

describe("BillingPage: cancelar assinatura (BR-PAY-019)", () => {
  const paid = {
    subscription: {
      ...confirmed.subscription,
      plan: { id: "plan-1", name: "Starter", tier: "PRO" },
    },
    payments: [],
  } as unknown as MySubscriptionResponse;

  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockStatus = null;
  });

  it("pede confirmação, cancela e permite reativar", async () => {
    mockApi(() => paid);
    mockPost.mockImplementation((url: string) =>
      Promise.resolve({ data: { cancelAtPeriodEnd: url.endsWith("/cancel"), canceledAt: null } })
    );
    renderWithIntl(<BillingPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar assinatura" }));
    expect(mockPost).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Manter assinatura" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
    expect(await screen.findByText(/Assinatura cancelada/)).toBeInTheDocument();
    expect(mockPost).toHaveBeenLastCalledWith("/payments/subscription/cancel");

    fireEvent.click(screen.getByRole("button", { name: "Reativar assinatura" }));
    expect(await screen.findByRole("button", { name: "Cancelar assinatura" })).toBeInTheDocument();
    expect(mockPost).toHaveBeenLastCalledWith("/payments/subscription/reactivate");
    expect(screen.queryByText(/Assinatura cancelada/)).not.toBeInTheDocument();
  });

  it("com o envio em andamento, o diálogo não fecha", async () => {
    mockApi(() => paid);
    mockPost.mockReturnValue(new Promise(() => {}));
    renderWithIntl(<BillingPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar assinatura" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
    fireEvent.click(screen.getByRole("button", { name: "Manter assinatura" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("plano grátis não mostra a ação", async () => {
    const free = {
      ...paid,
      subscription: { ...paid.subscription, plan: { id: "f", name: "Grátis", tier: "FREE" } },
    } as unknown as MySubscriptionResponse;
    mockApi(() => free);
    renderWithIntl(<BillingPage />);

    expect(await screen.findByText("Grátis")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).not.toBeInTheDocument();
  });

  it("teste grátis não mostra a ação", async () => {
    const trial = {
      ...paid,
      subscription: { ...paid.subscription, trial: true },
    } as unknown as MySubscriptionResponse;
    mockApi(() => trial);
    renderWithIntl(<BillingPage />);

    expect(await screen.findByText(/Teste grátis até/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).not.toBeInTheDocument();
  });
});

describe("BillingPage: poucas etapas e volta do checkout", () => {
  const pro = {
    id: "plan-1",
    name: "Profissional",
    tier: "PRO",
    billingCycle: "MONTHLY",
    priceInCents: 5990,
    apiEnabled: true,
    maxPublicationsPerMonth: null,
    maxTeamMembers: 3,
  };
  const api = (me: unknown) =>
    mockGet.mockImplementation((url: string) =>
      Promise.resolve({ data: url === "/payments/plans" ? [pro] : me })
    );

  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockStatus = null;
    mockPlan = null;
  });
  afterAll(() => {
    mockPlan = null;
  });

  it("plano escolhido: um botão vai ao checkout; destino fora do Mercado Pago é recusado", async () => {
    mockPlan = "PRO";
    api({ subscription: null, payments: [] });
    mockPost.mockResolvedValue({ data: { checkoutUrl: "https://evil.test/pay" } });
    renderWithIntl(<BillingPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Pagar com Mercado Pago" }));

    expect(mockPost).toHaveBeenCalledWith("/payments/checkout", { planId: "plan-1" });
    expect(await screen.findByText(/Não foi possível abrir o pagamento/)).toBeInTheDocument();
  });

  it("vencendo: oferece renovar agora", async () => {
    api({
      subscription: {
        ...confirmed.subscription,
        expiresAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        plan: pro,
      },
      payments: [],
    });
    renderWithIntl(<BillingPage />);

    expect(await screen.findByRole("button", { name: "Renovar agora" })).toBeEnabled();
  });

  it("Pix/boleto pendente: avisa e deixa atualizar", async () => {
    mockStatus = "pending";
    api(pending);
    renderWithIntl(<BillingPage />);

    expect(await screen.findByRole("button", { name: "Atualizar status" })).toBeInTheDocument();
    expect(screen.getByText(/Pix ou boleto/, { selector: "div" })).toBeInTheDocument();
    // Andamento: parado em "aguardando", sem dar a etapa seguinte como feita.
    expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent(
      "Aguardando pagamento"
    );
  });

  it.each([
    ["FAILED", "Pagamento não aprovado"],
    ["EXPIRED", "Pedido expirado sem pagamento"],
    ["REFUNDED", "Pagamento reembolsado"],
  ])("andamento %s: diz o que aconteceu e não promete ativação", async (status, label) => {
    api({
      subscription: null,
      payments: [{ ...pending.payments[0], status, createdAt: new Date().toISOString() }],
    });
    renderWithIntl(<BillingPage />);

    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.queryByText("Plano ativo")).not.toBeInTheDocument();
  });
});

describe("BillingPage: caminho depois de pagar e sem sessão", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockGet.mockReset();
    mockStatus = "success";
    mockPlan = null;
  });
  afterEach(() => {
    jest.useRealTimers();
    mockAuth.user = { id: "u1" };
    mockPlan = null;
  });

  it("pagamento confirmado leva a conectar um canal e a criar um link", async () => {
    mockApi(() => confirmed);
    renderWithIntl(<BillingPage />);
    await flush();

    expect(screen.getByRole("link", { name: "Conectar um canal" })).toHaveAttribute(
      "href",
      "/bots"
    );
    expect(screen.getByRole("link", { name: "Criar um link" })).toHaveAttribute(
      "href",
      "/affiliate-links"
    );
  });

  it("sem confirmação ainda, não oferece os próximos passos", async () => {
    mockApi(() => pending);
    renderWithIntl(<BillingPage />);
    await flush();

    expect(screen.queryByRole("link", { name: "Conectar um canal" })).toBeNull();
  });

  it("sem sessão, o Entrar guarda o plano e o ciclo escolhidos", () => {
    mockStatus = null;
    mockPlan = "PRO";
    mockAuth.user = null as unknown as { id: string };
    renderWithIntl(<BillingPage />);

    expect(screen.getByRole("link", { name: "Entrar" })).toHaveAttribute(
      "href",
      `/login?next=${encodeURIComponent("/settings/billing?plan=PRO")}`
    );
  });
});
