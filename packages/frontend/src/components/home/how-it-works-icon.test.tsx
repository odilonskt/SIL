import { render } from "@testing-library/react";

import { HowItWorksIcon } from "./how-it-works-icon";

describe("HowItWorksIcon", () => {
  it.each(["generate", "schedule", "track"] as const)("renderiza o ícone do passo %s", (step) => {
    const { container } = render(<HowItWorksIcon step={step} />);
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
