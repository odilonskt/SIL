import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { MarketplaceTagsCard } from "./marketplace-tags-card";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { put: jest.fn() } }));

const put = (api as unknown as { put: jest.Mock }).put;

describe("MarketplaceTagsCard", () => {
  afterEach(() => jest.resetAllMocks());

  it("mostra um card por serviço, com o estado de cada um", () => {
    renderWithIntl(
      <MarketplaceTagsCard
        tags={[{ id: "t1", marketplace: "SHOPEE", updatedAt: "2026-11-20T00:00:00Z" }]}
        onSaved={jest.fn()}
      />
    );
    expect(screen.getByRole("heading", { name: /Shopee/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Alterar chaves de Shopee" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Configurar chaves de Amazon" })).toBeTruthy();
  });

  it("o modal de um serviço só habilita salvar com o campo obrigatório preenchido", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Configurar chaves de Mercado Livre" }));

    const dialog = screen.getByRole("dialog", { name: "Chaves de Mercado Livre" });
    const save = screen.getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription("Preencha todos os campos obrigatórios para salvar.");
    fireEvent.change(screen.getByLabelText("Seu ID de afiliado"), { target: { value: "meu-id" } });
    expect(save).toBeEnabled();
    expect(dialog).toBeTruthy();
  });

  it("salvar não mostra o segredo e abre o resultado de sucesso", async () => {
    put.mockResolvedValue({});
    const onSaved = jest.fn();
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: "Configurar chaves de Shopee" }));

    const secret = "SECRET-ABCDEFGH-9z9z";
    fireEvent.change(screen.getByLabelText("App ID"), { target: { value: "123" } });
    fireEvent.change(screen.getByLabelText("Secret"), { target: { value: secret } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const result = await screen.findByText("Chaves de Shopee salvas");
    expect(document.body.textContent ?? "").not.toContain(secret);
    expect(result).toBeTruthy();
  });
});
