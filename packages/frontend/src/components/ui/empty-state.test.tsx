import { render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";

import { EmptyState } from "./empty-state";

it("mostra título, explicação e a primeira ação", () => {
  render(
    <EmptyState
      icon={Inbox}
      title="Nenhum link"
      description="Crie o primeiro."
      action={<button>Criar link</button>}
    />
  );
  expect(screen.getByRole("heading", { level: 2, name: "Nenhum link" })).toBeInTheDocument();
  expect(screen.getByText("Crie o primeiro.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Criar link" })).toBeInTheDocument();
});
