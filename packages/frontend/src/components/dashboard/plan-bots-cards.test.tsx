import { fireEvent, screen } from "@testing-library/react";

import { zapiApi } from "@/components/zapi/zapi-api";
import * as client from "@/lib/api";
import { expectNoA11yViolations } from "@/test-utils/axe";
import { renderWithIntl } from "@/test-utils/intl";

import { BotsCard } from "./bots-card";
import { PlanCard } from "./plan-card";

jest.mock("@/lib/api", () => ({ getMySubscription: jest.fn() }));
jest.mock("@/components/zapi/zapi-api", () => ({ zapiApi: { listConnections: jest.fn() } }));

const subscription = jest.mocked(client.getMySubscription);
const connections = jest.mocked(zapiApi.listConnections);

const paid = {
  subscription: {
    status: "ACTIVE" as const,
    startedAt: null,
    expiresAt: null,
    plan: { id: "p1", tier: "PRO" as const, name: "Profissional" },
  },
  payments: [],
};

beforeEach(() => jest.resetAllMocks());

describe("PlanCard", () => {
  it("plano pago: nome, situação e link para gerenciar", async () => {
    subscription.mockResolvedValue(paid as never);
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByText("Profissional")).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gerenciar plano" })).toHaveAttribute(
      "href",
      "/settings/billing"
    );
    await expectNoA11yViolations(container);
  });

  it("FREE ou sem assinatura: convida a assinar", async () => {
    subscription.mockResolvedValue({ subscription: null, payments: [] });
    renderWithIntl(<PlanCard />);

    expect(await screen.findByText("Sem plano ativo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assinar um plano" })).toBeInTheDocument();
  });

  it("erro: alerta curto e retry que busca de novo, sem dado inventado", async () => {
    subscription.mockRejectedValueOnce(new Error("boom 500")).mockResolvedValue(paid as never);
    const { container } = renderWithIntl(<PlanCard />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar seu plano"
    );
    expect(container).not.toHaveTextContent("boom 500");
    expect(screen.queryByRole("link")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Profissional")).toBeInTheDocument();
    expect(subscription).toHaveBeenCalledTimes(2);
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
});
