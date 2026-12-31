import { absoluteUrl } from "./seo";
import { blogPosting, breadcrumbList, softwareApplication } from "./structured-data";

describe("breadcrumbList", () => {
  it("numera a partir de 1, na ordem dada, com URLs absolutas", () => {
    const data = breadcrumbList([
      { name: "Início", path: "/" },
      { name: "Blog", path: "/blog" },
      { name: "Um post", path: "/blog/um-post" },
    ]);

    expect(data["@type"]).toBe("BreadcrumbList");
    expect(data.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Início", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Blog", item: absoluteUrl("/blog") },
      { "@type": "ListItem", position: 3, name: "Um post", item: absoluteUrl("/blog/um-post") },
    ]);
  });
});

describe("softwareApplication", () => {
  it("só tem os campos que a página mostra: sem preço, nota nem avaliação", () => {
    const data = softwareApplication({ name: "SIL", description: "Texto do hero" });

    expect(data).toEqual({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "SIL",
      description: "Texto do hero",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: absoluteUrl("/"),
    });
  });
});

describe("blogPosting", () => {
  it("leva só o que o post mostra, com URL absoluta e sem data de revisão inventada", () => {
    const data = blogPosting({ title: "T", path: "/blog/t", date: "2026-08-18" });

    expect(data).toMatchObject({
      "@type": "BlogPosting",
      headline: "T",
      datePublished: "2026-08-18",
    });
    expect(String(data.mainEntityOfPage)).toMatch(/^https?:\/\/.+\/blog\/t$/);
    expect(data.author).toBeUndefined();
    expect(data.dateModified).toBeUndefined();
    const revised = blogPosting({
      title: "T",
      path: "/blog/t",
      date: "2026-08-18",
      updated: "2026-12-31",
    });
    expect(revised.dateModified).toBe("2026-12-31");
  });
});
