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
    }
  );
});
