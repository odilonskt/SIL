import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../../messages/pt.json";

import StatusPage from "./page";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));
jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

const open = (status: string) => StatusPage({ params: Promise.resolve({ status }) });

describe("/erro/[status]", () => {
  it.each(["400", "401", "403", "408", "429", "502", "503", "504"])(
    "%s tem código, título e ação",
    async (code) => {
      render(await open(code));

      expect(screen.getByText(`Erro ${code}`)).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
      expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
    }
  );

  it.each(["404", "abc", "toString"])("%s cai em notFound()", async (code) => {
    await expect(open(code)).rejects.toThrow("NOT_FOUND");
  });
});
