import { readFileSync } from "node:fs";
import path from "node:path";

import { render } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { IntegrationBadge } from "./integration-badge";
import { BRAND_COLORS } from "./integration-brands";
import { IntegrationsSection } from "./integrations-section";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));

const LOCALES = ["pt", "en", "es", "ja", "ko", "zh", "ar"];
interface Catalog {
  Integrations: { stores: Record<string, string>; awinNote: string; channelsPaidNote: string };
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

  // Contrato (#297): as cópias não são inert para os cards reagirem ao hover; ficam fora dos leitores de tela
  // (aria-hidden) e da ordem de tab porque nenhuma delas tem elemento focável ou clicável.
  it("copias do marquee ficam aria-hidden, sem nada focável e sem inert (hover vivo)", async () => {
    const { container } = await renderSection();
    const track = container.querySelector(".marquee-fade > div") as HTMLElement;
    const copies = Array.from(track.children) as HTMLElement[];
    expect(copies.length).toBeGreaterThan(1);
    for (const copy of copies.slice(1)) {
      expect(copy).toHaveAttribute("aria-hidden", "true");
      expect(copy).not.toHaveAttribute("inert");
    }
    expect(copies[0]).not.toHaveAttribute("inert");
    expect(copies[0]).not.toHaveAttribute("aria-hidden");
    for (const copy of copies) {
      expect(
        copy.querySelectorAll(
          'a, button, input, select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable="false"])'
        )
      ).toHaveLength(0);
    }
  });

  // jsdom não calcula layout: aqui só dá para conferir as classes, não que a lista quebre de fato (#296).
  it("em movimento reduzido a primeira cópia pode encolher (shrink) e quebrar linha", async () => {
    const { container } = await renderSection();
    const copy = container.querySelector(".marquee-fade > div > div") as HTMLElement;
    expect(copy.className).toContain("shrink-0");
    expect(copy.className).toContain("motion-reduce:shrink");
    expect(copy.className).toContain("motion-reduce:flex-wrap");
  });

  // jsdom não calcula layout nem :hover: só confere que o hit-area extra existe com a elevação (#298).
  it("o card elevado no hover ganha uma área de 4px embaixo (sem piscar na borda)", async () => {
    const { container } = await renderSection();
    const card = container.querySelector('[class~="group/badge"]') as HTMLElement;
    expect(card.className).toContain("motion-safe:hover:-translate-y-1");
    expect(card.className).toContain("relative");
    expect(card.className).toContain("motion-safe:hover:after:absolute");
    expect(card.className).toContain("motion-safe:hover:after:top-full");
    expect(card.className).toContain("motion-safe:hover:after:h-1");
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

  it.each(LOCALES)("nota de canais pagos existe em %s e não cita valores", (l) => {
    const note = messages(l).Integrations.channelsPaidNote;
    expect(note).toBeTruthy();
    expect(note).not.toMatch(/\d|[$€£¥]/);
  });

  it("a nota de canais pagos renderiza depois da lista de canais", async () => {
    const { container } = await renderSection();
    const list = container.querySelector("section ul") as HTMLElement;
    const note = Array.from(container.querySelectorAll("section p")).find(
      (p) => p.textContent === pt.Integrations.channelsPaidNote
    );
    expect(note).toBeDefined();
    expect(
      list.compareDocumentPosition(note as Node) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("logos do marquee não usam loading=lazy (evita o pop-in) e decodificam async", async () => {
    const { container } = await renderSection();
    const logos = Array.from(container.querySelectorAll("section img")).filter((i) =>
      i.getAttribute("src")?.includes("/logos/marketplaces/")
    );
    expect(logos.length).toBeGreaterThan(0);
    for (const img of logos) {
      expect(img).not.toHaveAttribute("loading");
      expect(img).toHaveAttribute("decoding", "async");
    }
  });

  it("marquee anda para o lado certo em RTL (--marquee-dir no keyframe e na célula)", async () => {
    const { container } = await renderSection();
    const copy = container.querySelector(".marquee-fade > div > div") as HTMLElement;
    expect(copy.className).toContain("rtl:[--marquee-dir:-1]");
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    expect(css).toContain("* var(--marquee-dir, 1)");
  });
});

describe("cores de marca dos cards de integração", () => {
  const src = readFileSync(path.resolve(__dirname, "integrations-section.tsx"), "utf8");

  it("todo hex é #RRGGBB e todo id do mapa existe na seção", () => {
    for (const [id, color] of Object.entries(BRAND_COLORS)) {
      expect(color).toMatch(/^#[0-9A-F]{6}$/);
      expect(src).toContain(`id: "${id}"`);
    }
  });

  it.each(["trip-com", "booking-com", "postiz", "jd", "dafiti", "fast-shop", "lookfantastic"])(
    "%s fica neutro (sem cor no mapa)",
    (id) => {
      expect(BRAND_COLORS).not.toHaveProperty(id);
    }
  );

  it("--brand só vai no estilo quando há cor", () => {
    const withColor = render(<IntegrationBadge label="Shopee" brandColor="#EE4D2D" />);
    const card = withColor.container.firstChild as HTMLElement;
    expect(card.style.getPropertyValue("--brand")).toBe("#EE4D2D");
    withColor.unmount();

    const neutral = render(<IntegrationBadge label="Postiz" />);
    expect(neutral.container.firstChild as HTMLElement).not.toHaveAttribute("style");
  });
});
