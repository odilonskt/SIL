import { readFileSync } from "node:fs";
import path from "node:path";

import { render } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { BRAND_COLORS } from "./integration-brands";
import { IntegrationsSection } from "./integrations-section";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));

const LOCALES = ["pt", "en", "es", "ja", "ko", "zh", "ar"];
const OTHER_BRANDS = [
  "Telegram",
  "Discord",
  "Instagram",
  "Postiz",
  "WeChat",
  "Weibo",
  "VK",
  "LINE",
  "Notion",
  "Awin",
  "Amazon",
  "Mercado",
];
const CHANNEL_LABELS: Record<string, string> = {
  telegram: "Telegram",
  discord: "Discord",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  x: "X",
  wechat: "WeChat",
  weibo: "Weibo",
  vk: "VK",
  line: "LINE",
  notion: "Notion",
};

const rgb = (hex: string): string =>
  `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

// QA: a nota de custo e as cores renderizadas, medidas no DOM (a seção é um server component, sem hidratação).
describe("QA integracoes: nota de custo e cor renderizada", () => {
  it.each(LOCALES)("nota em %s cita só X e WhatsApp (nenhuma outra marca)", (l) => {
    const note = (
      JSON.parse(readFileSync(path.resolve(__dirname, `../../../messages/${l}.json`), "utf8")) as {
        Integrations: { channelsPaidNote: string };
      }
    ).Integrations.channelsPaidNote;
    expect(note).toMatch(/\bX\b/);
    expect(note).toContain("WhatsApp");
    for (const brand of OTHER_BRANDS) {
      expect(note).not.toContain(brand);
    }
  });

  it("cada ícone com cor no mapa renderiza exatamente essa cor; os sem cor ficam neutros", async () => {
    const { container } = render(await IntegrationsSection());
    const badges = Array.from(container.querySelectorAll<HTMLElement>('[class~="group/badge"]'));
    const labelOf = (id: string): string =>
      id in CHANNEL_LABELS
        ? CHANNEL_LABELS[id]
        : (pt.Integrations.stores as Record<string, string>)[id];
    const find = (label: string): HTMLElement | undefined =>
      badges.find((b) => b.children[1].textContent?.replace("*", "") === label);

    for (const [id, color] of Object.entries(BRAND_COLORS)) {
      const badge = find(labelOf(id));
      const svg = badge?.querySelector("svg");
      expect(badge).toBeDefined();
      // Logos em arquivo (img) não têm ícone nem cor inline; o mapa só pinta ícones vetoriais.
      if (svg) {
        expect(svg.style.color).toBe(rgb(color));
        expect(badge?.style.getPropertyValue("--brand")).toBe(color);
      }
    }
    for (const label of ["Trip.com", "Booking.com", "Postiz", "JD.com", "Dafiti", "Fast Shop"]) {
      const badge = find(label);
      const svg = badge?.querySelector("svg");
      expect(svg).toBeTruthy();
      expect(svg?.style.color).toBe("");
      expect(svg?.getAttribute("class")).toContain("text-black/60");
      expect(badge?.style.getPropertyValue("--brand")).toBe("");
    }
  });
});
