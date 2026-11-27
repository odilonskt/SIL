import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { OAuthButtons } from "./oauth-buttons";

describe("OAuthButtons", () => {
  it("empilhado mostra 'Continuar com Google' traduzido", () => {
    renderWithIntl(<OAuthButtons layout="stacked" />, "en");

    expect(screen.getByText("Continue with Google")).toBeInTheDocument();
  });

  it("compacto mostra só o nome do provedor", () => {
    renderWithIntl(<OAuthButtons />, "en");

    expect(screen.getByText("Google")).toBeInTheDocument();
  });
});
