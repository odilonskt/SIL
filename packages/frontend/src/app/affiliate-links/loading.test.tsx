import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import Loading from "./loading";

jest.mock("@/components/Header/page", () => ({
  Header: () => <header data-testid="header" />,
}));

describe("app/affiliate-links/loading.tsx", () => {
  it("reproduz Header + main.container da página, com aria-busy e esqueleto", async () => {
    const { container } = await renderWithIntl(<Loading />);

    expect(screen.getByTestId("header")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveClass("container", "mx-auto", "px-4", "py-8");
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true");
  });

  it("rótulo sr-only traduzido (ja)", async () => {
    const { messages } = await renderWithIntl(<Loading />, "ja");

    expect(screen.getByText(messages.Loading.label)).toHaveClass("sr-only");
  });
});
