import { fireEvent, screen } from "@testing-library/react";
import { AxiosError } from "axios";

import * as client from "@/lib/api";
import { expectNoA11yViolations } from "@/test-utils/axe";
import { renderWithIntl } from "@/test-utils/intl";

import { AutomationSummary } from "./automation-summary";

jest.mock("@/lib/api", () => ({
  getAutomationPipelineSummary: jest.fn(),
  getSalesPosts: jest.fn(),
}));

const pipeline = jest.mocked(client.getAutomationPipelineSummary);
const posts = jest.mocked(client.getSalesPosts);

const post = (i: number): client.SalesPost => ({
  id: `p${i}`,
  message: `Oferta ${i}`,
  imageUrl: null,
  status: "SENT",
  createdAt: "2026-01-01T00:00:00.000Z",
  targets: [
    {
      status: "SENT",
      sentAt: null,
      errorMessage: null,
      connection: { platform: "TELEGRAM", label: `Canal ${i}` },
    },
  ],
});

const httpError = (status: number) =>
  Object.assign(new AxiosError("x"), { response: { status } as never });

beforeEach(() => {
  jest.resetAllMocks();
  pipeline.mockResolvedValue({ scheduled: 2, queued: 4, published: 7, failed: 1 });
  posts.mockResolvedValue(Array.from({ length: 8 }, (_, i) => post(i + 1)));
});

describe("AutomationSummary", () => {
  it("mostra os 4 números e só 5 de 8 posts com canal e status; axe limpo", async () => {
    const { container } = renderWithIntl(<AutomationSummary />);

    expect(await screen.findByText("Oferta 5")).toBeInTheDocument();
    expect(screen.queryByText("Oferta 6")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Canal 1")).toBeInTheDocument();
    for (const n of ["2", "4", "7", "1"]) {
      expect(screen.getByText(n, { selector: "dd" })).toBeInTheDocument();
    }
    await expectNoA11yViolations(container);
  });

  it("pipeline com zeros mostra 0", async () => {
    pipeline.mockResolvedValue({ scheduled: 0, queued: 0, published: 0, failed: 0 });
    renderWithIntl(<AutomationSummary />);

    expect(await screen.findAllByText("0", { selector: "dd" })).toHaveLength(4);
  });

  it("403 em posts: aviso com link de plano, sem alerta nem retry; números continuam", async () => {
    posts.mockRejectedValue(httpError(403));
    renderWithIntl(<AutomationSummary />);

    expect(await screen.findByText(/Disponível nos planos com automação/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute(
      "href",
      "/settings/billing"
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
    expect(screen.getByText("7", { selector: "dd" })).toBeInTheDocument();
  });

  it("500 em posts: LoadError que refaz só getSalesPosts", async () => {
    posts.mockRejectedValueOnce(httpError(500));
    renderWithIntl(<AutomationSummary />);

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Oferta 1")).toBeInTheDocument();
    expect(posts).toHaveBeenCalledTimes(2);
    expect(pipeline).toHaveBeenCalledTimes(1);
  });

  it("[] mostra vazio sem alerta; em inglês traduz", async () => {
    posts.mockResolvedValue([]);
    renderWithIntl(<AutomationSummary />, "en");

    expect(await screen.findByText("No posts yet.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("traduz o status do post e cai no texto cru se desconhecido", async () => {
    posts.mockResolvedValue([
      { ...post(1), status: "SENT" },
      { ...post(2), status: "NEW_THING" },
    ]);
    renderWithIntl(<AutomationSummary />, "en");

    expect(await screen.findByText("Sent")).toBeInTheDocument();
    expect(screen.getByText("NEW_THING")).toBeInTheDocument();
  });

  it("desmontar antes da resposta não aplica estado", async () => {
    let resolve: (v: client.SalesPost[]) => void = () => {};
    posts.mockReturnValue(new Promise((r) => (resolve = r)));
    // setState em componente desmontado é no-op silencioso: espia os setters para provar que nem são chamados.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const react = require("react") as typeof import("react");
    const realUseState = react.useState;
    let after = false;
    const late: unknown[] = [];
    const spy = jest.spyOn(react, "useState").mockImplementation(((init: unknown) => {
      const [v, set] = realUseState(init as never) as [unknown, (a: unknown) => void];
      return [
        v,
        (a: unknown) => {
          if (after) {
            late.push(a);
          }
          set(a);
        },
      ];
    }) as never);
    const { unmount } = renderWithIntl(<AutomationSummary />);
    unmount();
    after = true;
    resolve([post(1)]);
    await new Promise((r) => setTimeout(r, 0));
    spy.mockRestore();
    expect(pipeline).toHaveBeenCalledTimes(1);
    expect(late).toEqual([]);
  });
});
