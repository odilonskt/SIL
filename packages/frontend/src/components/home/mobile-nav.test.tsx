import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { MobileNav } from "./mobile-nav";

const links = [
  { href: "#como-funciona", label: "Como funciona" },
  { href: "#integracoes", label: "Marketplaces e canais" },
  { href: "/docs", label: "Documentação" },
  { href: "/blog", label: "Blog" },
];

function renderNav(side?: "left" | "right") {
  return render(
    <MobileNav
      menuLabel="Abrir menu"
      title="Menu"
      links={links}
      login={{ href: "/login", label: "Entrar" }}
      register={{ href: "/register", label: "Cadastrar" }}
      side={side}
    >
      <button type="button">Idioma</button>
    </MobileNav>
  );
}

describe("MobileNav", () => {
  it("tem um botão com nome acessível e o painel começa fechado", () => {
    renderNav();
    const trigger = screen.getByRole("button", { name: "Abrir menu" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("abre o painel com todos os destinos, o slot de idioma, Entrar e Cadastrar", () => {
    renderNav();
    const trigger = screen.getByRole("button", { name: "Abrir menu" });
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Menu" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const nav = within(dialog).getByRole("navigation", { name: "Menu" });
    for (const { href, label } of links) {
      expect(within(nav).getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(within(dialog).getByRole("link", { name: "Entrar" })).toHaveAttribute("href", "/login");
    expect(within(dialog).getByRole("link", { name: "Cadastrar" })).toHaveAttribute(
      "href",
      "/register"
    );
    expect(within(dialog).getByRole("button", { name: "Idioma" })).toBeInTheDocument();
  });

  it("Esc fecha o painel e devolve o foco ao botão", async () => {
    renderNav();
    const trigger = screen.getByRole("button", { name: "Abrir menu" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("fechar pelo link de destino também fecha o painel", async () => {
    renderNav();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    fireEvent.click(screen.getByRole("link", { name: "Como funciona" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("abre do lado final do texto: direita em LTR, esquerda em RTL", () => {
    const { unmount } = renderNav();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    expect(screen.getByRole("dialog")).toHaveClass("right-0");
    unmount();

    renderNav("left");
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    expect(screen.getByRole("dialog")).toHaveClass("left-0");
  });
});
