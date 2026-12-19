import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { CustomerListSection } from "./customer-list";
import { CustomerMetricsSection } from "./customer-metrics";

const mockGet = jest.fn<Promise<unknown>, [string, { params: Record<string, unknown> }]>();
const mockReplace = jest.fn();
let mockQuery = "";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string, config: { params: Record<string, unknown> }) => mockGet(url, config),
  },
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/admin/clientes",
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

beforeEach(() => {
  mockGet.mockReset();
  mockReplace.mockReset();
  mockQuery = "";
});

const METRICS = {
  period: 30,
  total: 12,
  newSignups: 3,
  active: 10,
  inactive: 2,
  byPlan: [
    { tier: "FREE", count: 9 },
    { tier: "NONE", count: 3 },
  ],
  canceled: { available: false, value: null },
  trialConversion: { available: false, value: null },
};

describe("CustomerMetricsSection", () => {
  it("mostra 'indisponível' e nunca 0 para métricas sem regra", async () => {
    mockGet.mockResolvedValue({ data: METRICS });
    renderWithIntl(<CustomerMetricsSection />);
    expect(await screen.findAllByText("indisponível")).toHaveLength(2);
    expect(screen.getByText("Total de clientes")).toBeInTheDocument();
    expect(screen.getByText("Sem plano ativo")).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith("admin/customers/metrics", { params: { period: "30" } });
  });

  it("grava o período na URL", async () => {
    mockGet.mockResolvedValue({ data: METRICS });
    renderWithIntl(<CustomerMetricsSection />);
    fireEvent.change(await screen.findByLabelText("Período"), { target: { value: "90" } });
    expect(mockReplace).toHaveBeenCalledWith("/admin/clientes?period=90");
  });
});

describe("CustomerListSection", () => {
  const page = { items: [], total: 0, page: 1, limit: 20 };

  it("lê os filtros da URL e envia para a API", async () => {
    mockQuery = "search=ana&plan=NONE&status=active&page=2";
    mockGet.mockResolvedValue({ data: page });
    renderWithIntl(<CustomerListSection />);
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith("admin/customers", {
        params: { page: 2, limit: 20, search: "ana", plan: "NONE", status: "active" },
      })
    );
    expect(
      await screen.findByText("Nenhum cliente encontrado com esses filtros.")
    ).toBeInTheDocument();
  });

  it("grava o filtro na URL e volta para a página 1", async () => {
    mockQuery = "page=3";
    mockGet.mockResolvedValue({ data: page });
    renderWithIntl(<CustomerListSection />);
    fireEvent.change(await screen.findByLabelText("Situação"), { target: { value: "inactive" } });
    expect(mockReplace).toHaveBeenCalledWith("/admin/clientes?status=inactive");
  });

  it("descarta valores fora da lista permitida e troca datas invertidas", async () => {
    mockQuery = "plan=HACK&status=x&signupFrom=2026-05-02&signupTo=2026-05-01";
    mockGet.mockResolvedValue({ data: page });
    renderWithIntl(<CustomerListSection />);
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith("admin/customers", {
        params: { page: 1, limit: 20, signupFrom: "2026-05-01", signupTo: "2026-05-02" },
      })
    );
  });

  it("tenta de novo após erro", async () => {
    mockGet.mockRejectedValueOnce(new Error("x")).mockResolvedValue({ data: page });
    renderWithIntl(<CustomerListSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Ainda não há clientes cadastrados.")).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it("mostra nome e e-mail como texto puro", async () => {
    mockGet.mockResolvedValue({
      data: {
        items: [
          {
            id: "1",
            name: "<b>Ana</b>",
            email: "a@x.com",
            isActive: true,
            createdAt: "2026-01-01T00:00:00Z",
            plan: null,
          },
        ],
        total: 1,
        page: 1,
        limit: 20,
      },
    });
    renderWithIntl(<CustomerListSection />);
    expect(await screen.findByText("<b>Ana</b>")).toBeInTheDocument();
  });
});

describe("CustomerListSection: análise de cada cliente", () => {
  it("cada cliente tem um link Analisar para a página de análise", async () => {
    mockGet.mockResolvedValue({
      data: {
        items: [
          {
            id: "c1",
            name: "Cliente Um",
            email: "um@example.com",
            isActive: true,
            createdAt: "2026-12-01T12:00:00Z",
            plan: "PRO",
          },
        ],
        total: 1,
        page: 1,
        limit: 20,
      },
    });
    renderWithIntl(<CustomerListSection />);
    expect(await screen.findByRole("link", { name: "Analisar Cliente Um" })).toHaveAttribute(
      "href",
      "/admin/clientes/c1"
    );
  });
});
