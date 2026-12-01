import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { BotAnalyticsSection } from "./bot-analytics-section";
import { botAnalyticsApi } from "./bot-templates-api";

jest.mock("./bot-templates-api", () => ({
  botAnalyticsApi: { list: jest.fn() },
}));

const analytics = {
  botTemplateId: "b1",
  name: "Ofertas",
  sent: 4,
  clicks: 2,
  clicksPerSent: 0.5,
  topProducts: [{ id: "p1", name: "Produto", clicks: 2 }],
};

describe("i18n do desempenho dos bots", () => {
  beforeEach(() => {
    (botAnalyticsApi.list as jest.Mock).mockResolvedValue([analytics]);
  });

  it("renderiza em inglês", async () => {
    renderWithIntl(<BotAnalyticsSection />, "en");

    expect(await screen.findByText("Clicks per send")).toBeInTheDocument();
    expect(screen.getByText("Your bots' performance")).toBeInTheDocument();
    expect(screen.getByText(/Produto \(2 clicks\)/)).toBeInTheDocument();
  });

  it("renderiza em árabe", async () => {
    renderWithIntl(<BotAnalyticsSection />, "ar");

    expect(await screen.findByText("النقرات لكل إرسال")).toBeInTheDocument();
    expect(screen.getByText("أداء بوتاتك")).toBeInTheDocument();
  });
});
