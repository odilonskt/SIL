import { act, render } from "@testing-library/react";

import { CONSENT_STORAGE_KEY, saveConsent } from "@/lib/consent";

import { ClarityAnalytics } from "./clarity-analytics";

let mockPathname = "/dashboard";
jest.mock("next/navigation", () => ({ usePathname: () => mockPathname }));

const script = () => document.getElementById("ms-clarity") as HTMLScriptElement | null;
const calls = () => (window.clarity?.q ?? []).map((args) => args);

beforeEach(() => {
  mockPathname = "/dashboard";
  localStorage.clear();
  script()?.remove();
  delete window.clarity;
  process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = "abc123xyz";
});

afterAll(() => {
  delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
});

describe("ClarityAnalytics", () => {
  it("sem ID configurado não carrega nada, mesmo com consentimento", () => {
    delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, decidedAt: "x" }));
    render(<ClarityAnalytics />);
    expect(script()).toBeNull();
    expect(window.clarity).toBeUndefined();
  });

  it("ID inválido (não alfanumérico) é ignorado: nada entra na URL do script", () => {
    process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = "abc/../evil";
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, decidedAt: "x" }));
    render(<ClarityAnalytics />);
    expect(script()).toBeNull();
  });

  it("sem decisão de consentimento não carrega", () => {
    render(<ClarityAnalytics />);
    expect(script()).toBeNull();
  });

  it("com consentimento carrega o script oficial e avisa o consentimento (anúncios sempre negados)", () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, decidedAt: "x" }));
    render(<ClarityAnalytics />);
    expect(script()?.src).toBe("https://www.clarity.ms/tag/abc123xyz");
    expect(script()?.async).toBe(true);
    expect(calls()).toContainEqual([
      "consentv2",
      { ad_Storage: "denied", analytics_Storage: "granted" },
    ]);
  });

  it("aceitar no aviso liga na hora, sem recarregar", () => {
    render(<ClarityAnalytics />);
    expect(script()).toBeNull();
    act(() => {
      saveConsent(true);
    });
    expect(script()).not.toBeNull();
  });

  it("revogar depois de aceitar manda consentimento negado ao Clarity já carregado", () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, decidedAt: "x" }));
    render(<ClarityAnalytics />);
    act(() => {
      saveConsent(false);
    });
    expect(calls().at(-1)).toEqual([
      "consentv2",
      { ad_Storage: "denied", analytics_Storage: "denied" },
    ]);
  });

  it.each(["/admin", "/admin/clientes/c1", "/staff/support"])(
    "%s nunca é gravado (mostra dados de outros clientes)",
    (path) => {
      mockPathname = path;
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({ analytics: true, decidedAt: "x" })
      );
      render(<ClarityAnalytics />);
      expect(script()).toBeNull();
    }
  );
});
