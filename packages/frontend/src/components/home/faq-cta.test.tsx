import { readFileSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { CtaSection } from "./cta-section";
import { FaqSection } from "./faq-section";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));

global.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
  root = null;
  rootMargin = "";
  thresholds = [];
};

const LOCALES = ["pt", "en", "es", "ja", "ko", "zh", "ar"];
// Alegacoes nao comprovadas (spec landing-conversion): numeros, #1, avaliacoes, envio em massa.
const CLAIMS = [
  /\d\s*\+/,
  /#\s?1(?!\d)/,
  /avalia|review|rating/i,
  /letras mi.das|fine print/i,
  /24\s?\/\s?7|LGPD|GDPR|end-to-end/i,
  /R\$|US\$|\$\d/i,
];
const read = (l: string) =>
  JSON.parse(readFileSync(join(__dirname, `../../../messages/${l}.json`), "utf8")) as Record<
    string,
    Record<string, unknown>
  >;

describe("FaqSection", () => {
  // Sem user-event: Enter/Espaço em <button> equivale a click nativo; Home/End passam por keyDown (Radix).
  it("abre e fecha pelos gatilhos e navega com Home/End, com aria-expanded", async () => {
    render(await FaqSection());
    const triggers = screen.getAllByRole("button");
    const last = triggers[triggers.length - 1];
    expect(triggers[0]).toHaveAttribute("aria-expanded", "false");
    triggers[0].focus();
    fireEvent.click(triggers[0]);
    expect(triggers[0]).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(triggers[0], { key: "End" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Home" });
    expect(triggers[0]).toHaveFocus();
    fireEvent.click(triggers[0]);
    expect(triggers[0]).toHaveAttribute("aria-expanded", "false");
  });
});

describe("FAQ: 10 perguntas e WhatsApp sem promessa falsa", () => {
  it("renderiza 10 itens sem preço digitado nem dígito de métrica", async () => {
    render(await FaqSection());
    expect(screen.getAllByRole("button")).toHaveLength(10);
    expect(JSON.stringify(pt.FAQ)).not.toMatch(/R\$|\d\s?%/);
  });

  it("a seção tem id=faq para link direto", async () => {
    const { container } = render(await FaqSection());
    expect(container.querySelector("section#faq")).not.toBeNull();
  });

  it.each(LOCALES)("%s: resposta de canais não promete grupos de WhatsApp", (l) => {
    const text = read(l).FAQ.channels as { answer: string };
    expect(text.answer).not.toMatch(
      /(?:publicamos|we publish|publicamos)\s+(?:em|in|en)\s+grupos?/i
    );
  });
});

describe("CtaSection", () => {
  it("usa o mesmo rótulo e destino do CTA primário do header", async () => {
    render(await CtaSection());
    const link = screen.getByRole("link", { name: pt.Nav.ctaPrimary });
    expect(link).toHaveAttribute("href", "/register");
  });
});

describe("varredura de alegações (FAQ e CTA, 7 idiomas)", () => {
  it.each(LOCALES)("%s tem FAQ e CTA sem alegações nem promessa de envio em massa", (l) => {
    const m = read(l);
    expect(Object.keys(m.FAQ)).toEqual(Object.keys(pt.FAQ));
    expect(Object.keys(m.CTA)).toEqual(Object.keys(pt.CTA));
    const text = JSON.stringify([m.FAQ, m.CTA]);
    for (const re of CLAIMS) {
      expect(text).not.toMatch(re);
    }
  });

  it("cta-section não usa BlurFade (design só permite em Recursos/Planos/FAQ)", () => {
    expect(readFileSync(join(__dirname, "cta-section.tsx"), "utf8")).not.toMatch(/blur-fade/);
  });
});
