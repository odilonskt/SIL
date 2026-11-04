import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../messages/en.json";

import { LanguageSwitcher } from "./language-switcher";

jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: jest.fn() }) }));

describe("LanguageSwitcher", () => {
  it("marca só o idioma ativo com aria-current", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <LanguageSwitcher />
      </NextIntlClientProvider>
    );
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    const items = await screen.findAllByRole("menuitem");
    const current = items.filter((i) => i.getAttribute("aria-current") === "true");
    expect(current.map((i) => i.textContent)).toEqual(["English"]);
  });
});
