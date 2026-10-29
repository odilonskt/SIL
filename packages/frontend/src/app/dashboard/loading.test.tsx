import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import Loading from "./loading";

jest.mock("@/components/layout/dashboard-shell", () => ({
  DashboardShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="shell">{children}</div>
  ),
}));

describe("app/dashboard/loading.tsx", () => {
  it("reproduz o DashboardShell, com aria-busy e esqueleto", async () => {
    const { container } = await renderWithIntl(<Loading />);

    expect(screen.getByTestId("shell")).toBeInTheDocument();
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("rótulo sr-only traduzido (ja)", async () => {
    const { messages } = await renderWithIntl(<Loading />, "ja");

    expect(screen.getByText(messages.Loading.label)).toHaveClass("sr-only");
  });
});
