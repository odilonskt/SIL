import type { ReactElement } from "react";

import { Fragment } from "react";

import { waitFor } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import { useAuth } from "@/components/auth/auth-provider";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { LoginForm } from "@/components/auth/login-form";
import { RegisterForm } from "@/components/auth/register-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { CtaSection } from "@/components/home/cta-section";
import { FaqSection } from "@/components/home/faq-section";
import { FeaturesSection } from "@/components/home/features-section";
import { HeroSection } from "@/components/home/hero-section";
import { IntegrationsSection } from "@/components/home/integrations-section";
import { PlansSection } from "@/components/home/plans-section";
import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ChangePasswordForm } from "@/components/settings/change-password-form";

import en from "../../messages/en.json";
import pt from "../../messages/pt.json";

import { expectNoA11yViolations } from "./axe";
import { renderWithIntl } from "./intl";

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/auth/oauth-buttons", () => ({ OAuthButtons: () => null }));
jest.mock("@/components/auth/auth-visual-panel", () => ({ AuthVisualPanel: () => null }));
jest.mock("@/components/auth/avatar-dropdown", () => ({ AvatarDropdown: () => null }));
jest.mock("@/components/layout/app-sidebar", () => ({ AppSidebar: () => null, navigation: [] }));
jest.mock("@/components/settings/discord-link-card", () => ({ DiscordLinkCard: () => null }));
jest.mock("@/components/settings/telegram-link-card", () => ({ TelegramLinkCard: () => null }));
jest.mock("@/components/settings/two-factor-card", () => ({ TwoFactorCard: () => null }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn().mockResolvedValue({ data: { count: 0 } }), post: jest.fn() },
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams("token=t1"),
}));
// Componentes de servidor chamam getTranslations; aqui ele usa o catálogo do idioma em teste (prefixo mock: exigido pelo jest).
let mockLocale: "pt" | "en" = "pt";
jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({
        locale: mockLocale,
        messages: mockLocale === "en" ? en : pt,
        namespace,
      } as never)
    ),
  getLocale: () => Promise.resolve(mockLocale),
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
global.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
});

beforeEach(() => {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: "1", name: "Ana", role: "USER" },
    isLoading: false,
  });
});

describe("axe por tela", () => {
  it.each([
    ["login", <LoginForm key="l" />],
    ["register", <RegisterForm key="r" />],
    ["forgot-password", <ForgotPasswordForm key="f" />],
    ["reset-password", <ResetPasswordForm key="p" />],
    ["change-password", <ChangePasswordForm key="c" />],
  ])("%s não tem violações", async (_name, ui) => {
    const { container } = renderWithIntl(ui);
    await expectNoA11yViolations(container);
  });

  it("dashboard shell não tem violações", async () => {
    const { container } = renderWithIntl(
      <DashboardShell title="Painel">
        <p>conteúdo</p>
      </DashboardShell>
    );
    await waitFor(() => expect(container.querySelector("main")).not.toBeNull());
    await expectNoA11yViolations(container);
  });

  it.each(["pt", "en"] as const)("landing (%s) não tem violações", async (locale) => {
    mockLocale = locale;
    // Mesma ordem de src/app/page.tsx; async e síncronos passam por Promise.resolve.
    const order: Array<() => ReactElement | Promise<ReactElement>> = [
      SiteHeader,
      HeroSection,
      FeaturesSection,
      IntegrationsSection,
      PlansSection,
      FaqSection,
      CtaSection,
      SiteFooter,
    ];
    const nodes: ReactElement[] = [];
    for (const C of order) {
      nodes.push(await C());
    }
    const [header, ...body] = nodes;
    const footer = body.pop();
    const { container } = renderWithIntl(
      <>
        {header}
        <main id="conteudo-principal">
          {body.map((section, i) => (
            <Fragment key={i}>{section}</Fragment>
          ))}
        </main>
        {footer}
      </>,
      locale
    );
    // Falha se alguma seção esperada sumir do DOM (evita cobertura axe falsa).
    expect(container.querySelector("header")).not.toBeNull();
    expect(container.querySelector("footer")).not.toBeNull();
    expect(container.querySelector("main h1")).not.toBeNull();
    expect(container.querySelectorAll("main > section")).toHaveLength(6);
    for (const id of ["recursos", "integracoes", "planos"]) {
      expect(container.querySelector(`main section#${id}`)).not.toBeNull();
    }
    expect(container.querySelectorAll("main [aria-expanded]").length).toBeGreaterThan(0);
    await expectNoA11yViolations(container);
    mockLocale = "pt";
  });
});
