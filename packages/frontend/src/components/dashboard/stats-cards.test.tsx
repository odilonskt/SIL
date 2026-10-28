import { fireEvent, render, screen, within } from "@testing-library/react";

import { StatsCards } from "./stats-cards";

const mockGet = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url) },
}));

const TOTALS = {
  users: 10,
  activeUsers: 8,
  products: 5,
  feedbacks: 20,
  categories: 2,
  likes: 3,
  views: 100,
  averageRating: 4.5,
};

describe("StatsCards", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("falha mostra alerta dentro da seção, sem esqueletos", async () => {
    mockGet.mockRejectedValue(new Error("Network Error"));
    const { container } = render(<StatsCards />);

    const section = screen.getByRole("region", { name: "Estatísticas do sistema" });
    const alert = await within(section).findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar as estatísticas.");
    expect(within(section).getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
  });

  it("tentar novamente refaz GET /analytics/dashboard e mostra os cartões", async () => {
    mockGet.mockRejectedValueOnce(new Error("Network Error"));
    mockGet.mockResolvedValueOnce({ data: { totals: TOTALS } });
    render(<StatsCards />);

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Total de Feedback")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet).toHaveBeenCalledWith("/analytics/dashboard");
  });
});
