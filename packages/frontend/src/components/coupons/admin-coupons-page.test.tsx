import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import {
  createAdminCoupon,
  deleteAdminCoupon,
  listAdminCoupons,
  updateAdminCoupon,
  type AdminCoupon,
} from "@/lib/api";
import { intlMock as mockIntl } from "@/test-utils/intl-mock";

import { AdminCouponsPage } from "./admin-coupons-page";

jest.mock("@/lib/api", () => ({
  listAdminCoupons: jest.fn(),
  createAdminCoupon: jest.fn(),
  updateAdminCoupon: jest.fn(),
  deleteAdminCoupon: jest.fn(),
}));
jest.mock("next-intl", () => mockIntl);

// jsdom não tem ResizeObserver nem pointer capture, usados pelo Dialog do Radix.
global.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const COUPON: AdminCoupon = {
  id: "c1",
  marketplace: "AMAZON",
  code: "VERAO10",
  title: "Verão",
  kind: "PERCENT",
  value: 10,
  minOrderValue: null,
  terms: null,
  startsAt: "2026-01-01T00:00:00Z",
  expiresAt: "2099-12-31T12:00:00Z",
  targetUrl: "https://www.amazon.com.br/promo",
  status: "ACTIVE",
  providerId: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("AdminCouponsPage", () => {
  beforeEach(() => {
    (listAdminCoupons as jest.Mock).mockResolvedValue([COUPON]);
  });
  afterEach(() => jest.resetAllMocks());

  it("lista os cupons", async () => {
    render(<AdminCouponsPage />);

    expect(await screen.findByText("VERAO10")).toBeInTheDocument();
    expect(screen.getByText("Ativo")).toBeInTheDocument();
  });

  it("oferta importada só pode ser pausada: sem editar nem excluir", async () => {
    (listAdminCoupons as jest.Mock).mockResolvedValue([
      { ...COUPON, code: null, kind: "OTHER", value: null, providerId: "p1" },
    ]);
    render(<AdminCouponsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Pausar oferta Verão" }));

    await waitFor(() => expect(updateAdminCoupon).toHaveBeenCalledWith("c1", { status: "PAUSED" }));
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir" })).not.toBeInTheDocument();
  });

  it("403 mostra a mensagem de permissão", async () => {
    (listAdminCoupons as jest.Mock).mockRejectedValue(
      Object.assign(new Error("403"), { isAxiosError: true, response: { status: 403 } })
    );
    render(<AdminCouponsPage />);

    expect(
      await screen.findByText("Você não tem permissão para gerenciar cupons.")
    ).toBeInTheDocument();
  });

  it("exclui após confirmar", async () => {
    (deleteAdminCoupon as jest.Mock).mockResolvedValue(undefined);
    render(<AdminCouponsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Excluir cupom VERAO10" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(deleteAdminCoupon).toHaveBeenCalledWith("c1"));
  });

  it("formulário bloqueia dados inválidos antes de chamar a API (UX)", async () => {
    render(<AdminCouponsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Novo cupom/ }));

    fill("Marketplace", "AMAZON");
    fill("Código", "NOVO");
    fill("Título", "Novo");
    fill("Valor", "150");
    fill("URL de destino (https)", "amazon.com.br/x");
    fill("Início da validade", "2026-05-02T10:00");
    fill("Fim da validade", "2026-05-01T10:00");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByText("Informe de 1 a 100")).toBeInTheDocument();
    expect(screen.getByText("Use uma URL https")).toBeInTheDocument();
    expect(screen.getByText("O fim deve ser depois do início")).toBeInTheDocument();
    expect(createAdminCoupon).not.toHaveBeenCalled();
  });

  it("formulário válido envia o cupom ao servidor", async () => {
    (createAdminCoupon as jest.Mock).mockResolvedValue(COUPON);
    render(<AdminCouponsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Novo cupom/ }));

    fill("Marketplace", "AMAZON");
    fill("Código", "NOVO10");
    fill("Título", "Novo");
    fill("Valor", "10");
    fill("URL de destino (https)", "https://www.amazon.com.br/x");
    fill("Início da validade", "2026-05-01T10:00");
    fill("Fim da validade", "2026-06-01T10:00");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(createAdminCoupon).toHaveBeenCalledTimes(1));
    expect(createAdminCoupon).toHaveBeenCalledWith(
      expect.objectContaining({
        marketplace: "AMAZON",
        code: "NOVO10",
        kind: "PERCENT",
        value: 10,
        targetUrl: "https://www.amazon.com.br/x",
        status: "ACTIVE",
      })
    );
  });

  it("campos com erro têm aria-invalid, describedby que resolve e foco no primeiro inválido", async () => {
    render(<AdminCouponsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Novo cupom/ }));

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    const code = await screen.findByLabelText("Código");
    expect(code).toHaveAttribute("aria-invalid", "true");
    const describedBy = code.getAttribute("aria-describedby") ?? "";
    const message = document.getElementById(describedBy);
    expect(message).toHaveTextContent("Obrigatório");
    expect(message).toHaveAttribute("role", "alert");
    // O primeiro campo da ordem do formulário (Marketplace) recebe o foco.
    expect(screen.getByLabelText("Marketplace")).toHaveFocus();
    expect(screen.getByLabelText("Marketplace")).toHaveAttribute("aria-invalid", "true");
  });

  it("Editar e Excluir têm nome acessível distinto por cupom", async () => {
    (listAdminCoupons as jest.Mock).mockResolvedValue([
      COUPON,
      { ...COUPON, id: "c2", code: "FRETE" },
    ]);
    render(<AdminCouponsPage />);

    expect(await screen.findByRole("button", { name: "Editar cupom VERAO10" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Editar cupom FRETE" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Excluir cupom VERAO10" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Excluir cupom FRETE" })).toBeVisible();
  });
});
