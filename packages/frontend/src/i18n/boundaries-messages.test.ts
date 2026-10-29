import pt from "../../messages/pt.json";

import { locales } from "./config";

const namespaces = ["RouteError", "NotFound", "Loading"] as const;

type Messages = Record<string, Record<string, string> | undefined>;

async function load(locale: string): Promise<Messages> {
  return ((await import(`../../messages/${locale}.json`)) as { default: Messages }).default;
}

describe("boundary messages (RouteError, NotFound, Loading)", () => {
  it.each(locales)("%s has the same keys as pt and no empty value", async (locale) => {
    const messages = await load(locale);
    for (const ns of namespaces) {
      const section = messages[ns];
      expect(section).toBeDefined();
      expect(Object.keys(section ?? {}).sort((a, b) => a.localeCompare(b))).toEqual(
        Object.keys((pt as unknown as Messages)[ns] ?? {}).sort((a, b) => a.localeCompare(b))
      );
      for (const value of Object.values(section ?? {})) {
        expect(value.trim()).not.toBe("");
      }
    }
  });
});
