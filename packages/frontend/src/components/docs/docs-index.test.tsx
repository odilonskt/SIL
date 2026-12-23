import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import pt from "../../../messages/pt.json";

import { DocsIndex } from "./docs-index";

const groups = [
  {
    key: "promote" as const,
    pages: [
      { url: "/docs/automacoes", title: "Automações", description: "Publicação automática" },
      { url: "/docs/links", title: "Links de afiliado", description: "Gerar e rastrear" },
    ],
  },
];

it("filtra sem acento, mostra o estado vazio e limpa a busca", () => {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <DocsIndex groups={groups} />
    </NextIntlClientProvider>
  );
  const input = screen.getByRole("searchbox", { name: pt.DocsIndex.searchLabel });

  fireEvent.change(input, { target: { value: "publicacao" } });
  expect(screen.getByRole("link", { name: /Automações/ })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Links de afiliado/ })).not.toBeInTheDocument();

  fireEvent.change(input, { target: { value: "xyz" } });
  expect(screen.getByRole("heading", { name: pt.DocsIndex.emptyTitle })).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: pt.DocsIndex.clear }));
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  expect(screen.getAllByRole("link")).toHaveLength(2);
});
