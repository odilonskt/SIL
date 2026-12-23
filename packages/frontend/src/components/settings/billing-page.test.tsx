import { act, fireEvent, render, screen } from "@testing-library/react";

import { BillingPage } from "./billing-page";
import type { MySubscriptionResponse } from "./types";

const mockGet = jest.fn();
const mockPost = jest.fn();
// Referência estável: o efeito de carga depende de `user`.
const mockAuth = { user: { id: "u1" }, isLoading: false };
let mockStatus: string | null = "success";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (...args: unknown[]) => mockGet(...args) as unknown,
    post: (...args: unknown[]) => mockPost(...args) as unknown,
  },
}));
jest.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
jest.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: (key: string) => (key === "status" ? mockStatus : null) }),
}));
jest.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => mockAuth,
}));
jest.mock("@/components/referrals/referral-card", () => ({ ReferralCard: () => null }));

const pending = {
  subscription: null,
  payments: [
    { id: "p1", provider: "stripe", amount: 19.9, status: "PENDING", createdAt: "2026-12-01" },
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
    render(<BillingPage />);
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
    render(<BillingPage />);
    await flush();

    await flush(30000);

    expect(screen.getByText(/atualize em instantes/)).toBeInTheDocument();
    const total = meCalls();
    await flush(10000);
    expect(meCalls()).toBe(total);
  });

  it("para de consultar ao desmontar", async () => {
    mockApi(() => pending);
    const { unmount } = render(<BillingPage />);
    await flush();
    await flush(2000);
    const before = meCalls();

    unmount();
    await flush(10000);

    expect(meCalls()).toBe(before);
  });

  it("plano já ativo no carregamento: confirma sem consultar de novo", async () => {
    mockApi(() => confirmed);
    render(<BillingPage />);
    await flush();
    await flush(10000);

    expect(screen.getByText(/Pagamento confirmado/)).toBeInTheDocument();
    expect(meCalls()).toBe(1);
  });

  it("outros status não disparam consulta", async () => {
    mockStatus = "failure";
    mockApi(() => pending);
    render(<BillingPage />);
    await flush();
    await flush(10000);

    expect(screen.getByText(/saiu do checkout sem concluir/)).toBeInTheDocument();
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
    render(<BillingPage />);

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
    render(<BillingPage />);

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
    render(<BillingPage />);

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
    render(<BillingPage />);

    expect(await screen.findByText("Grátis")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).not.toBeInTheDocument();
  });

  it("teste grátis não mostra a ação", async () => {
    const trial = {
      ...paid,
      subscription: { ...paid.subscription, trial: true },
    } as unknown as MySubscriptionResponse;
    mockApi(() => trial);
    render(<BillingPage />);

    expect(await screen.findByText(/Teste grátis até/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).not.toBeInTheDocument();
  });
});
