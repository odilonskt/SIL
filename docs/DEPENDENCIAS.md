# Dependências npm: atualização e vulnerabilidades

## O que atualiza sozinho

O **Dependabot** (`.github/dependabot.yml`) abre PR toda semana contra a `develop`:

- **npm** (workspaces, `yarn.lock` na raiz): um PR agrupado de `minor` e `patch` (até 5 abertos), prefixo `chore(deps)`.
- **GitHub Actions**: um PR agrupado, prefixo `chore(ci)`, mantendo as actions pinadas por SHA.
- **Major fica de fora de propósito** (`ignore: version-update:semver-major`): `@types/node` 26 com runtime Node 22, ou
  `@nestjs/testing` 12 com o resto do Nest em 11, quebram o build e só geram PR vermelho. Major é decisão manual, em
  branch própria (ver "Major" abaixo).

O PR do Dependabot passa pelo mesmo fluxo de qualquer outro: valide localmente (`yarn ci:agent`, ver `CI_AGENTES.md`)
enquanto o CI do GitHub estiver parado, e só então mergeie.

## Relatório local de vulnerabilidades

```bash
yarn deps:audit          # relatório (sempre sai 0)
yarn deps:audit:strict   # sai 1 se houver vulnerabilidade ALTA ou CRÍTICA em dependência de PRODUÇÃO
node scripts/deps-audit.js --json
```

Lê o `yarn.lock` da branch em que você está (precisa de rede, não precisa de `node_modules`) e separa:

- **PROD**: pacote que roda em produção. Um caminho que não seja só de desenvolvimento basta para contar como produção.
- **dev**: ferramenta de build, teste ou lint (Nx, Jest, typescript-eslint...). Não vai para a imagem de produção.

Por que existe: os **alertas do GitHub medem a branch padrão** (`main`), que costuma estar atrás da `develop`. Um alerta
de um pacote que a `develop` já corrigiu continua aberto até a `develop` chegar à `main`. Este relatório mostra o estado
real da branch de trabalho. Se não houver rede ou o registro estiver fora do ar, o script sai com 2 e avisa que **nada
foi verificado** (não declara "limpo").

## Como tratar o que o relatório mostra

1. **Existe correção e é minor/patch**: o Dependabot costuma resolver na semana seguinte. Para não esperar, rode
   `yarn upgrade <pacote>` ou `yarn upgrade-interactive --latest` num worktree e valide.
2. **O pacote vulnerável é dependência de outra ferramenta que o prende** (ex.: o `nx` fixa `undici@7.29.0`): o PR do
   Dependabot não consegue sair. Use `resolutions` no `package.json` raiz (Yarn 1) para forçar a versão corrigida dentro
   da mesma série e rode `yarn install` para regenerar o `yarn.lock` (o `yarn.lock` não é editado à mão). Só force
   dentro da mesma major; saltar de major dentro de uma ferramenta pode quebrá-la.
3. **Só a major corrige**: veja "Major".
4. **"sem correção publicada"**: não há o que atualizar. Avalie se o código vulnerável é alcançável no uso do projeto e
   registre a decisão em `SECURITY_ISSUES.md`.

## Major

Faça numa branch própria (`chore/<pacote>-<versão>`): atualize o pacote e tudo que depende dele junto (o Nest e seus
plugins sobem juntos), rode `tsc`, lint e a suíte inteira, e só então abra o PR. Confira `engines.node` (`>=22 <23`) antes
de aceitar uma major de `@types/node`, de ferramenta de build ou de runtime.
