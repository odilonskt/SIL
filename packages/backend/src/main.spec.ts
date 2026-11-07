import { readFileSync } from 'fs';
import { join } from 'path';

// #60: sem `app.enableShutdownHooks()`, um SIGTERM no meio de um job do
// BullMQ (deploy, restart) derruba o processo sem dar chance de
// `onModuleDestroy` (Prisma, workers) rodarem. `main.ts` não tem um spec de
// unidade típico (é um bootstrap imperativo que chama `NestFactory.create`
// de verdade e sobe a aplicação inteira) — então, como o próprio tasks.md
// desta change permite, a prova aqui é estática: o código-fonte do bootstrap
// precisa chamar `app.enableShutdownHooks()` depois de `NestFactory.create`.
describe('main.ts — shutdown gracioso (#60)', () => {
  const source = readFileSync(join(__dirname, 'main.ts'), 'latin1');

  it('chama app.enableShutdownHooks() depois de NestFactory.create', () => {
    const createIndex = source.indexOf('NestFactory.create');
    const shutdownIndex = source.indexOf('enableShutdownHooks');

    expect(createIndex).toBeGreaterThan(-1);
    expect(shutdownIndex).toBeGreaterThan(-1);
    expect(shutdownIndex).toBeGreaterThan(createIndex);
  });
});
