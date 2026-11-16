import { BlogJsonLd } from "./blog-json-ld";

function render(props: Parameters<typeof BlogJsonLd>[0]) {
  const el = BlogJsonLd(props);
  const json = el.props.dangerouslySetInnerHTML.__html as string;
  return { json, parsed: JSON.parse(json) as Record<string, unknown>[] };
}

const base = {
  title: "Como gerar seu primeiro link",
  description: "Passo a passo",
  url: "/blog/como-gerar",
  date: "2026-08-04",
};

describe("BlogJsonLd", () => {
  it("tem BlogPosting com data e URL absoluta, e BreadcrumbList", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br";
    const { parsed } = render({ ...base, author: "Equipe SIL" });
    expect(parsed.map((d) => d["@type"])).toEqual(["BlogPosting", "BreadcrumbList"]);
    expect(parsed[0]).toMatchObject({
      headline: base.title,
      datePublished: "2026-08-04",
      url: "https://exemplo.com.br/blog/como-gerar",
      author: { "@type": "Organization", name: "Equipe SIL" },
    });
  });

  it("sem autor usa a marca e nunca inventa avaliação", () => {
    const { json, parsed } = render(base);
    expect(parsed[0]).toMatchObject({ author: { name: "SIL" } });
    expect(json).not.toMatch(/AggregateRating|"Review"|ratingValue/);
  });

  it("não deixa o texto fechar a tag script", () => {
    expect(render({ ...base, title: "</script><b>x" }).json).not.toContain("<");
  });

  it("inclui keywords só quando o post tem", () => {
    expect(render(base).parsed[0]).not.toHaveProperty("keywords");
    expect(render({ ...base, keywords: ["LGPD", "dados pessoais"] }).parsed[0]).toMatchObject({
      keywords: "LGPD, dados pessoais",
    });
  });
});
