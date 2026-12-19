import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { CustomerAnalysisView } from "./customer-analysis";

const mockGet = jest.fn<Promise<unknown>, unknown[]>();
const mockReplace = jest.fn();
let mockQuery = "";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => mockGet(...args) },
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/admin/clientes/c1",
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

const ANALYSIS = {
  period: 30,
  customer: {
    id: "c1",
    name: "Cliente Teste",
    email: "cliente@example.com",
    isActive: true,
    emailVerified: true,
    twoFactorEnabled: false,
    createdAt: "2026-12-01T12:00:00Z",
    lastLoginAt: null,
  },
  plan: {
    tier: "PRO",
    status: "ACTIVE",
    expiresAt: "2026-12-26T12:00:00Z",
    trial: true,
    valid: true,
  },
  usage: {
    affiliateLinks: { total: 12, inPeriod: 4 },
    clicksInPeriod: 57,
    publicationsInPeriod: { sent: 9, failed: 1, scheduled: 2 },
    campaigns: { total: 3, active: 1 },
    activeConnections: 2,
    aiInPeriod: { text: 8, chat: 15, canvas: 2 },
    canvasDesigns: 5,
    supportTickets: { open: 1, total: 3 },
  },
};

beforeEach(() => {
  mockGet.mockReset();
  mockReplace.mockReset();
  mockQuery = "";
});

describe("CustomerAnalysisView (BR-ADM-003)", () => {
  it("busca a análise do cliente no período da URL e mostra conta, plano e uso", async () => {
    mockGet.mockResolvedValue({ data: ANALYSIS });
    renderWithIntl(<CustomerAnalysisView customerId="c1" />);

    expect(await screen.findByRole("heading", { name: "Análise do cliente" })).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith("admin/customers/c1/analysis", {
      params: { period: "30" },
      signal: expect.any(AbortSignal) as unknown,
    });
    expect(screen.getByText("Cliente Teste · cliente@example.com")).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByText("Nunca")).toBeInTheDocument();
    expect(screen.getByText("Pro")).toBeInTheDocument();
    expect(screen.getByText("Teste grátis")).toBeInTheDocument();
    expect(screen.getByText(/Vale até/)).toBeInTheDocument();
    expect(screen.getByText("4 no período · 12 no total")).toBeInTheDocument();
    expect(screen.getByText("9 enviadas · 1 com falha · 2 agendadas")).toBeInTheDocument();
    expect(
      screen.getByText("8 textos · 15 mensagens no chat · 2 sugestões no Canvas")
    ).toBeInTheDocument();
    expect(screen.getByText("57")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar para a lista" })).toHaveAttribute(
      "href",
      "/admin/clientes"
    );
  });

  it("troca o período pela URL", async () => {
    mockGet.mockResolvedValue({ data: ANALYSIS });
    renderWithIntl(<CustomerAnalysisView customerId="c1" />);
    fireEvent.change(await screen.findByLabelText("Período"), { target: { value: "7" } });
    expect(mockReplace).toHaveBeenCalledWith("/admin/clientes/c1?period=7", { scroll: false });
  });

  it("404: cliente não encontrado, com volta para a lista", async () => {
    mockGet.mockRejectedValue(
      Object.assign(new Error("x"), { isAxiosError: true, response: { status: 404 } })
    );
    renderWithIntl(<CustomerAnalysisView customerId="c1" />);
    expect(await screen.findByText("Cliente não encontrado.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar para a lista" })).toBeInTheDocument();
  });

  it("plano vencido aparece como sem plano ativo e vencido", async () => {
    mockGet.mockResolvedValue({
      data: { ...ANALYSIS, plan: { ...ANALYSIS.plan, valid: false, trial: false } },
    });
    renderWithIntl(<CustomerAnalysisView customerId="c1" />);
    expect(await screen.findByText("Sem plano ativo")).toBeInTheDocument();
    expect(screen.getByText("Vencido")).toBeInTheDocument();
  });
});
