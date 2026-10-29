import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import NotFound from "./not-found";

describe("app/not-found.tsx", () => {
  it("mostra o título traduzido e links para início e painel (es)", async () => {
    const { messages } = await renderWithIntl(<NotFound />, "es");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages.NotFound.title);
    expect(screen.getByRole("link", { name: messages.NotFound.home })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: messages.NotFound.dashboard })).toHaveAttribute(
      "href",
      "/dashboard"
    );
  });
});
