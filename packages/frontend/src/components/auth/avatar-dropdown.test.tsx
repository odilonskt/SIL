import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { AvatarDropdown } from "./avatar-dropdown";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("./auth-provider", () => ({
  useAuth: () => ({
    user: { name: "Ana Souza", email: "ana@example.com", role: "USER", profile: null },
    logout: jest.fn(),
  }),
}));

describe("AvatarDropdown", () => {
  it("o gatilho tem nome acessível e anel de foco visível", () => {
    renderWithIntl(<AvatarDropdown />);
    const trigger = screen.getByRole("button", { name: /Menu da conta$/ });
    expect(trigger).toHaveClass("focus-visible:ring-2", "rounded-full");
    expect(trigger).not.toHaveClass("focus:outline-none");
  });
});
