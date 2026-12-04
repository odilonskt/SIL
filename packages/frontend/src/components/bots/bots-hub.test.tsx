import { render, screen, waitFor } from "@testing-library/react";

import { BotsHub } from "./bots-hub";

const get = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string) => get(url) },
}));

const connection = (id: string, platform: string) => ({
  id,
  platform,
  label: `bot ${id}`,
  isActive: true,
  createdAt: "2026-11-01T00:00:00Z",
  user: { id: "u1", name: "Ana", email: "ana@example.com" },
});

describe("BotsHub", () => {
  beforeEach(() => get.mockReset());

  it("lista todos os tipos de bot com link para a página de cada canal", () => {
    get.mockResolvedValue({ data: [] });
    render(<BotsHub />);

    for (const title of [
      "Telegram",
      "Discord",
      "WhatsApp em grupos",
      "WhatsApp (envio assistido)",
      "Bots prontos",
    ]) {
      expect(screen.getByRole("link", { name: (name) => name.includes(title) })).toBeTruthy();
    }
    expect(screen.getByRole("link", { name: /Telegram/ }).getAttribute("href")).toBe(
      "/bots/telegram"
    );
    expect(screen.getByRole("link", { name: /Discord/ }).getAttribute("href")).toBe(
      "/bots/discord"
    );
    expect(screen.getByRole("link", { name: /WhatsApp em grupos/ }).getAttribute("href")).toBe(
      "/bots/whatsapp"
    );
  });

  it("conta os bots de cada canal a partir das conexões do usuário", async () => {
    get.mockImplementation((url: string) => {
      if (url === "/automation/connections") {
        return Promise.resolve({
          data: [
            connection("a", "TELEGRAM"),
            connection("b", "TELEGRAM"),
            connection("c", "DISCORD"),
          ],
        });
      }
      return Promise.resolve({ data: [] });
    });
    render(<BotsHub />);

    expect(await screen.findByText("2 conectados")).toBeTruthy();
    expect(screen.getByText("1 conectado")).toBeTruthy();
  });

  it("diz 'Indisponível no seu plano' quando o WhatsApp em grupos responde 403", async () => {
    get.mockImplementation((url: string) => {
      if (url === "/zapi/connections") {
        return Promise.reject(Object.assign(new Error("forbidden"), { response: { status: 403 } }));
      }
      return Promise.resolve({ data: [] });
    });
    render(<BotsHub />);

    await waitFor(() => expect(screen.getByText("Indisponível no seu plano")).toBeTruthy());
  });
});
