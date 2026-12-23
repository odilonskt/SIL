import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { monitorApi } from "./monitor-api";
import { MonitorPage } from "./monitor-page";

jest.mock("./monitor-api", () => ({
  monitorApi: { limits: jest.fn(), list: jest.fn(), dashboard: jest.fn() },
}));
const api = jest.mocked(monitorApi);

const limits = (maxMonitors: number) => ({
  plan: { maxMonitors, maxSourcesPerMonitor: 3, monitorsUsed: 0 },
  intervalFloorSeconds: { whatsapp: 360, other: 300 },
  quietHours: { startHour: 22, endHour: 7, timeZone: "America/Sao_Paulo" },
  maxSourceGroups: 3,
  maxScanUrls: 5,
  lockedOut: false,
});

beforeEach(() => jest.resetAllMocks());

describe("MonitorPage", () => {
  it("plano sem monitor explica o bloqueio e não oferece criar", async () => {
    api.limits.mockResolvedValue(limits(0));
    api.list.mockResolvedValue([]);
    renderWithIntl(<MonitorPage />);

    expect(await screen.findByText("Monitor de ofertas indisponível")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Novo monitor" })).not.toBeInTheDocument();
  });

  it("com vaga no plano mostra o estado vazio e um só botão de criar", async () => {
    api.limits.mockResolvedValue(limits(2));
    api.list.mockResolvedValue([]);
    renderWithIntl(<MonitorPage />);

    expect(await screen.findByRole("button", { name: "Novo monitor" })).toBeInTheDocument();
    expect(screen.getByText("Nenhum monitor ainda.")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("banido");
  });

  it("bloqueado, o vazio não manda criar", async () => {
    api.limits.mockResolvedValue({ ...limits(2), lockedOut: true });
    api.list.mockResolvedValue([]);
    renderWithIntl(<MonitorPage />);

    expect(await screen.findByText("Não é possível criar um monitor agora.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Novo monitor" })).not.toBeInTheDocument();
  });
});
