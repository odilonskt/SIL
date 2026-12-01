import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Caminhos com `/` em qualquer sistema: no Windows `relative` devolve `\` e as comparações abaixo falhariam.
const rel = (from: string, to: string) => relative(from, to).split(sep).join('/');

/**
 * Guarda da fronteira do módulo, para ele continuar EXTRAÍVEL como microsserviço (docs/MIGRACAO_MONITOR.md).
 * `domain/` e `application/` só conhecem a si mesmos e o núcleo compartilhado abaixo; tudo o que fala com o resto do
 * monolito (Prisma, Redis, providers de loja, posts, planos, Z-API) fica em `infrastructure/`, atrás de uma porta.
 * Se este teste quebrar, o import novo é uma costura nova: ou vira porta, ou entra na lista com justificativa.
 */
const ROOT = __dirname;

/** Núcleo compartilhado permitido: código puro e sem estado, que numa extração vira biblioteca ou é copiado. */
const SHARED_KERNEL = [
  'shared/http/egress-guard', // barreira de SSRF (biblioteca)
  'shared/http/robots', // leitor de robots.txt: função pura, sem import nenhum
];

const FRAMEWORK = [/^@nestjs\/common$/, /^node:/];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return name.endsWith('.ts') && !name.endsWith('.spec.ts') ? [path] : [];
  });
}

function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/gms)].map(
    (m) => m[1] ?? '',
  );
}

function violations(layer: 'domain' | 'application', allowedLayers: string[]): string[] {
  const found: string[] = [];
  for (const file of sourceFiles(join(ROOT, layer))) {
    for (const spec of importsOf(file)) {
      if (FRAMEWORK.some((re) => re.test(spec))) {
        continue;
      }
      if (spec.startsWith('.')) {
        const target = rel(ROOT, join(file, '..', spec));
        if (allowedLayers.some((l) => target === l || target.startsWith(`${l}/`))) {
          continue;
        }
        found.push(`${rel(ROOT, file)} -> ${spec}`);
        continue;
      }
      found.push(`${rel(ROOT, file)} -> ${spec}`);
    }
  }
  return found;
}

describe('fronteira do módulo offer-monitor (extraível como microsserviço)', () => {
  it('domain/ só importa o próprio domain, o framework mínimo e o núcleo compartilhado', () => {
    const bad = violations('domain', ['domain']).filter(
      (v) => !SHARED_KERNEL.some((ok) => v.endsWith(ok)),
    );
    expect(bad).toEqual([]);
  });

  it('application/ só importa application, domain, o framework mínimo e o núcleo compartilhado', () => {
    const bad = violations('application', ['application', 'domain']).filter(
      (v) => !SHARED_KERNEL.some((ok) => v.endsWith(ok)),
    );
    expect(bad).toEqual([]);
  });

  it('o núcleo compartilhado é só o declarado (não cresce sem querer)', () => {
    expect(SHARED_KERNEL).toHaveLength(2);
  });

  it('nenhuma camada interna importa infrastructure/ ou presentation/', () => {
    const bad = [
      ...sourceFiles(join(ROOT, 'domain')),
      ...sourceFiles(join(ROOT, 'application')),
    ].flatMap((file) =>
      importsOf(file)
        .filter((spec) => /(^|\/)(infrastructure|presentation)(\/|$)/.test(spec))
        .map((spec) => `${relative(ROOT, file)} -> ${spec}`),
    );
    expect(bad).toEqual([]);
  });
});
