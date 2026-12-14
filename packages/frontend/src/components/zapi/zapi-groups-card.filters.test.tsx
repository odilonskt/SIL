import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { zapiApi } from "./zapi-api";
import { ZapiGroupsCard } from "./zapi-groups-card";
import type { ZapiGroupItem } from "./zapi-types";

jest.mock("./zapi-api", () => ({
  getGroupProblems: () => [],
  zapiApi: { listGroups: jest.fn(), connectGroup: jest.fn() },
}));

const group = (over: Partial<ZapiGroupItem>): ZapiGroupItem => ({
  id: over.name ?? "g",
  name: "Grupo",
  size: 10,
  botIsAdmin: true,
  adminOnlyMessages: true,
  eligible: true,
  alreadyConnected: false,
  problems: [],
  ...over,
});

describe("ZapiGroupsCard: busca e filtros", () => {
  beforeEach(() => {
    jest.mocked(zapiApi.listGroups).mockResolvedValue([
      group({ name: "Achadinhos" }),
      group({
        name: "Ofertas Tech",
        eligible: false,
        botIsAdmin: false,
        problems: [{ code: "NOT_ADMIN", message: "Torne o número administrador." }],
      }),
      group({ name: "Promoções SP", alreadyConnected: true }),
    ]);
  });

  it("mostra contagens e filtra por situação e por nome", async () => {
    render(<ZapiGroupsCard paired onConnected={jest.fn()} />);

    await screen.findByText("Achadinhos");
    expect(screen.getByRole("button", { name: "Prontos para conectar (1)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Com pendência (1)" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Com pendência (1)" }));
    expect(screen.queryByText("Achadinhos")).toBeNull();
    expect(screen.getByText("Ofertas Tech")).toBeTruthy();
    expect(screen.getByText("Torne o número administrador.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Todos (3)" }));
    fireEvent.change(screen.getByLabelText("Buscar grupo pelo nome"), {
      target: { value: "promocoes" },
    });
    await waitFor(() => expect(screen.queryByText("Achadinhos")).toBeNull());
    expect(screen.getByText("Promoções SP")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Mostrando 1 de 3");
  });

  it("avisa quando nenhum grupo bate com a busca", async () => {
    render(<ZapiGroupsCard paired onConnected={jest.fn()} />);
    await screen.findByText("Achadinhos");

    fireEvent.change(screen.getByLabelText("Buscar grupo pelo nome"), {
      target: { value: "zzz" },
    });
    expect(screen.getByText(/Nenhum grupo com esse filtro ou nome/)).toBeTruthy();
  });
});
