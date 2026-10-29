import { render, screen } from "@testing-library/react";

import { CampaignTimeline } from "./campaign-timeline";

const mockApi = jest.fn<unknown, unknown[]>();
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (...args: unknown[]) => mockApi(...args),
    post: (...args: unknown[]) => mockApi(...args),
    patch: (...args: unknown[]) => mockApi(...args),
  },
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

    expect(mockApi).not.toHaveBeenCalled();
  });
});
