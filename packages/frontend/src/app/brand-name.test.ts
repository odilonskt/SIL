import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { metadata } from "./layout";

jest.mock("next/font/google", () => ({ Inter: () => ({ variable: "" }) }));
jest.mock("./providers", () => ({ Providers: () => null }));
jest.mock("next-intl/server", () => ({ getLocale: jest.fn() }));

const OLD = /feedback ?pro/i;
const dir = join(__dirname, "../../messages");

describe("nome da marca", () => {
  it.each(readdirSync(dir).filter((f) => f.endsWith(".json")))("%s usa SIL", (f) => {
    const messages = readFileSync(join(dir, f), "utf8");
    expect(messages).not.toMatch(OLD);
    expect((JSON.parse(messages) as { Nav: { brand: string } }).Nav.brand).toBe("SIL");
  });

  it("metadata raiz usa SIL", () => {
    expect(JSON.stringify(metadata)).not.toMatch(OLD);
    expect(String(metadata.title as string)).toMatch(/^SIL/);
  });
});
