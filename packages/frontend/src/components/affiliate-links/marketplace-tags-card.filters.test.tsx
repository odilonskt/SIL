import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { MarketplaceTagsCard } from "./marketplace-tags-card";
import type { MarketplaceTag } from "./types";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { put: jest.fn() } }));

const tag = (marketplace: MarketplaceTag["marketplace"]): MarketplaceTag => ({
  id: marketplace,
  marketplace,
  updatedAt: "2026-12-01T00:00:00.000Z",
});

const storeButtons = () =>
  screen
    .getAllByRole("button", { name: /Configurar|Configurado/ })
    .filter((b) => b.hasAttribute("aria-haspopup"));

describe("MarketplaceTagsCard: busca e filtros", () => {
  it("mostra o progresso e as contagens dos chips", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[tag("AMAZON")]} onSaved={jest.fn()} />);
    expect(screen.getByText(/^1 de \d+ lojas configuradas$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Configuradas \(1\)$/ })).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Lojas configuradas" })).toHaveAttribute(
      "aria-valuenow",
      "1"
    );
  });

  it("chip Configuradas só lista as lojas com ID; Pendentes lista as demais", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[tag("AMAZON")]} onSaved={jest.fn()} />);
    const total = storeButtons().length;

    fireEvent.click(screen.getByRole("button", { name: /^Configuradas/ }));
    expect(storeButtons()).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Configuradas/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    fireEvent.click(screen.getByRole("button", { name: /^Pendentes/ }));
    expect(storeButtons()).toHaveLength(total - 1);
  });

  it("a busca filtra pelo nome e mostra o estado vazio quando nada bate", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar loja" }), {
      target: { value: "shopee" },
    });
    expect(storeButtons()).toHaveLength(1);

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar loja" }), {
      target: { value: "loja-que-nao-existe" },
    });
    expect(screen.getByText(/Nenhuma loja encontrada/)).toBeInTheDocument();
  });
});
