#!/usr/bin/env node
// Adiciona as mesmas dependências ao backend e ao frontend: `yarn both:add <pacote...> [flags do yarn add]`.
// Existe porque o Yarn 1 só anexa argumentos ao fim de um script, então `yarn add $1 && ... yarn add $1` não
// recebe o pacote (e `$1` nem existe no cmd do Windows).
const { spawnSync } = require('node:child_process');

const WORKSPACES = ['@projeto-feedback-prod/backend', '@projeto-feedback-prod/frontend'];

const args = process.argv.slice(2);
if (!args.some((arg) => !arg.startsWith('-'))) {
  console.error('Uso: yarn both:add <pacote...> [--dev|-D ...]');
  process.exit(1);
}

for (const workspace of WORKSPACES) {
  console.log(`\n> yarn workspace ${workspace} add ${args.join(' ')}`);
  // shell no Windows: `yarn` é um .cmd e o spawn direto não o encontra.
  const result = spawnSync('yarn', ['workspace', workspace, 'add', ...args], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
