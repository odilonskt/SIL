import { render, screen } from "@testing-library/react";

import {
  Skeleton,
  SkeletonCard,
  SkeletonList,
  SkeletonPageHeader,
  SkeletonRegion,
  SkeletonStatGrid,
  SkeletonTable,
  SkeletonText,
} from "./skeleton";

const LITERAL_COLOR = /\b(?:bg|text|border)-(?:gray|slate|zinc|neutral|stone|white|black)\b/;

describe("Skeleton (bloco decorativo)", () => {
  it("fica oculto para leitor de tela, respeita movimento reduzido e usa token semântico", () => {
    const { container } = render(<Skeleton className="h-4" />);
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el).toHaveAttribute("data-slot", "skeleton");
    // O brilho vive na utility, que só anima sem `prefers-reduced-motion`.
    expect(el.className).toContain("skeleton-shimmer");
    expect(el.className).toContain("bg-muted");
    expect(el.className).not.toMatch(LITERAL_COLOR);
  });
});

describe("SkeletonRegion", () => {
  it("é um status ocupado com um único texto acessível", () => {
    render(
      <SkeletonRegion>
        <SkeletonStatGrid count={3} />
        <SkeletonList count={2} action />
        <SkeletonTable rows={2} columns={3} />
      </SkeletonRegion>
    );
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(region).toHaveTextContent(/^Carregando…$/);
  });

  it("aceita um rótulo traduzido", () => {
    render(<SkeletonRegion label="Loading…" />);
    expect(screen.getByRole("status")).toHaveTextContent(/^Loading…$/);
  });

  it("todo bloco interno é aria-hidden", () => {
    const { container } = render(
      <SkeletonRegion>
        <SkeletonPageHeader action />
        <SkeletonCard />
        <SkeletonText />
        <SkeletonList variant="divided" />
      </SkeletonRegion>
    );
    const blocks = container.querySelectorAll("[data-slot='skeleton']");
    expect(blocks.length).toBeGreaterThan(5);
    blocks.forEach((el) => expect(el.closest("[aria-hidden='true']")).not.toBeNull());
  });
});

describe("compostos", () => {
  it.each([
    ["SkeletonStatGrid", <SkeletonStatGrid key="a" count={4} />],
    ["SkeletonCard", <SkeletonCard key="b" />],
    ["SkeletonList", <SkeletonList key="c" />],
    ["SkeletonTable", <SkeletonTable key="d" />],
    ["SkeletonPageHeader", <SkeletonPageHeader key="e" action />],
    ["SkeletonText", <SkeletonText key="f" />],
  ])("%s é decorativo: sem role, sem texto, sem número e sem cor literal", (_n, node) => {
    const { container } = render(node);
    expect(container.querySelector("[role]")).toBeNull();
    expect(container.textContent).toBe("");
    expect(container.innerHTML).not.toMatch(LITERAL_COLOR);
    expect((container.firstChild as HTMLElement).getAttribute("aria-hidden")).toBe("true");
  });

  it("a grade de métricas usa as colunas responsivas pedidas", () => {
    const { container, rerender } = render(<SkeletonStatGrid count={3} />);
    expect((container.firstChild as HTMLElement).className).toContain("sm:grid-cols-3");
    expect(container.querySelectorAll("[data-slot='skeleton']")).toHaveLength(9);
    rerender(<SkeletonStatGrid count={4} />);
    expect((container.firstChild as HTMLElement).className).toContain("lg:grid-cols-4");
    rerender(<SkeletonStatGrid count={2} />);
    expect((container.firstChild as HTMLElement).className).toContain("sm:grid-cols-2");
  });

  it("a tabela tem cabeçalho + linhas e colunas fluidas (sem largura fixa)", () => {
    const { container } = render(<SkeletonTable rows={3} columns={5} />);
    expect(container.querySelectorAll("[data-slot='skeleton']")).toHaveLength(5 + 3 * 5);
    expect(container.innerHTML).toContain("repeat(5, minmax(0, 1fr))");
  });
});
