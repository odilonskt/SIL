import { existsSync } from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { navigation } from "./app-sidebar";
import { PendingFeature } from "./pending-feature";

const ROUTES = ["generations", "coupons", "story-backgrounds", "affiliations", "redeem", "referral"];

describe("PendingFeature", () => {
  it("mostra estado vazio honesto, sem dados simulados", () => {
    renderWithIntl(<PendingFeature feature="coupons" />, "en");
    expect(screen.getByRole("heading", { name: "Coupons" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Not available yet");
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute(
      "href",
      "/dashboard"
    );
  });

  it("as rotas existem e ficam fora do menu até a função existir", () => {
    const app = path.resolve(__dirname, "../../app");
    const hrefs = navigation.map((n) => n.href);
    for (const r of ROUTES) {
      expect(existsSync(path.join(app, r, "page.tsx"))).toBe(true);
      expect(hrefs).not.toContain(`/${r}`);
    }
  });
});
