import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { MarketplaceTagsCard } from "./marketplace-tags-card";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { put: jest.fn() } }));

// jsdom não tem estes recursos, usados pelo Select do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const put = (api as unknown as { put: jest.Mock }).put;

describe("MarketplaceTagsCard", () => {
  afterEach(() => jest.resetAllMocks());

  it("o botão só habilita com o ID preenchido e o motivo fica ligado a ele", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    const save = screen.getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription("Preencha todos os campos obrigatórios para salvar.");
    fireEvent.change(screen.getByLabelText("Seu ID de afiliado"), { target: { value: "meu-id" } });
    expect(save).toBeEnabled();
  });

  it("mostra a ajuda com link seguro para a documentação da loja", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    const link = screen.getByRole("link", { name: /Onde encontrar/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("(abre em nova aba)");
  });

  it("depois de salvar mostra só a máscara e esvazia o campo", async () => {
    put.mockResolvedValue({});
    const onSaved = jest.fn();
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={onSaved} />);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("option", { name: /Shopee/ }), { key: "Enter" });

    const secret = "SECRET-ABCDEFGH-9z9z";
    fireEvent.change(await screen.findByLabelText("App ID"), { target: { value: "123" } });
    fireEvent.change(screen.getByLabelText("Secret"), { target: { value: secret } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("••••9z9z");
    expect(status).not.toHaveTextContent(secret);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(screen.getByLabelText("Secret")).toHaveValue("");
  });
});
