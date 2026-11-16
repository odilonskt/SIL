import robots from "./robots";

describe("robots", () => {
  it("libera o site, bloqueia API e áreas logadas e aponta o sitemap", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br";
    const result = robots();
    const rule = (Array.isArray(result.rules) ? result.rules[0] : result.rules) as {
      allow: string;
      disallow: string[];
    };
    expect(rule.allow).toBe("/");
    expect(rule.disallow).toEqual(
      expect.arrayContaining(["/api/", "/dashboard", "/login", "/admin"]),
    );
    expect(result.sitemap).toBe("https://exemplo.com.br/sitemap.xml");
  });
});
