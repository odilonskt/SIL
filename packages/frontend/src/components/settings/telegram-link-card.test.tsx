import { fireEvent, render, screen } from "@testing-library/react";

import { TelegramLinkCard } from "./telegram-link-card";

import api from "@/lib/api";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

async function connect(deepLink: string) {
  (api.get as jest.Mock).mockResolvedValue({ data: { linked: false } });
  (api.post as jest.Mock).mockResolvedValue({ data: { deepLink, expiresInMinutes: 10 } });
  render(<TelegramLinkCard />);
  fireEvent.click(await screen.findByRole("button", { name: "Conectar Telegram" }));
}

describe("TelegramLinkCard deep link", () => {
  it("invalido: aviso e botao Conectar mantido", async () => {
    await connect("javascript:alert(1)");
    expect(await screen.findByRole("status")).toHaveTextContent(/link seguro/);
    expect(screen.getByRole("button", { name: "Conectar Telegram" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("valido: mostra o link", async () => {
    await connect("https://t.me/bot?start=abc");
    expect(await screen.findByRole("link")).toHaveAttribute("href", "https://t.me/bot?start=abc");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
