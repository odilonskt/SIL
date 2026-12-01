import { screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ThemeToggleButton } from "./theme-toggle-button";

const theme = { value: "dark" };
jest.mock("next-themes", () => ({
  useTheme: () => ({ theme: theme.value, setTheme: jest.fn() }),
}));

describe("ThemeToggleButton", () => {
  it("o nome do botão diz o tema atual, no idioma da página", async () => {
    theme.value = "dark";
    renderWithIntl(<ThemeToggleButton />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Tema: Escuro" })).toBeTruthy());
  });

  it("em inglês, o nome sai em inglês (não fica preso ao português)", async () => {
    theme.value = "system";
    renderWithIntl(<ThemeToggleButton />, "en");
    await waitFor(() => expect(screen.getByRole("button", { name: "Theme: System" })).toBeTruthy());
  });
});
