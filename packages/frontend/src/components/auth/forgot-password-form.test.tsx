import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ForgotPasswordForm } from "./forgot-password-form";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("@/components/home/theme-toggle-button", () => ({ ThemeToggleButton: () => null }));

describe("ForgotPasswordForm", () => {
  it("e-mail vazio: aria-invalid, aria-describedby para role=alert e foco no campo", async () => {
    renderWithIntl(<ForgotPasswordForm />);
    const email = screen.getByLabelText("Email");

    fireEvent.click(screen.getByRole("button", { name: /Enviar link/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("E-mail inválido");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email.getAttribute("aria-describedby")).toContain(alert.id);
    await waitFor(() => expect(email).toHaveFocus());
  });

  it("corrigido o e-mail, o erro some", async () => {
    renderWithIntl(<ForgotPasswordForm />);
    const email = screen.getByLabelText("Email");
    fireEvent.click(screen.getByRole("button", { name: /Enviar link/ }));
    await screen.findByRole("alert");

    fireEvent.change(email, { target: { value: "a@b.com" } });

    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "false"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
