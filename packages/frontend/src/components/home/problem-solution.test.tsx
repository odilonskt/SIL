import { readFileSync } from "node:fs";
import { join } from "node:path";

import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ProblemSolution } from "./problem-solution";

const LOCALES = ["pt", "en", "es", "ja", "ko", "zh", "ar"];

describe("ProblemSolution", () => {
  it("renderiza as duas colunas", async () => {
    renderWithIntl(<ProblemSolution />);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it.each(LOCALES)("%s: sem dígito, percentual nem prazo", (l) => {
    const m = JSON.parse(readFileSync(join(__dirname, `../../../messages/${l}.json`), "utf8"));
    expect(Object.values(m.ProblemSolution).join(" ")).not.toMatch(/\d/);
  });
});
