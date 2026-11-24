import { fireEvent, render, screen } from "@testing-library/react";

import { FeedbackDialog } from "./feedback-dialog";

describe("FeedbackDialog", () => {
  it.each(["success", "error"] as const)("mostra título, descrição e selo %s", (variant) => {
    render(
      <FeedbackDialog
        open
        onOpenChange={jest.fn()}
        variant={variant}
        title="Resultado"
        description="Detalhe"
        actionLabel="Entendi"
      />
    );
    expect(screen.getByRole("dialog", { name: "Resultado" })).toHaveTextContent("Detalhe");
    expect(document.querySelector(`[data-variant="${variant}"] svg`)).toHaveAttribute(
      "aria-hidden",
      "true"
    );
  });

  it("o botão fecha o modal", () => {
    const onOpenChange = jest.fn();
    render(
      <FeedbackDialog
        open
        onOpenChange={onOpenChange}
        variant="success"
        title="Ok"
        actionLabel="Entendi"
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
