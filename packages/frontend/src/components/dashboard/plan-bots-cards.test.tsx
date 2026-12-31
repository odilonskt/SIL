import { act, fireEvent, screen } from "@testing-library/react";

import { zapiApi } from "@/components/zapi/zapi-api";
import * as client from "@/lib/api";
import { expectNoA11yViolations } from "@/test-utils/axe";
import { renderWithIntl } from "@/test-utils/intl";

import { BotsCard } from "./bots-card";
import { PlanCard } from "./plan-card";

jest.mock("@/lib/api", () => ({ getMySubscription: jest.fn(), getPlans: jest.fn() }));
jest.mock("@/components/zapi/zapi-api", () => ({ zapiApi: { listConnections: jest.fn() } }));

const subscription = jest.mocked(client.getMySubscription);
const plans = jest.mocked(client.getPlans);
const connections = jest.mocked(zapiApi.listConnections);

const plan = (id: string, tier: string, billingCycle: string, priceInCents: number | null) =>
  ({ id, name: id, tier, billingCycle, priceInCents }) as never;
const catalog = [
  plan("Grátis", "FREE", "MONTHLY", 0),
  plan("Anual", "STARTER", "YEARLY", 10000),
  plan("Mensal caro", "PRO", "MONTHLY", 5990),
  plan("Mensal barato", "STARTER", "MONTHLY", 2990),
];

const paid = (over: object = {}, expiresAt: string | null = null) =>
  ({
    subscription: {
      status: "ACTIVE" as const,
      startedAt: null,
      expiresAt,
      plan: {
        id: "p1",
        tier: "PRO" as const,
        name: "Profissional",
        billingCycle: "MONTHLY" as const,
        priceInCents: 5990,
        ...over,
      },
    },
    payments: [],
  }) as never;

beforeEach(() => {
  jest.resetAllMocks();
  plans.mockResolvedValue(catalog);
});

describe("PlanCard", () => {
  afterEach(() => jest.restoreAllMocks());

  it("perto do vencimento a ação vira renovar, já no plano certo", async () => {
    subscription.mockResolvedValue(paid({}, new Date(Date.now() + 86_400_000).toISOString()));
    renderWithIntl(<PlanCard />);

    expect(await screen.findByRole("link", { name: "Renovar plano" })).toHaveAttribute(
      "href",
      "/settings/billing?plan=PRO"
    );
  });

  it("com plano: nome, valor e ciclo em texto, vencimento e link para gerenciar", async () => {
    jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-01T12:00:00.000Z"));
    subscription.mockResolvedValue(paid({}, "2026-12-15T12:00:00.000Z"));
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByText("Profissional")).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(container).toHaveTextContent(/R\$\s59,90 por mês · vence em 15\/12\/2026/);
    expect(screen.getByRole("link", { name: "Gerenciar plano" })).toHaveAttribute(
      "href",
      "/settings/billing"
    );
    expect(container).not.toHaveTextContent("A partir de");
    await expectNoA11yViolations(container);
  });

  it("teste grátis do cadastro: mostra até quando vai o teste, sem preço", async () => {
    const trial = paid({}, "2026-12-26T12:00:00.000Z") as unknown as {
      subscription: { trial: boolean };
    };
    trial.subscription.trial = true;
    subscription.mockResolvedValue(trial as never);
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByText("Profissional")).toBeInTheDocument();
    expect(container).toHaveTextContent("Teste grátis até 26/12/2026");
    expect(container).not.toHaveTextContent("R$");
    expect(container).not.toHaveTextContent("vence");
    await expectNoA11yViolations(container);
  });

  it("plano anual mostra por ano; sem vencimento não mostra data", async () => {
    subscription.mockResolvedValue(paid({ billingCycle: "YEARLY", priceInCents: 59900 }));
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByText("Profissional")).toBeInTheDocument();
    expect(container).toHaveTextContent(/R\$\s599,00 por ano/);
    expect(container).not.toHaveTextContent("vence");
  });

  it("plano sem preço (sob consulta): não inventa valor", async () => {
    subscription.mockResolvedValue(paid({ priceInCents: null }));
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByText("Sob consulta")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("R$");
  });

  it("sem assinatura: A partir de o menor mensal pago da API e link para os planos", async () => {
    subscription.mockResolvedValue({ subscription: null, payments: [] });
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByText("Sem plano ativo")).toBeInTheDocument();
    expect(container).toHaveTextContent(/A partir de R\$\s29,90 por mês/);
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/precos");
    expect(screen.queryByRole("link", { name: "Gerenciar plano" })).toBeNull();
    await expectNoA11yViolations(container);
  });

  it("plano FREE conta como sem plano", async () => {
    subscription.mockResolvedValue(paid({ tier: "FREE", name: "Grátis", priceInCents: 0 }));
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByRole("link", { name: "Ver planos" })).toBeInTheDocument();
    expect(container).toHaveTextContent("A partir de R$");
  });

  it("sem plano e sem nenhum plano pago na API: só o botão, sem valor", async () => {
    subscription.mockResolvedValue({ subscription: null, payments: [] });
    plans.mockResolvedValue([catalog[0], catalog[1]]);
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByRole("link", { name: "Ver planos" })).toBeInTheDocument();
    expect(container).not.toHaveTextContent("R$");
  });

  it("erro só em /payments/plans: sem valor, mas o botão Ver planos continua", async () => {
    subscription.mockResolvedValue({ subscription: null, payments: [] });
    plans.mockRejectedValue(new Error("boom 500"));
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByRole("link", { name: "Ver planos" })).toHaveAttribute(
      "href",
      "/precos"
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(container).not.toHaveTextContent("R$");
  });

  it("carregando: esqueleto sem texto de valor", async () => {
    const gate: { release?: (reason: Error) => void } = {};
    const pending = new Promise<never>((_, reject) => {
      gate.release = reject;
    });
    subscription.mockReturnValue(pending);
    const { container } = renderWithIntl(<PlanCard />);

    expect(container.querySelectorAll("[data-slot='skeleton']")).toHaveLength(3);
    expect(container).not.toHaveTextContent("R$");
    // A leitura em voo é compartilhada com o guia: encerra para não vazar para o próximo teste.
    await act(async () => {
      gate.release?.(new Error("fim"));
      await pending.catch(() => undefined);
    });
  });

  it("erro na assinatura: alerta curto e retry que busca de novo, sem dado inventado", async () => {
    subscription.mockRejectedValueOnce(new Error("boom 500")).mockResolvedValue(paid());
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar seu plano"
    );
    expect(container).not.toHaveTextContent("boom 500");
    expect(screen.queryByRole("link")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Profissional")).toBeInTheDocument();
    expect(subscription).toHaveBeenCalledTimes(2);
    expect(plans).toHaveBeenCalledTimes(1);
  });
});

describe("BotsCard", () => {
  it("com conexão ativa: conectado, aviso de limites e link para os bots", async () => {
    connections.mockResolvedValue([{ id: "c1", label: "Grupo", isActive: true, createdAt: "" }]);
    const { container } = renderWithIntl(<BotsCard />);

    expect(await screen.findByText("Conectado")).toBeInTheDocument();
    expect(screen.getByText(/reduzem o risco, não garantem/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir bots" })).toHaveAttribute("href", "/bots");
    await expectNoA11yViolations(container);
  });

  it("sem conexão ativa: desconectado", async () => {
    connections.mockResolvedValue([{ id: "c1", label: "Grupo", isActive: false, createdAt: "" }]);
    renderWithIntl(<BotsCard />);

    expect(await screen.findByText("Desconectado")).toBeInTheDocument();
  });

  it("erro: alerta e retry", async () => {
    connections.mockRejectedValueOnce(new Error("x")).mockResolvedValue([]);
    renderWithIntl(<BotsCard />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Desconectado")).toBeInTheDocument();
  });

  it("403 (plano sem o recurso): aviso calmo do plano, sem alerta de erro nem retry", async () => {
    connections.mockRejectedValue(
      Object.assign(new Error("forbidden"), { isAxiosError: true, response: { status: 403 } })
    );
    renderWithIntl(<BotsCard />);

    expect(await screen.findByText("Disponível nos planos com automação.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir bots" })).toBeInTheDocument();
  });
});
