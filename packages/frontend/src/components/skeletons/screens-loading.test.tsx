import { act, screen, waitFor } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import { RequireRole } from "@/components/auth/require-role";
import { renderWithIntl } from "@/test-utils/intl";

import { AffiliateLinksList } from "../affiliate-links/affiliate-links-list";
import { AutomationsPage } from "../automations/automations-page";
import { BotsAdminPage } from "../bots/bots-admin-page";
import { NotificationsList } from "../notifications/notifications-list";
import { ProductsList } from "../products/products-list";
import { ProfileForm } from "../profile/profile-form";
import { ReportsPage } from "../reports/reports-page";
import { BillingPage } from "../settings/billing-page";
import { ChangePasswordForm } from "../settings/change-password-form";
import { CredentialsPage } from "../settings/credentials-page";

const mockGet = jest.fn<Promise<unknown>, [string, unknown?]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string, cfg?: unknown) => mockGet(url, cfg) },
  getMyActivity: () => new Promise(() => undefined),
}));
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/",
}));

const mockedUseAuth = useAuth as jest.Mock;

const SCREENS: Array<[string, () => React.JSX.Element]> = [
  ["ProductsList", () => <ProductsList />],
  ["AffiliateLinksList", () => <AffiliateLinksList />],
  ["AutomationsPage", () => <AutomationsPage />],
  ["ReportsPage", () => <ReportsPage />],
  ["BotsAdminPage", () => <BotsAdminPage />],
  ["NotificationsList", () => <NotificationsList />],
  ["ProfileForm", () => <ProfileForm />],
  ["BillingPage", () => <BillingPage />],
  ["CredentialsPage", () => <CredentialsPage />],
  ["ChangePasswordForm", () => <ChangePasswordForm />],
  ["RequireRole", () => <RequireRole roles={["ADMIN"]}>conteúdo real</RequireRole>],
];

describe("autenticação pendente mostra o esqueleto da própria tela", () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ user: null, isLoading: true });
    mockGet.mockReturnValue(new Promise(() => undefined));
  });
  afterEach(() => jest.resetAllMocks());

  it.each(SCREENS)("%s: um status ocupado, blocos ocultos e nada do conteúdo real", (_n, ui) => {
    const { container } = renderWithIntl(ui());
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Carregando…");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(container.querySelector("div.h-64.rounded-lg")).toBeNull();
    const blocks = container.querySelectorAll("[data-slot='skeleton']");
    expect(blocks.length).toBeGreaterThan(3);
    blocks.forEach((b) => expect(b.closest("[aria-hidden='true']")).not.toBeNull());
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("API pendente: o esqueleto aparece e some quando resolve", () => {
  afterEach(() => jest.resetAllMocks());

  it("notificações", async () => {
    mockedUseAuth.mockReturnValue({ user: { id: "1" }, isLoading: false });
    const d = deferred<unknown>();
    mockGet.mockReturnValue(d.promise);
    const { container } = renderWithIntl(<NotificationsList />);

    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.queryByText("Aviso real")).not.toBeInTheDocument();

    await act(async () => {
      d.resolve({
        data: [
          {
            id: "n1",
            type: "INFO",
            title: "Aviso real",
            message: "m",
            readAt: null,
            createdAt: "2026-01-01T12:00:00.000Z",
          },
        ],
      });
      await d.promise;
    });

    expect(await screen.findByText("Aviso real")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-slot='skeleton']")).toHaveLength(0);
    expect(container.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("bots (admin): tabela e log com esqueleto, depois vazio", async () => {
    mockedUseAuth.mockReturnValue({ user: { id: "a", role: "ADMIN" }, isLoading: false });
    const d = deferred<unknown>();
    mockGet.mockReturnValue(d.promise);
    const { container } = renderWithIntl(<BotsAdminPage />);

    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);

    await act(async () => {
      d.resolve({ data: [] });
      await d.promise;
    });

    await waitFor(() =>
      expect(container.querySelectorAll("[data-slot='skeleton']")).toHaveLength(0)
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Nenhum bot cadastrado ainda.")).toBeInTheDocument();
  });

  it("automações: campanhas com esqueleto, depois vazio", async () => {
    mockedUseAuth.mockReturnValue({ user: { id: "u" }, isLoading: false });
    mockGet.mockImplementation((url: string) =>
      url.includes("campaign") || url.includes("automation")
        ? Promise.resolve({ data: [] })
        : new Promise(() => undefined)
    );
    const { container } = renderWithIntl(<AutomationsPage />);
    expect(container.querySelector("[role='status'][aria-busy='true']")).not.toBeNull();
    await waitFor(() =>
      expect(screen.getByText("Nenhuma automação configurada ainda.")).toBeInTheDocument()
    );
  });
});
