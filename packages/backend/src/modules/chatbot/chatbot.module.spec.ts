import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ChatbotController } from './chatbot.controller';
import { ChatbotModule } from './chatbot.module';

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

describe('ChatbotModule', () => {
  it('expõe só o ChatbotController', () => {
    expect(Reflect.getMetadata('controllers', ChatbotModule)).toEqual([ChatbotController]);
  });

  it('está no AppModule (a flag CHATBOT_ENABLED decide se as rotas existem)', () => {
    const app = readFileSync(join(__dirname, '..', '..', 'app.module.ts'), 'utf8');
    expect(app).toContain('ChatbotModule');
  });

  it('nenhuma rota usa @SkipThrottle nem @Public (BR-CHAT-011)', () => {
    const files = listFiles(__dirname).filter((f) => !f.endsWith('.spec.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/@(SkipThrottle|Public)\(/);
    }
  });

  it('o agente não usa Prisma nem grava AiGeneration', () => {
    const files = listFiles(join(__dirname, 'agent')).filter((f) => !f.endsWith('.spec.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/aiGeneration\.|PrismaService/);
    }
  });

  it('nenhum arquivo do chat usa o contador que falha aberto', () => {
    const files = listFiles(__dirname).filter((f) => !f.endsWith('.spec.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/incrementCounter|claimOnce/);
    }
  });
});
