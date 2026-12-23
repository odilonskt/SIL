import { render, screen } from "@testing-library/react";

import { RuleBlock } from "./rule-block";

it("anuncia o bloqueio com a regra e quando tentar de novo", () => {
  render(<RuleBlock title="Envio bloqueado" rule="Texto repetido em 24 h" retry="Às 14h" />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("Envio bloqueado");
  expect(alert).toHaveTextContent("Texto repetido em 24 h");
  expect(alert).toHaveTextContent("Às 14h");
});
