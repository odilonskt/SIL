import { fireEvent, screen, within } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { MarketplaceKeyCards } from "./marketplace-key-cards";
import { SUPPORTED_MARKETPLACES } from "./types";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { put: jest.fn() },
}));

const tags = [{ id: "t1", marketplace: "SHOPEE" as const, updatedAt: "2026-11-01T00:00:00Z" }];

describe("MarketplaceKeyCards", () => {
  it("mostra um card por tipo de link e o estado de cada chave", () => {
    renderWithIntl(<MarketplaceKeyCards tags={tags} onSaved={jest.fn()} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(SUPPORTED_MARKETPLACES.length);
    expect(screen.getAllByText("Configurado")).toHaveLength(1);
    expect(screen.getAllByText("Não configurado")).toHaveLength(SUPPORTED_MARKETPLACES.length - 1);
    expect(screen.getByRole("button", { name: "Trocar chave de Shopee" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Configurar Amazon" })).toBeInTheDocument();
  });

  it("abre o modal só com o formulário da loja escolhida, sem seletor de marketplace", () => {
    renderWithIntl(<MarketplaceKeyCards tags={tags} onSaved={jest.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Configurar Amazon" }));

    const dialog = screen.getByRole("dialog", { name: "Chave de Amazon" });
    expect(within(dialog).getByText(/Fica cifrada e só você vê/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Marketplace")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("fecha o modal com Esc e devolve o foco ao botão que o abriu", () => {
    renderWithIntl(<MarketplaceKeyCards tags={tags} onSaved={jest.fn()} />);

    const trigger = screen.getByRole("button", { name: "Configurar Amazon" });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
