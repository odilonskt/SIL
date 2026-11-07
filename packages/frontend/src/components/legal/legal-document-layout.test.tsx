import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { LegalDocumentLayout } from "./legal-document-layout";

const mockGet = jest.fn();
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (...args: unknown[]): Promise<unknown> => mockGet(...args) as Promise<unknown> },
}));
jest.mock("@/components/home/site-header", () => ({ SiteHeader: () => <header /> }));
jest.mock("@/components/home/site-footer", () => ({ SiteFooter: () => <footer /> }));

const sections = [
  { title: "1. Aceitação dos termos", paragraphs: ["Texto um."] },
  { title: "2. O que é o serviço", paragraphs: ["Texto dois.", "Mais um parágrafo."] },
];

function renderLayout(props: { showLastUpdated?: boolean } = {}) {
  return render(
    <LegalDocumentLayout
      title="Termos de Uso"
      documentName="Termos de Uso"
      sections={sections}
      {...props}
    />
  );
}

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockRejectedValue(new Error("offline"));
});

describe("LegalDocumentLayout (#159)", () => {
  it("tem um só h1 e as seções em h2 com id estável e numeração no título", () => {
    renderLayout();

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const h2s = screen.getAllByRole("heading", { level: 2 });
    expect(h2s.map((h) => h.id)).toEqual(["aceitacao-dos-termos", "o-que-e-o-servico"]);
    expect(h2s[0]).toHaveTextContent("1. Aceitação dos termos");
    expect(h2s[0]).toHaveClass("scroll-mt-24");
  });

  it("o índice (lateral e recolhível) aponta para o id de cada seção", () => {
    const { container } = renderLayout();

    const navs = screen.getAllByRole("navigation", { name: "Neste documento", hidden: true });
    expect(navs).toHaveLength(2);
    for (const nav of navs) {
      const hrefs = within(nav)
        .getAllByRole("link", { hidden: true })
        .map((a) => a.getAttribute("href"));
      expect(hrefs).toEqual(["#aceitacao-dos-termos", "#o-que-e-o-servico"]);
    }
    const details = container.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
  });

  it("clicar no índice leva o foco ao título da seção e recolhe o índice do mobile", async () => {
    const { container } = renderLayout();
    const details = container.querySelector("details") as HTMLDetailsElement;
    details.open = true;

    const link = within(details).getByRole("link", { name: "2. O que é o serviço" });
    fireEvent.click(link);

    await waitFor(() => expect(document.getElementById("o-que-e-o-servico")).toHaveFocus());
    expect(details.open).toBe(false);
  });

  it("'Última atualização' vem da API, não do JSX", async () => {
    mockGet.mockResolvedValue({ data: { version: 3, updatedAt: "2026-03-05T12:00:00.000Z" } });
    renderLayout({ showLastUpdated: true });

    const time = await screen.findByText(/2026/);
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("datetime", "2026-03-05T12:00:00.000Z");
    expect(mockGet).toHaveBeenCalledWith("/legal/terms");
  });

  it("se a API falhar, não escreve data nenhuma", async () => {
    renderLayout({ showLastUpdated: true });

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText(/Última atualização/)).not.toBeInTheDocument();
  });

  it("sem showLastUpdated (Privacidade) nem consulta a API", () => {
    renderLayout();
    expect(mockGet).not.toHaveBeenCalled();
  });
});
