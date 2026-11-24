import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ConfirmDialog } from "./confirm-dialog";

function renderDialog(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  renderWithIntl(
    <ConfirmDialog
      open
      title="Trocar papel de Ana?"
      description="Ana passará a ser ANALYST."
      confirmLabel="Confirmar"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    />
  );
  return { onConfirm, onCancel };
}

describe("ConfirmDialog", () => {
  it("liga título e descrição ao diálogo", () => {
    renderDialog();

    const dialog = screen.getByRole("dialog", { name: "Trocar papel de Ana?" });
    expect(dialog).toHaveAccessibleDescription("Ana passará a ser ANALYST.");
  });

  it("põe o foco inicial em Cancelar", () => {
    renderDialog();

    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  });

  it("Escape chama onCancel", () => {
    const { onCancel, onConfirm } = renderDialog();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Cancelar chama onCancel e Confirmar chama onConfirm", () => {
    const { onCancel, onConfirm } = renderDialog({ confirmLabel: "Trocar papel" });

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Trocar papel" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("com isPending o botão de confirmar fica desabilitado", () => {
    renderDialog({ isPending: true });

    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  });
});
