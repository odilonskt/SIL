import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../messages/pt.json";

import NotFound from "./not-found";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));
jest.mock("@/components/home/site-header", () => ({
  SiteHeader: () => <header>cabeçalho</header>,
}));
jest.mock("@/components/home/site-footer", () => ({
  SiteFooter: () => <footer>rodapé</footer>,
}));

describe("not-found.tsx", () => {
  it("mostra o 404 de marca com link para a Home, dentro do main do skip link", async () => {
    render(await NotFound());

    expect(screen.getByRole("heading", { name: pt.States.notFoundTitle })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: pt.States.status.home })).toHaveAttribute("href", "/");
    expect(screen.getByRole("main")).toHaveAttribute("id", "conteudo-principal");
    expect(screen.getByText("cabeçalho")).toBeInTheDocument();
    expect(screen.getByText("rodapé")).toBeInTheDocument();
  });
});
