import { act, fireEvent, screen } from "@testing-library/react";

import { CONSENT_STORAGE_KEY, openConsentPreferences, readConsent } from "@/lib/consent";
import { renderWithIntl } from "@/test-utils/intl";

import { CookieConsent } from "./cookie-consent";

beforeEach(() => {
  localStorage.clear();
  process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = "abc123xyz";
});

afterAll(() => {
  delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
});

describe("CookieConsent", () => {
  it("sem ferramenta de análise configurada não mostra aviso", () => {
    delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
    renderWithIntl(<CookieConsent />);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("com o GA configurado, pergunta de novo a quem só aceitou o Clarity e cita o GA", () => {
    process.env.NEXT_PUBLIC_GA_ID = "G-ABC1234567";
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, decidedAt: "x" }));
    renderWithIntl(<CookieConsent />);
    expect(screen.getByRole("region")).toHaveTextContent("Google Analytics");
    fireEvent.click(screen.getByRole("button", { name: "Permitir análise de uso" }));
    expect(readConsent()).toMatchObject({ analytics: true, ga: true });
    delete process.env.NEXT_PUBLIC_GA_ID;
  });

  it("sem decisão: aviso com título, link da política e as duas escolhas com o mesmo peso", () => {
    renderWithIntl(<CookieConsent />);
    const region = screen.getByRole("region", { name: "Cookies de análise de uso" });
    expect(screen.getByRole("link", { name: "Política de Privacidade" })).toHaveAttribute(
      "href",
      "/privacy"
    );
    const accept = screen.getByRole("button", { name: "Permitir análise de uso" });
    const reject = screen.getByRole("button", { name: "Só os essenciais" });
    expect(accept.className).toBe(reject.className);
    expect(region).toBeInTheDocument();
  });

  it("recusar grava a decisão e fecha; não volta na próxima visita", () => {
    const { unmount } = renderWithIntl(<CookieConsent />);
    fireEvent.click(screen.getByRole("button", { name: "Só os essenciais" }));
    expect(readConsent()).toMatchObject({ analytics: false });
    expect(screen.queryByRole("region")).toBeNull();
    unmount();

    renderWithIntl(<CookieConsent />);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("aceitar grava analytics: true", () => {
    renderWithIntl(<CookieConsent />);
    fireEvent.click(screen.getByRole("button", { name: "Permitir análise de uso" }));
    expect(readConsent()).toMatchObject({ analytics: true });
  });

  it("Privacidade e cookies reabre o aviso para mudar a escolha", () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, decidedAt: "x" }));
    renderWithIntl(<CookieConsent />);
    expect(screen.queryByRole("region")).toBeNull();
    act(() => openConsentPreferences());
    fireEvent.click(screen.getByRole("button", { name: "Só os essenciais" }));
    expect(readConsent()).toMatchObject({ analytics: false });
  });

  it("com anúncios, a escolha antiga de análise não vale: pergunta de novo, cada finalidade à parte", () => {
    process.env.NEXT_PUBLIC_META_PIXEL_ID = "123456789012345";
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, decidedAt: "x" }));
    renderWithIntl(<CookieConsent />);
    fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
    expect(screen.getByRole("checkbox", { name: "Análise de uso das telas" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Publicidade (medir anúncios)" })
    ).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Salvar escolha" }));
    expect(readConsent()).toMatchObject({ analytics: true, ads: false });
    delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
  });

  it("Personalizar abre o modal por categoria; fechar sem escolher não grava e volta ao aviso", () => {
    renderWithIntl(<CookieConsent />);
    fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
    const modal = screen.getByRole("dialog", { name: "Preferências de cookies" });
    expect(modal).toHaveTextContent("Sempre ativos");
    expect(modal).toHaveTextContent("Ferramentas: Microsoft Clarity.");
    expect(screen.getByRole("checkbox", { name: "Análise de uso das telas" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(readConsent()).toBeNull();
    expect(screen.getByRole("region")).toBeInTheDocument();
  });

  it("em inglês os textos vêm do i18n", () => {
    renderWithIntl(<CookieConsent />, "en");
    expect(screen.getByRole("button", { name: "Essential only" })).toBeInTheDocument();
  });
});
