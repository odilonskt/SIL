// repo_outline: assinaturas/exports de um .ts/.tsx, sem corpos nem comentários.
// shortcut: só declarações exportadas no topo do arquivo; membros privados omitidos.
import fs from 'node:fs';
import ts from 'typescript';
import { ROOT, ToolError, cap, confine } from './guard.mjs';

const MAX_FILE = 512 * 1024;
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function outlineSource(text, fileName = 'x.ts') {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const afterDecorators = (node) => {
    const decos = ts.canHaveDecorators(node) ? ts.getDecorators(node) : undefined;
    return decos?.length ? decos.at(-1).end : node.getStart(sf);
  };
  // Texto do nó sem decoradores, cortado antes do corpo ou do inicializador.
  const sig = (node, end = (node.body ?? node.initializer)?.getFullStart() ?? node.end) =>
    clip(flat(sf.text.slice(afterDecorators(node), end)).replace(/\s*=>?\s*$/, ''), 300);
  const isPrivate = (m) =>
    m.name?.kind === ts.SyntaxKind.PrivateIdentifier || ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword);
  const out = [];
  for (const st of sf.statements) {
    const exported = ts.canHaveModifiers(st) && ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported && !ts.isExportDeclaration(st) && !ts.isExportAssignment(st)) continue;
    if (ts.isClassDeclaration(st)) {
      out.push(`${line(st)}: ${sig(st, st.members.pos - 1)}`);
      for (const m of st.members) if (!isPrivate(m)) out.push(`  ${line(m)}: ${sig(m)}`);
    } else if (ts.isVariableStatement(st)) {
      out.push(`${line(st)}: ${sig(st, st.declarationList.declarations[0].initializer?.getFullStart() ?? st.end)}`);
    } else if (ts.isFunctionDeclaration(st)) {
      out.push(`${line(st)}: ${sig(st)}`);
    } else {
      out.push(`${line(st)}: ${clip(flat(sf.text.slice(afterDecorators(st), st.end)), 400)}`);
    }
  }
  return out.join('\n') || '(sem exports)';
}

export function repoOutline({ path: p } = {}, root = ROOT) {
  const { abs, rel } = confine(p, root);
  if (!/\.tsx?$/.test(rel)) throw new ToolError('erro: só arquivos .ts/.tsx');
  if (fs.statSync(abs).size > MAX_FILE) throw new ToolError('erro: arquivo acima de 512 KB');
  return cap(`${rel} (assinaturas; sem corpos nem comentários)\n${outlineSource(fs.readFileSync(abs, 'utf8'), rel)}`);
}
