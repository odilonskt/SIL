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
  it("oferece só as variáveis em chave simples que o backend aceita, como botões", () => {
    open();
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent ?? "")
      .filter((text) => /^\{\w+\}$/.test(text));
    expect(names).toEqual([
      "{nome}",
      "{preco}",
      "{preco_original}",
      "{desconto}",
      "{link}",
      "{cupom}",
      "{validade}",
      "{marketplace}",
    ]);
  });

  it("o botão insere a variável na posição do cursor e o contador acompanha o texto", () => {
    open();
    const field = screen.getByLabelText<HTMLTextAreaElement>("Texto");
    fireEvent.change(field, { target: { value: "Oferta  agora" } });
    field.setSelectionRange(7, 7);

    fireEvent.click(screen.getByRole("button", { name: "{nome}" }));

    expect(field.value).toBe("Oferta {nome} agora");
    expect(screen.getByText(/19 caracteres/)).toBeInTheDocument();
  });

  it("o botão substitui o trecho selecionado", () => {
    open();
    const field = screen.getByLabelText<HTMLTextAreaElement>("Texto");
    fireEvent.change(field, { target: { value: "Compre XXX hoje" } });
    field.setSelectionRange(7, 10);

    fireEvent.click(screen.getByRole("button", { name: "{link}" }));

    expect(field.value).toBe("Compre {link} hoje");
  });

  it("a prévia troca {nome} e {preco} e deixa literal o que não conhece", () => {
    open();
    fireEvent.change(screen.getByLabelText("Texto"), {
      target: { value: "🔥 {nome} por {preco} {inexistente}" },
    });
    expect(screen.getByText("🔥 Fone Bluetooth por R$ 129,90 {inexistente}")).toBeTruthy();
  });
});
