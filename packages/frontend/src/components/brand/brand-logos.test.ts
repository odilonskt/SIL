import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  CHANNEL_LOGOS,
  MARKETPLACE_LOGOS,
  channelLogoSrc,
  marketplaceLogoSrc,
} from "./brand-logos";

const PUBLIC_DIR = join(__dirname, "../../../public");
const LOGOS_DIR = join(PUBLIC_DIR, "logos");
const SCHEMA = join(__dirname, "../../../../backend/prisma/schema.prisma");
const MAX_BYTES = 200 * 1024;

function prismaEnum(name: string): string[] {
  const schema = readFileSync(SCHEMA, "utf8");
  const body = new RegExp(String.raw`enum ${name} \{([^}]*)\}`).exec(schema)?.[1];
  if (!body) {
    throw new Error(`enum ${name} não encontrado em schema.prisma`);
  }
  return body
    .split("\n")
    .map((line) => line.split("//")[0].trim())
    .filter(Boolean);
}

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

const byName = (a: string, b: string) => a.localeCompare(b);

describe("mapa de logos de lojas e canais", () => {
  it("cobre toda loja do enum Marketplace do backend", () => {
    expect(Object.keys(MARKETPLACE_LOGOS).sort(byName)).toEqual(
      prismaEnum("Marketplace").sort(byName)
    );
  });

  it("cobre todo canal do enum SocialPlatform do backend", () => {
    expect(Object.keys(CHANNEL_LOGOS).sort(byName)).toEqual(
      prismaEnum("SocialPlatform").sort(byName)
    );
  });

  it("todo logo apontado existe em public/logos", () => {
    const paths = [...Object.values(MARKETPLACE_LOGOS), ...Object.values(CHANNEL_LOGOS)].filter(
      (path): path is string => path !== null
    );
    for (const path of paths) {
      expect(path).toMatch(/^\/logos\//);
      expect(existsSync(join(PUBLIC_DIR, path))).toBe(true);
    }
  });

  it("todo arquivo de loja ou canal está no mapa (sem logo esquecido fora do ponto único)", () => {
    const used = new Set([...Object.values(MARKETPLACE_LOGOS), ...Object.values(CHANNEL_LOGOS)]);
    for (const folder of ["marketplaces", "channels"]) {
      for (const file of readdirSync(join(LOGOS_DIR, folder))) {
        expect(used).toContain(`/logos/${folder}/${file}`);
      }
    }
  });

  it("valor desconhecido da API não tem logo (a tela mostra a inicial)", () => {
    expect(marketplaceLogoSrc("LOJA_NOVA")).toBeNull();
    expect(marketplaceLogoSrc("toString")).toBeNull();
    expect(channelLogoSrc("CANAL_NOVO")).toBeNull();
    expect(marketplaceLogoSrc("AMAZON")).toBe("/logos/marketplaces/amazon.svg");
    expect(channelLogoSrc("TELEGRAM")).toBe("/logos/channels/telegram.svg");
  });

  it("README de public/logos registra cada arquivo de loja, canal e parceiro", () => {
    const readme = readFileSync(join(LOGOS_DIR, "README.md"), "utf8");
    for (const folder of ["marketplaces", "channels", "partners"]) {
      for (const file of readdirSync(join(LOGOS_DIR, folder))) {
        expect(readme).toContain(`${folder}/${file}`);
      }
    }
  });
});

const RASTER_DATA_HREF = /^data:image\/(?:png|jpeg|gif|webp);base64,/i;

/**
 * `href` e `xlink:href` lidos depois do parser XML, que decodifica entidades (`&#47;` vira `/`).
 * Só passam âncora local (`#id`) e imagem raster embutida; qualquer outro valor pode buscar recurso externo.
 */
function unsafeHrefs(svg: string): string[] {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    return ["(SVG inválido)"];
  }
  return Array.from(doc.querySelectorAll("*"))
    .flatMap((element) => Array.from(element.attributes))
    .filter((attribute) => attribute.localName === "href")
    .map((attribute) => attribute.value.trim())
    .filter((value) => !value.startsWith("#") && !RASTER_DATA_HREF.test(value));
}

describe("unsafeHrefs", () => {
  const svg = (attrs: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image ${attrs}/></svg>`;

  it.each([
    ["URL literal", 'href="https://example.invalid/a.png"'],
    ["URL com barras codificadas", 'href="https:&#47;&#47;example.invalid/a.png"'],
    ["URL codificada duas vezes", 'href="https:&amp;#47;&amp;#47;example.invalid/a.png"'],
    ["xlink:href externo", 'xlink:href="//example.invalid/a.png"'],
    ["data: de SVG", 'href="data:image/svg+xml;base64,PHN2Zz4="'],
  ])("rejeita %s", (_name, attrs) => {
    expect(unsafeHrefs(svg(attrs))).toHaveLength(1);
  });

  it.each([
    ["âncora local", 'href="#local"'],
    ["PNG embutido", 'href="data:image/png;base64,iVBORw0KGgo="'],
  ])("aceita %s", (_name, attrs) => {
    expect(unsafeHrefs(svg(attrs))).toEqual([]);
  });
});

describe("regra de segurança dos arquivos de logo", () => {
  const files = filesIn(LOGOS_DIR).filter((file) => !file.endsWith(".md"));

  it.each(files)("%s tem até 200 KB", (file) => {
    expect(statSync(file).size).toBeLessThanOrEqual(MAX_BYTES);
  });

  it.each(files.filter((file) => file.endsWith(".svg")))(
    "%s não tem script, evento, foreignObject nem recurso externo",
    (file) => {
      const svg = readFileSync(file, "utf8");
      expect(svg).not.toMatch(/<script/i);
      expect(svg).not.toMatch(/\son[a-z]+\s*=/i);
      expect(svg).not.toMatch(/foreignObject/i);
      expect(svg).not.toMatch(/href\s*=\s*["']\s*(?:[a-z]+:)?\/\//i);
      expect(unsafeHrefs(svg)).toEqual([]);
    }
  );
});
