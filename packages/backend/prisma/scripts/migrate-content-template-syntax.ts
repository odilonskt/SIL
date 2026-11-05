import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import {
  translateTemplateBody,
  usesUnsupportedVariable,
} from '../../src/modules/content/utils/template-syntax-migration';

/**
 * Migração de dados ÚNICA (rodar uma vez ao fazer deploy da change
 * `validar-templates-de-conteudo`): converte `ContentTemplate.body` da
 * sintaxe antiga de chave dupla em inglês (`{{productName}}`) para a nova
 * sintaxe de chave simples em pt-BR (`{nome}`) — tabela de tradução em
 * `openspec/changes/validar-templates-de-conteudo/design.md` (D1).
 *
 * `{{productDescription}}` e `{{couponDiscount}}` não têm par no conjunto
 * fechado de 8 variáveis da issue #194: um template que as use NÃO é
 * convertido (ficaria com sintaxe mista, inválida de qualquer jeito) — ele
 * entra no relatório impresso no final, pra decisão manual de produto
 * (reescrever o texto, embutir o valor como texto fixo, etc.), nunca
 * convertido silenciosamente.
 *
 * Uso: yarn --cwd packages/backend migrate:content-template-syntax
 */

interface TemplateRow {
  id: string;
  userId: string;
  name: string;
  body: string;
}

async function run(prisma: PrismaClient): Promise<void> {
  const templates: TemplateRow[] = await prisma.contentTemplate.findMany({
    select: { id: true, userId: true, name: true, body: true },
  });

  const skipped: TemplateRow[] = [];
  let converted = 0;

  for (const template of templates) {
    if (usesUnsupportedVariable(template.body)) {
      skipped.push(template);
      continue;
    }

    const newBody = translateTemplateBody(template.body);
    if (newBody !== template.body) {
      await prisma.contentTemplate.update({
        where: { id: template.id },
        data: { body: newBody },
      });
      converted += 1;
    }
  }

  console.log(
    `Migração de sintaxe de templates: ${converted} convertido(s) de ${templates.length} analisado(s).`,
  );
  if (skipped.length > 0) {
    console.log(
      `\n${skipped.length} template(s) NÃO convertido(s) — usam {{productDescription}} ou ` +
        '{{couponDiscount}}, sem variável equivalente no conjunto fechado novo. Decisão manual ' +
        'necessária (reescrever ou embutir o valor como texto fixo):\n',
    );
    for (const t of skipped) {
      console.log(`  - id=${t.id} userId=${t.userId} name="${t.name}"`);
    }
  }
}

async function main(): Promise<void> {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    await run(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
