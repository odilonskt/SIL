import { fireEvent, screen, waitFor } from "@testing-library/react";

import * as client from "@/lib/api";
import { expectNoA11yViolations } from "@/test-utils/axe";
import { renderWithIntl } from "@/test-utils/intl";

import { CategoryBreakdown } from "./category-breakdown";

jest.mock("@/lib/api", () => ({ getClicksByCategory: jest.fn() }));

const categories = jest.mocked(client.getClicksByCategory);

beforeEach(() => {
  jest.resetAllMocks();
});

describe("CategoryBreakdown", () => {
  it("carregando: esqueleto e região de anúncio", () => {
    categories.mockReturnValue(new Promise(() => undefined));
    const { container } = renderWithIntl(<CategoryBreakdown />);
    expect(container.querySelectorAll("[class*='animate-pulse']").length).toBeGreaterThan(0);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("com dados: uma linha por categoria, com cliques e percentual", async () => {
    categories.mockResolvedValue([
      { categoryId: "c1", category: "Casa", clickCount: 6 },
      { categoryId: "c2", category: "Moda", clickCount: 2 },
    ]);
    const { container } = renderWithIntl(<CategoryBreakdown />);
    expect(await screen.findByText("Casa")).toBeInTheDocument();
    expect(screen.getByText("Moda")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText(/75\.0%/)).toBeInTheDocument();
    expect(screen.getByText(/25\.0%/)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it("vazio: mensagem real, sem lista nem números inventados", async () => {
    categories.mockResolvedValue([]);
    renderWithIntl(<CategoryBreakdown />);
    await waitFor(() => expect(screen.queryByRole("listitem")).not.toBeInTheDocument());
    expect(await screen.findByText(/Gere cliques|Generate clicks/)).toBeInTheDocument();
  });

  it("erro: mostra alerta e o botão tenta de novo", async () => {
    categories.mockRejectedValueOnce(new Error("boom"));
    categories.mockResolvedValueOnce([{ categoryId: "c1", category: "Casa", clickCount: 1 }]);
    renderWithIntl(<CategoryBreakdown />);
    const alert = await screen.findByRole("alert");
    expect(alert).not.toHaveTextContent("boom");
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Casa")).toBeInTheDocument();
    expect(categories).toHaveBeenCalledTimes(2);
  });
});
