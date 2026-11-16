// Rodar: node scripts/deps-audit.test.js
const assert = require('node:assert');
const { parseAudit, summarize, hasBlockingProductionIssue, format } = require('./deps-audit');

const line = (id, name, severity, dev, version, path, patched = '>=2.0.0') =>
  JSON.stringify({
    type: 'auditAdvisory',
    data: {
      resolution: { id, path, dev, optional: false, bundled: false },
      advisory: {
        id, module_name: name, severity, title: `vuln ${name}`, patched_versions: patched, url: `https://x/${id}`,
        findings: [{ version, paths: [path] }],
      },
    },
  });
const summary = JSON.stringify({ type: 'auditSummary', data: {} });

// Mesmo advisory em dois caminhos: um só de dev e outro de produção => conta como PRODUÇÃO.
const mixed = [line(1, 'multer', 'high', true, '2.4.0', 'a>multer'), line(1, 'multer', 'high', false, '2.4.0', 'b>multer'), summary].join('\n');
let advisories = parseAudit(mixed);
assert.strictEqual(advisories.length, 1, 'um advisory em vários caminhos vira uma entrada só');
assert.strictEqual(advisories[0].dev, false, 'um caminho de produção basta para contar como produção');
assert.strictEqual(advisories[0].paths.length, 2);
assert.strictEqual(hasBlockingProductionIssue(advisories), true);

// Só desenvolvimento, mesmo alta: não bloqueia o modo --strict.
advisories = parseAudit([line(2, 'undici', 'high', true, '7.29.0', 'nx>undici'), summary].join('\n'));
assert.strictEqual(advisories[0].dev, true);
assert.strictEqual(hasBlockingProductionIssue(advisories), false);

// Produção só moderada ou baixa: não bloqueia.
advisories = parseAudit([line(3, 'glob', 'moderate', false, '13.0.6', 'x>glob'), line(4, 'deepmerge', 'low', false, '4.3.1', 'y>deepmerge', '<0.0.0'), summary].join('\n'));
assert.strictEqual(hasBlockingProductionIssue(advisories), false);

// Ordem: mais grave primeiro; resumo por escopo.
advisories = parseAudit([
  line(5, 'b', 'low', false, '1.0.0', 'p>b'), line(6, 'a', 'critical', false, '1.0.0', 'p>a'),
  line(7, 'c', 'moderate', true, '1.0.0', 'p>c'), summary,
].join('\n'));
assert.deepStrictEqual(advisories.map((a) => a.severity), ['critical', 'moderate', 'low']);
assert.deepStrictEqual(summarize(advisories), { production: { critical: 1, low: 1 }, development: { moderate: 1 } });

// Linhas que não são JSON (aviso do yarn) são ignoradas, e a saída diz quando não há correção publicada.
const text = format(parseAudit(['warning solto', line(8, 'deepmerge', 'low', false, '4.3.1', 'y>deepmerge', '<0.0.0'), summary].join('\n')));
assert.match(text, /sem correção publicada/);
assert.match(text, /PROD deepmerge@4.3.1/);
assert.strictEqual(format([]), 'Nenhuma vulnerabilidade conhecida no yarn.lock.');

console.log('deps-audit.test.js ok');
