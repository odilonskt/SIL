import { readFileSync } from "node:fs";
import path from "node:path";

import { render } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { IntegrationsSection } from "./integrations-section";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));

const LOCALES = ["pt", "en", "es", "ja", "ko", "zh", "ar"];
interface Catalog {
  Integrations: { stores: Record<string, string>; awinNote: string };
}
const messages = (l: string): Catalog =>
  JSON.parse(
    readFileSync(path.resolve(__dirname, `../../../messages/${l}.json`), "utf8")
  ) as Catalog;

async function renderSection() {
  return render(await IntegrationsSection());
}

describe("IntegrationsSection (marquee de lojas)", () => {
  it("logos são decorativos (alt vazio) e o nome está em texto", async () => {
    const { container } = await renderSection();
    const logos = Array.from(container.querySelectorAll("section img")).filter((i) =>
      i.getAttribute("src")?.includes("/logos/marketplaces/")
    );
    expect(logos.length).toBeGreaterThan(0);
    for (const img of logos) {
      expect(img).toHaveAttribute("alt", "");
    }
    expect(container.textContent).toContain("Mercado Livre");
  });

  it("copias do marquee ficam aria-hidden e inertes (fora da ordem de tab)", async () => {
    const { container } = await renderSection();
    const track = container.querySelector(".marquee-fade > div") as HTMLElement;
    const copies = Array.from(track.children) as HTMLElement[];
    for (const copy of copies.slice(1)) {
      expect(copy).toHaveAttribute("aria-hidden", "true");
      expect(copy).toHaveAttribute("inert");
    }
    expect(copies[0]).not.toHaveAttribute("inert");
  });

  it("pausa no hover e no foco e a lista fica estática sob reduced-motion", async () => {
    const { container } = await renderSection();
    const copy = container.querySelector(".marquee-fade > div > div") as HTMLElement;
    expect(copy.className).toContain("group-hover:[animation-play-state:paused]");
    expect(copy.className).toContain("group-focus-within:[animation-play-state:paused]");
    expect(copy.className).toContain("motion-reduce:flex-wrap");
  });

  it("não lista loja sem provider (TikTok Shop) nem usa BlurFade", async () => {
    const { container } = await renderSection();
    expect(container.textContent).not.toContain("TikTok");
    const src = readFileSync(path.resolve(__dirname, "integrations-section.tsx"), "utf8");
    expect(src).not.toMatch(/blur-fade|BlurFade/);
  });

  it.each(LOCALES)("nomes das lojas existem em %s", (l) => {
    const keys = (x: string) =>
      Object.keys(messages(x).Integrations.stores).toSorted((a, b) => a.localeCompare(b));
    expect(keys(l)).toEqual(keys("pt"));
    expect(messages(l).Integrations.awinNote).toBeTruthy();
  });
});
