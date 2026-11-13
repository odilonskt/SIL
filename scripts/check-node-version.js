#!/usr/bin/env node
// Garante uma versão só de Node no monorepo: o Node em uso, .nvmrc e todo `node-version:` dos workflows.
// Node puro, sem dependências. Uso: node scripts/check-node-version.js (pre-push e job "Versão do Node").
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const expected = fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim().replace(/^v/, '').split('.')[0];
const errors = [];

const current = process.versions.node.split('.')[0];
if (current !== expected) errors.push(`Node em uso é ${process.versions.node}, o projeto usa ${expected} (.nvmrc)`);

const dir = path.join(root, '.github', 'workflows');
for (const file of fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
  for (const m of fs.readFileSync(path.join(dir, file), 'utf8').matchAll(/node-version:\s*\[?\s*['"]?(\d+)/g)) {
    if (m[1] !== expected) errors.push(`${file}: node-version ${m[1]}, esperado ${expected}`);
  }
}

if (errors.length) {
  for (const e of errors) console.error(`check-node-version: ${e}`);
  process.exit(1);
}
console.log(`check-node-version: Node ${expected} ok`);
