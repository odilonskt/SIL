import { render, screen } from "@testing-library/react";

import { PageHeader } from "./page-header";

it("mostra descrição e ação, sem criar título", () => {
  render(<PageHeader description="Seus canais" action={<button>Conectar</button>} />);
  expect(screen.getByText("Seus canais")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Conectar" })).toBeInTheDocument();
  expect(screen.queryByRole("heading")).toBeNull();
});
