import { render, screen } from "@testing-library/react";

import { Input } from "./input";
import { Select, SelectTrigger } from "./select";

describe("alvos de toque (pointer-coarse)", () => {
  it("Input cresce para 44px em ponteiro grosso", () => {
    render(<Input aria-label="campo" />);
    expect(screen.getByLabelText("campo")).toHaveClass("pointer-coarse:h-11");
  });

  it("SelectTrigger cresce para 44px em ponteiro grosso", () => {
    render(
      <Select>
        <SelectTrigger aria-label="escolha" />
      </Select>
    );
    expect(screen.getByRole("combobox", { name: "escolha" })).toHaveClass("pointer-coarse:h-11");
  });
});
