import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import { getCouponClicks, listCoupons, shareCoupon, type Coupon } from "@/lib/api";
import { intlMock as mockIntl } from "@/test-utils/intl-mock";

import { CouponsPage } from "./coupons-page";

jest.mock("@/lib/api", () => ({
  listCoupons: jest.fn(),
  shareCoupon: jest.fn(),
  getCouponClicks: jest.fn(),
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("next-intl", () => mockIntl);

const COUPON: Coupon = {
  id: "c1",
  marketplace: "AMAZON",
  code: "VERAO10",
  title: "Verão",
  kind: "PERCENT",
  value: 10,
  minOrderValue: 50,
  terms: "Só eletrônicos",
  startsAt: "2026-01-01T00:00:00Z",
  expiresAt: "2099-12-31T12:00:00Z",
};

const mockedList = listCoupons as jest.Mock;
const mockedShare = shareCoupon as jest.Mock;
const mockedClicks = getCouponClicks as jest.Mock;

function forbidden() {
  return Object.assign(new Error("403"), { isAxiosError: true, response: { status: 403 } });
}

const writeText = jest.fn();

describe("CouponsPage", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "u1" }, isLoading: false });
    mockedList.mockResolvedValue([COUPON]);
    mockedClicks.mockResolvedValue([{ couponId: "c1", clickCount: 7 }]);
    writeText.mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
  });
  afterEach(() => jest.resetAllMocks());

  it("mostra o cartão com código, desconto, validade, termos e aviso de link de afiliado", async () => {
    render(<CouponsPage />);

    expect(await screen.findByText("VERAO10", { selector: "code" })).toBeInTheDocument();
    expect(screen.getByText("10% de desconto")).toBeInTheDocument();
    expect(screen.getByText(/Válido até/)).toBeInTheDocument();
    expect(screen.getByText("Termos: Só eletrônicos")).toBeInTheDocument();
    expect(screen.getByText(/divulgado com um link de afiliado/)).toBeInTheDocument();
  });

  it("oferta importada sem código não mostra desconto zerado nem campo para copiar", async () => {
    mockedList.mockResolvedValue([{ ...COUPON, code: null, kind: "OTHER", value: null }]);
    mockedClicks.mockResolvedValue([]);
    render(<CouponsPage />);

    expect(await screen.findByText("Verão")).toBeInTheDocument();
    expect(screen.queryByText(/de desconto/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Criar post com este cupom" })
    ).not.toBeInTheDocument();
  });

  it("filtra por marketplace pedindo ao backend (sem filtrar no cliente)", async () => {
    render(<CouponsPage />);
    await screen.findByText("VERAO10", { selector: "code" });

    fireEvent.change(screen.getByLabelText("Marketplace"), { target: { value: "SHOPEE" } });

    await waitFor(() => expect(mockedList).toHaveBeenLastCalledWith({ marketplace: "SHOPEE" }));
  });

  it("copiar grava o código e anuncia na região viva", async () => {
    render(<CouponsPage />);
    await screen.findByText("VERAO10", { selector: "code" });

    fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("VERAO10"));
    expect(await screen.findByText("Cupom VERAO10 copiado")).toHaveAttribute("role", "status");
  });

  it("falha ao copiar anuncia o erro", async () => {
    writeText.mockRejectedValue(new Error("negado"));
    render(<CouponsPage />);
    await screen.findByText("VERAO10", { selector: "code" });

    fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

    expect(await screen.findByText("Não foi possível copiar")).toBeInTheDocument();
  });

  it("Gerar meu link mostra o link curto e Criar post leva ao preset cupom", async () => {
    mockedShare.mockResolvedValue({ id: "l1", shortUrl: "https://s.exemplo/abc" });
    render(<CouponsPage />);
    await screen.findByText("VERAO10", { selector: "code" });

    fireEvent.click(screen.getByRole("button", { name: "Gerar meu link" }));

    expect(await screen.findByText("https://s.exemplo/abc")).toBeInTheDocument();
    expect(mockedShare).toHaveBeenCalledWith("c1");
    expect(screen.getByRole("link", { name: "Criar post com este cupom" })).toHaveAttribute(
      "href",
      "/automations?preset=cupom"
    );
  });

  it("403 ao gerar o link mostra o aviso de plano", async () => {
    mockedShare.mockRejectedValue(forbidden());
    render(<CouponsPage />);
    await screen.findByText("VERAO10", { selector: "code" });

    fireEvent.click(screen.getByRole("button", { name: "Gerar meu link" }));

    expect(await screen.findByRole("link", { name: "Ver planos" })).toHaveAttribute(
      "href",
      "/settings/billing"
    );
  });

  it("403 na lista mostra o aviso de plano", async () => {
    mockedList.mockRejectedValue(forbidden());
    render(<CouponsPage />);

    expect(await screen.findByRole("link", { name: "Ver planos" })).toBeInTheDocument();
  });

  it("estado vazio", async () => {
    mockedList.mockResolvedValue([]);
    render(<CouponsPage />);

    expect(await screen.findByText("Nenhum cupom ativo no momento.")).toBeInTheDocument();
  });

  it("erro com nova tentativa", async () => {
    mockedList.mockRejectedValueOnce(new Error("rede"));
    render(<CouponsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("VERAO10", { selector: "code" })).toBeInTheDocument();
    expect(mockedList).toHaveBeenCalledTimes(2);
  });

  it("mostra os cliques por cupom do usuário com o código conhecido", async () => {
    render(<CouponsPage />);

    expect(await screen.findByText("7 cliques")).toBeInTheDocument();
    expect(screen.getByText("VERAO10", { selector: "span" })).toBeInTheDocument();
  });

  it("cliques usam singular e plural", async () => {
    mockedClicks.mockResolvedValue([
      { couponId: "c1", clickCount: 1 },
      { couponId: "c2", clickCount: 2 },
    ]);
    render(<CouponsPage />);

    expect(await screen.findByText("1 clique")).toBeInTheDocument();
    expect(screen.getByText("2 cliques")).toBeInTheDocument();
  });

  it("mostra skeleton enquanto carrega", () => {
    mockedList.mockReturnValue(new Promise(() => {}));
    const { container } = render(<CouponsPage />);

    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
  });
});
