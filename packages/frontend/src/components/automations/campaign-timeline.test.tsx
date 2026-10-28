import { render, screen } from "@testing-library/react";

import api from "@/lib/api";

import { CampaignTimeline } from "./campaign-timeline";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

describe("CampaignTimeline", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("diz que o histórico de execuções ainda não está disponível", () => {
    render(<CampaignTimeline />);

    expect(screen.getByRole("heading", { name: "Timeline de Campanhas" })).toBeInTheDocument();
    expect(
      screen.getByText("O histórico de execuções ainda não está disponível.")
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByText(/em andamento/i)).not.toBeInTheDocument();
  });

  it("não tem botões sem ação", () => {
    render(<CampaignTimeline />);

    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText(/Pausar|Publicar agora|Detalhes/)).not.toBeInTheDocument();
  });

  it("não chama a API", () => {
    render(<CampaignTimeline />);

    expect(api.get).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
    expect(api.patch).not.toHaveBeenCalled();
  });
});
