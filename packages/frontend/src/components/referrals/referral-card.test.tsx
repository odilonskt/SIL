import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { getMyReferral } from "@/lib/api";
import { intlMock as mockIntl } from "@/test-utils/intl-mock";

import { ReferralCard } from "./referral-card";

jest.mock("@/lib/api", () => ({ getMyReferral: jest.fn() }));
jest.mock("next-intl", () => mockIntl);

const ME = {
  code: "ABCD2345",
  link: "https://app.exemplo/register?ref=ABCD2345",
  signups: 4,
  conversions: 1,
};

const writeText = jest.fn();

describe("ReferralCard", () => {
  beforeEach(() => {
    (getMyReferral as jest.Mock).mockResolvedValue(ME);
    writeText.mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
  });
  afterEach(() => jest.resetAllMocks());

  it("mostra código, link, contagens e o aviso de que não há comissão", async () => {
    render(<ReferralCard />);

    expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
    expect(screen.getByText(ME.link)).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText(/não paga comissão/)).toBeInTheDocument();
  });

  it("copia o link e anuncia", async () => {
    render(<ReferralCard />);
    await screen.findByText("ABCD2345");

    fireEvent.click(screen.getAllByRole("button", { name: "Copiar" })[1]);

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(ME.link));
    expect(await screen.findByText("Link copiado")).toHaveAttribute("role", "status");
  });

  it("erro com nova tentativa", async () => {
    (getMyReferral as jest.Mock).mockRejectedValueOnce(new Error("rede"));
    render(<ReferralCard />);

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
  });
});
