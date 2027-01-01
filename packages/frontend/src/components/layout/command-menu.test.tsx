import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";

import pt from "../../../messages/pt.json";

import { CommandMenu } from "./command-menu";
import { OPEN_COMMAND_MENU } from "./open-command-menu";

const push = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/dashboard",
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));

// O cmdk usa as duas, que o jsdom não tem.
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};

const text = { open: "Ir para", title: "Ir para uma tela", placeholder: "Nome", empty: "Nada" };

function renderMenu(role = "USER") {
  (useAuth as jest.Mock).mockReturnValue({ user: { id: "1", role } });
  return render(
    <NextIntlClientProvider locale="pt" messages={{ ...pt, CommandMenu: text }}>
      <button type="button">outro</button>
      <CommandMenu />
    </NextIntlClientProvider>
  );
}

function openFromSidebar() {
  act(() => {
    window.dispatchEvent(new Event(OPEN_COMMAND_MENU));
  });
}

describe("CommandMenu", () => {
  it.each(["ctrlKey", "metaKey"])(
    "abre com %s+K e Esc devolve o foco de onde veio",
    async (mod) => {
      renderMenu();
      const other = screen.getByRole("button", { name: "outro" });
      other.focus();
      fireEvent.keyDown(other, { key: "k", [mod]: true });

      expect(screen.getByRole("dialog", { name: text.title })).toBeInTheDocument();
      const input = screen.getByRole("combobox");
      expect(input).toHaveFocus();

      fireEvent.keyDown(input, { key: "Escape" });
      await waitFor(() => expect(other).toHaveFocus());
      expect(screen.queryByRole("dialog")).toBeNull();
    }
  );

  it("não desenha um segundo botão de busca no topo: quem abre é o menu lateral", () => {
    renderMenu();
    expect(screen.queryByRole("button", { name: text.open })).toBeNull();
  });

  it("busca sem acento acha a tela e Enter navega", () => {
    renderMenu();
    openFromSidebar();
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "relatorios" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/reports");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("abre pelo evento do menu lateral", () => {
    renderMenu();
    act(() => {
      window.dispatchEvent(new Event(OPEN_COMMAND_MENU));
    });
    expect(screen.getByRole("dialog", { name: text.title })).toBeInTheDocument();
  });

  it("filtra por papel como o menu lateral", () => {
    const users = pt.Nav.navItems.users;
    const { unmount } = renderMenu("USER");
    openFromSidebar();
    expect(screen.queryByRole("option", { name: users })).toBeNull();
    unmount();

    renderMenu("ADMIN");
    openFromSidebar();
    expect(screen.getByRole("option", { name: users })).toBeInTheDocument();
  });
});
