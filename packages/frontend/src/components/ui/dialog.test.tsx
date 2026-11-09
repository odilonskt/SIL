import { render, screen } from "@testing-library/react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

function renderDialog(closeLabel?: string) {
  render(
    <Dialog open>
      <DialogContent closeLabel={closeLabel}>
        <DialogTitle>Título</DialogTitle>
        <DialogDescription>Descrição</DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

describe("DialogContent", () => {
  it("limita a altura e rola em telas baixas", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("max-h-[90dvh]", "overflow-y-auto");
  });

  it("botão de fechar tem nome acessível padrão e aceita texto traduzido", () => {
    renderDialog();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeInTheDocument();
  });

  it("usa closeLabel quando informado e alvo de toque maior", () => {
    renderDialog("Close");
    const close = screen.getByRole("button", { name: "Close" });
    expect(close).toHaveClass("end-4", "p-2", "pointer-coarse:p-3");
  });
});
