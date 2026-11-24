import { fireEvent, render, screen } from "@testing-library/react";

import { TemplateFormDialog } from "./template-form-dialog";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn().mockResolvedValue({ data: [] }), post: jest.fn(), put: jest.fn() },
}));

const product = { id: "p1", name: "Fone Bluetooth", description: "Fone sem fio" };

function open(): void {
  render(
    <TemplateFormDialog
      open
      onOpenChange={() => undefined}
      previewProduct={product}
      onCreated={() => undefined}
    />
  );
}

describe("TemplateFormDialog: variáveis do backend", () => {
  it("lista só as variáveis em chave simples que o backend aceita", () => {
    open();
    const list = screen.getByText(/Placeholders disponíveis:/).textContent ?? "";
    expect(list).toContain("{nome}");
    expect(list).toContain("{preco_original}");
    expect(list).not.toContain("{{");
    expect(list).not.toContain("productName");
  });

  it("a prévia troca {nome} e {preco} e deixa literal o que não conhece", () => {
    open();
    fireEvent.change(screen.getByLabelText("Texto"), {
      target: { value: "🔥 {nome} por {preco} {inexistente}" },
    });
    expect(screen.getByText("🔥 Fone Bluetooth por R$ 129,90 {inexistente}")).toBeTruthy();
  });
});
