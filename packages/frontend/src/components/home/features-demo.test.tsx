import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act, fireEvent, screen } from "@testing-library/react";

import pt from "../../../messages/pt.json";
import { renderWithIntl } from "../../test-utils/intl";

import { FeaturesTabs } from "./features-tabs";

const d = pt.Features.demo;

// Sem user-event instalado: Enter/Espaço em <button> equivale a click nativo; setas passam por keyDown (Radix).
const arrow = async (el: HTMLElement) => {
  act(() => el.focus());
  fireEvent.keyDown(el, { key: "ArrowRight" });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0)); // Radix move o foco num setTimeout
  });
};

describe("Recursos em abas e demo", () => {
  it("mostra a nota de exemplo e troca de aba com setas", async () => {
    renderWithIntl(<FeaturesTabs />);
    expect(screen.getByText(d.note)).toBeVisible();
    await arrow(screen.getByRole("tab", { name: pt.Features.single.title }));
    expect(screen.getByRole("tab", { name: pt.Features.multiMarketplace.title })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("percorre a demo com controles focáveis, anuncia e não faz rede", async () => {
    const fetchSpy = jest.fn();
    const xhrSpy = jest.spyOn(XMLHttpRequest.prototype, "open");
    global.fetch = fetchSpy;
    renderWithIntl(<FeaturesTabs />);

    const input = screen.getByLabelText(d.step1);
    input.focus();
    expect(input).toHaveFocus();
    const generate = screen.getByRole("button", { name: d.generate });
    expect(generate.tagName).toBe("BUTTON");
    expect(screen.queryByRole("link", { name: d.cta })).not.toBeInTheDocument();
    fireEvent.click(generate);

    expect(screen.getByRole("status")).toHaveTextContent("Anúncio gerado: Fone de ouvido sem fio");
    expect(screen.getByLabelText("Exemplo: Fone de ouvido sem fio")).toBeInTheDocument();

    await arrow(screen.getByRole("tab", { name: "Telegram" }));
    expect(screen.getByRole("tab", { name: "Discord" })).toHaveAttribute("aria-selected", "true");
    await arrow(screen.getByRole("tab", { name: "Agora" }));
    expect(screen.getByRole("status")).toHaveTextContent("Agendado para Discord, Hoje, 18:00");

    expect(screen.getByRole("link", { name: d.cta })).toHaveAttribute("href", "/register");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
  });

  const FORBIDDEN = [
    /R\$\s*\d|40\+|avalia|#1|em massa/i,
    /garant|guarante|LGPD|um único clique|single click/i,
    /tempo real|real-time|tiempo real|リアルタイム|保証|실시간|보장|实时|保证|الوقت الفعلي|مضمون/i,
  ];

  it.each(["pt", "en", "es", "ja", "ko", "zh", "ar"])(
    "Features (%s) sem preço, alegações nem promessas não comprovadas",
    (locale) => {
      const raw = readFileSync(join(__dirname, `../../../messages/${locale}.json`), "utf8");
      const { Features } = JSON.parse(raw) as { Features: unknown };
      for (const re of FORBIDDEN) {
        expect(JSON.stringify(Features)).not.toMatch(re);
      }
    }
  );

  it("publish-demo sem data:image nem preço", () => {
    expect(readFileSync(join(__dirname, "publish-demo.tsx"), "utf8")).not.toMatch(
      /R\$\s*\d|data:image/
    );
  });
});
