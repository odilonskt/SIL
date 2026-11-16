import robots from "./robots";

describe("robots", () => {
  it("libera o site, bloqueia API e áreas logadas e aponta o sitemap", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br";
    const result = robots();
    const rules = (Array.isArray(result.rules) ? result.rules : [result.rules]) as {
      userAgent: string | string[];
      allow: string;
      disallow: string[];
    }[];
    const rule = rules[0];
    expect(rule.allow).toBe("/");
    expect(rule.disallow).toEqual(
      expect.arrayContaining(["/api/", "/dashboard", "/login", "/admin"]),
    );
    expect(result.sitemap).toBe("https://exemplo.com.br/sitemap.xml");
  });

  it("robôs de assistentes de IA têm grupo próprio que repete as áreas privadas", () => {
    const result = robots();
    const rules = (Array.isArray(result.rules) ? result.rules : [result.rules]) as {
      userAgent: string | string[];
      allow: string;
      disallow: string[];
    }[];
    const ai = rules.find((r) => Array.isArray(r.userAgent));
    expect(ai?.userAgent).toEqual(
      expect.arrayContaining(["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Claude-SearchBot"]),
    );
    expect(ai?.allow).toBe("/");
    expect(ai?.disallow).toEqual(rules[0].disallow);
  });
});
