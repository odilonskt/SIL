import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { generateMetadata } from "./layout";

jest.mock("next/font/google", () => ({ Inter: () => ({ variable: "" }) }));
jest.mock("./providers", () => ({ Providers: () => null }));
jest.mock("next-intl/server", () => {
  // Mensagens reais em pt: o título/descrição do SEO vêm de messages/pt.json.
  const pt = jest.requireActual<{ Seo: Record<string, string> }>("../../messages/pt.json");
  return {
    getLocale: jest.fn().mockResolvedValue("pt"),
    getTranslations: () => Promise.resolve((key: string) => pt.Seo[key]),
  };
});

const OLD = /feedback ?pro/i;
const dir = join(__dirname, "../../messages");

describe("nome da marca", () => {
  it.each(readdirSync(dir).filter((f) => f.endsWith(".json")))("%s usa SIL", (f) => {
    const messages = readFileSync(join(dir, f), "utf8");
    expect(messages).not.toMatch(OLD);
    expect((JSON.parse(messages) as { Nav: { brand: string } }).Nav.brand).toBe("SIL");
  });

  it("metadata raiz usa SIL", async () => {
    const metadata = await generateMetadata();
    expect(JSON.stringify(metadata)).not.toMatch(OLD);
    expect(String(metadata.title as string)).toMatch(/^SIL/);
  });
});
