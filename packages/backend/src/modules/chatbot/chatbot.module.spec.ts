import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ChatbotModule } from './chatbot.module';

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

describe('ChatbotModule', () => {
  it('só providers: sem controller nem rota', () => {
    expect(Reflect.getMetadata('controllers', ChatbotModule)).toBeUndefined();
    const files = listFiles(__dirname).filter((f) => !f.endsWith('.spec.ts'));
    expect(files.filter((f) => /controller|\.gateway\./i.test(f))).toEqual([]);
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/@(Controller|Sse|Get|Post)\(/);
    }
  });

  it('não está no AppModule', () => {
    const app = readFileSync(join(__dirname, '..', '..', 'app.module.ts'), 'utf8');
    expect(app).not.toContain('ChatbotModule');
  });

  it('o agente não usa Prisma nem grava AiGeneration', () => {
    const files = listFiles(join(__dirname, 'agent')).filter((f) => !f.endsWith('.spec.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/aiGeneration\.|PrismaService/);
    }
  });
});
