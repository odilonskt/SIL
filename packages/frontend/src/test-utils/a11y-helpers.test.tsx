import { screen } from "@testing-library/react";
import { useTranslations } from "next-intl";

import { expectNoA11yViolations } from "./axe";
import { renderWithIntl } from "./intl";

function Probe() {
  return <p>{useTranslations("Nav")("skipToContent")}</p>;
}

describe("test-utils a11y", () => {
  it("renderWithIntl traduz por locale", () => {
    renderWithIntl(<Probe />, "en");
    expect(screen.getByText("Skip to main content")).toBeInTheDocument();
  });

  it("expectNoA11yViolations falha em img sem alt e passa em marcação válida", async () => {
    const bad = renderWithIntl(<img src="x.png" />);
    await expect(expectNoA11yViolations(bad.container)).rejects.toThrow();
    bad.unmount();
    const ok = renderWithIntl(<img src="x.png" alt="logo" />);
    await expectNoA11yViolations(ok.container);
  });
});
