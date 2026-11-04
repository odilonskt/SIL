import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ResetPasswordForm } from "./reset-password-form";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("@/components/home/theme-toggle-button", () => ({ ThemeToggleButton: () => null }));
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("token=t1") }));

describe("ResetPasswordForm", () => {
  it("senhas divergentes: só a confirmação fica inválida e anunciada, com foco", async () => {
    renderWithIntl(<ResetPasswordForm />);
    const password = screen.getByLabelText("Nova senha");
    const confirm = screen.getByLabelText("Confirmar nova senha");
    fireEvent.change(password, { target: { value: "Nova#senha1" } });
    fireEvent.change(confirm, { target: { value: "Outra#senha1" } });

    fireEvent.click(screen.getByRole("button", { name: /Redefinir senha/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("As senhas não coincidem");
    expect(confirm).toHaveAttribute("aria-invalid", "true");
    expect(confirm.getAttribute("aria-describedby")).toContain(alert.id);
    expect(password).toHaveAttribute("aria-invalid", "false");
    await waitFor(() => expect(confirm).toHaveFocus());
  });
});
