import { fireEvent, screen } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { PaymentReceipt } from "./payment-receipt";

const mockGet = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url) },
}));

const payment = {
  id: "pay-1",
  provider: "MERCADOPAGO",
  amount: 49.9,
  status: "CONFIRMED",
  createdAt: "2026-11-01T12:00:00Z",
};

describe("PaymentReceipt", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "u1" }, isLoading: false });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("mostra valor, estado, forma e código do pagamento, e o aviso de que não é nota fiscal", async () => {
    mockGet.mockResolvedValue({ data: { subscription: null, payments: [payment] } });
    renderWithIntl(<PaymentReceipt paymentId="pay-1" />);

    expect(
      await screen.findByRole("heading", { name: "Comprovante de pagamento" })
    ).toBeInTheDocument();
    expect(screen.getByText(/R\$\s?49,90/)).toBeInTheDocument();
    expect(screen.getByText("Confirmado")).toBeInTheDocument();
    expect(screen.getByText("MERCADOPAGO")).toBeInTheDocument();
    expect(screen.getByText("pay-1")).toBeInTheDocument();
    expect(screen.getByText(/Ele não é uma nota fiscal/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voltar ao histórico/ })).toHaveAttribute(
      "href",
      "/settings/billing"
    );
  });

  it("imprime pela ação da tela", async () => {
    mockGet.mockResolvedValue({ data: { subscription: null, payments: [payment] } });
    const print = jest.spyOn(window, "print").mockImplementation(() => undefined);
    renderWithIntl(<PaymentReceipt paymentId="pay-1" />);

    fireEvent.click(await screen.findByRole("button", { name: /Imprimir ou salvar em PDF/ }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("id de outro usuário ou inexistente mostra não encontrado, sem vazar dado", async () => {
    mockGet.mockResolvedValue({ data: { subscription: null, payments: [payment] } });
    renderWithIntl(<PaymentReceipt paymentId="outro" />);

    expect(await screen.findByText("Comprovante não encontrado")).toBeInTheDocument();
    expect(screen.queryByText(/49,90/)).not.toBeInTheDocument();
  });

  it("falha de rede mostra erro com Tentar novamente", async () => {
    mockGet.mockRejectedValueOnce(new Error("Network Error"));
    renderWithIntl(<PaymentReceipt paymentId="pay-1" />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    mockGet.mockResolvedValue({ data: { subscription: null, payments: [payment] } });
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByRole("heading", { name: "Comprovante de pagamento" })
    ).toBeInTheDocument();
  });
});
