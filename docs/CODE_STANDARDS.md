# 🎨 Padrão de Código - Guia Completo

## 📋 Índice

- [ESLint](#eslint)
- [Prettier](#prettier)
- [Convenções](#convenções)
- [TypeScript](#typescript)
- [React/Next.js](#reactnextjs)
- [NestJS/Backend](#nestjsbackend)
- [Git Hooks](#git-hooks)
- [Checklist](#checklist)

---

## 🔍 ESLint

### Configuração por Pacote

#### Backend (NestJS)

Arquivo: `packages/backend/.eslintrc.json`

**Regras principais:**

- ✅ Type-safe com `@typescript-eslint`
- ✅ Sem `any` permitido
- ✅ Imports organizados
- ✅ Naming convention: camelCase
- ✅ Sem console.log em produção
- ✅ Sem debugger
- ✅ Imports circulares detectados

**Executar:**

```bash
cd packages/backend
yarn lint        # Lint e corrigir
yarn lint:check  # Apenas verificar
```

#### Frontend (Next.js)

Arquivo: `packages/frontend/.eslintrc.json`

**Regras principais:**

- ✅ React hooks corretamente utilizados
- ✅ Keys em listas obrigatória
- ✅ No self-closing violations
- ✅ Props validadas
- ✅ Nenhum `any` permitido
- ✅ Imports organizados
- ✅ Sem consoles em produção

**Executar:**

```bash
cd packages/frontend
yarn lint        # Lint e corrigir
yarn lint:check  # Apenas verificar
```

### Regras Críticas (Error)

| Regra                                     | Descrição                 | Ação     |
| ----------------------------------------- | ------------------------- | -------- |
| `@typescript-eslint/no-explicit-any`      | Proíbe `any` type         | ❌ Erro  |
| `@typescript-eslint/no-floating-promises` | Promises não aguardadas   | ❌ Erro  |
| `import/no-cycle`                         | Importações circulares    | ❌ Erro  |
| `no-console`                              | console.log em produção   | ⚠️ Aviso |
| `no-debugger`                             | debugger statements       | ❌ Erro  |
| `eqeqeq`                                  | Comparações estritas      | ❌ Erro  |
| `prefer-const`                            | Use const ao invés de let | 🔴 Erro  |

---

## 🎨 Prettier

### Configuração Global

Arquivo: `.prettierrc.json`

```json
{
  "semi": true,
  "trailingComma": "es5",
  "singleQuote": true,
  "printWidth": 100,
  "tabWidth": 2,
  "useTabs": false,
  "bracketSpacing": true,
  "arrowParens": "always",
  "endOfLine": "lf"
}
```

### Ignore

Arquivo: `.prettierignore`

```
dist
build
node_modules
.next
coverage
```

### Executar

```bash
# Formatar tudo
yarn format

# Verificar formatação
yarn format:check

# Formatar específico
prettier --write "src/**/*.{ts,tsx,json,md}"
```

---

## 📝 Convenções

### Imports

**❌ Errado:**

```typescript
import * as fs from 'fs';
import lodash from 'lodash';
import { z } from 'zod';
import { Component } from 'react';
```

**✅ Certo:**

```typescript
import fs from 'fs';
import { map, filter } from 'lodash';
import type { z } from 'zod';
import { FC } from 'react';
```

**Ordem de Imports:**

```typescript
// 1. Node/External builtins
import fs from 'fs';
import path from 'path';

// 2. External packages
import { Injectable } from '@nestjs/common';
import axios from 'axios';

// 3. Internal absolute imports
import { UserService } from '@/services/user.service';
import type { User } from '@/types/user';

// 4. Relative imports
import { helper } from '../utils/helper';

// 5. Everything else (styles, etc)
import './styles.css';
```

### Naming Conventions

| Caso                | Padrão         | Exemplo                        |
| ------------------- | -------------- | ------------------------------ |
| **Variables**       | camelCase      | `const userName = 'João'`      |
| **Constants**       | UPPER_CASE     | `const MAX_RETRIES = 3`        |
| **Functions**       | camelCase      | `function getUserData() {}`    |
| **Classes**         | PascalCase     | `class UserService {}`         |
| **Interfaces**      | PascalCase     | `interface IUserRepository {}` |
| **Types**           | PascalCase     | `type UserData = { ... }`      |
| **Enums**           | PascalCase     | `enum UserRole {}`             |
| **Private members** | \_camelCase    | `private _userId: string`      |
| **Booleans**        | isXxx / hasXxx | `const isActive = true`        |
| **Files**           | kebab-case     | `user-service.ts`              |
| **Folders**         | kebab-case     | `user-profile/`                |

### Comentários

**❌ Errado:**

```typescript
// incrementa i
i++;

// ação do usuário
function handleClick() {}
```

**✅ Certo:**

```typescript
// Comentários descritivos apenas para lógica complexa
// Explicar O QUÊ e POR QUÊ, não O COMO

// Calcular juros compostos com taxa anual de 5%
const interest = principal * Math.pow(1.05, years);

// As funções devem ser auto-explicativas
function handleUserClick() {}
```

---

## 🔤 TypeScript

### Tipos Explícitos

**❌ Errado:**

```typescript
function add(a, b) {
  return a + b;
}

const result = add(1, 2);
```

**✅ Certo:**

```typescript
function add(a: number, b: number): number {
  return a + b;
}

const result: number = add(1, 2);
```

### Generics

**❌ Errado:**

```typescript
interface Container {
  value: any;
}
```

**✅ Certo:**

```typescript
interface Container<T> {
  value: T;
}

// Uso
const numberContainer: Container<number> = { value: 42 };
```

### Type vs Interface

**Use Interface para:**

- Contratos de classes
- Estruturas que serão estendidas

**Use Type para:**

- Tipos de dados primitivos
- Unions e Intersections
- Tipos utilitários

```typescript
// Interface - Estruturável
interface User {
  id: string;
  name: string;
}

// Type - Para unions
type Status = 'active' | 'inactive' | 'pending';

// Type - Para utilitários
type ReadonlyUser = Readonly<User>;
```

---

## ⚛️ React/Next.js

### Componentes Funcionais

**❌ Errado:**

```typescript
export const Button = (props) => (
  <button {...props}>{props.children}</button>
);
```

**✅ Certo:**

```typescript
import { FC, ReactNode } from 'react';

interface ButtonProps {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}

export const Button: FC<ButtonProps> = ({
  children,
  onClick,
  className,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={className}
  >
    {children}
  </button>
);
```

### Hooks

**❌ Errado:**

```typescript
useEffect(() => {
  fetchData();
}, []); // Falta dependência

useEffect(() => {
  const timer = setInterval(() => {
    setCount(count + 1);
  }, 1000);
}); // Sem cleanup
```

**✅ Certo:**

```typescript
import { useEffect, useState } from 'react';

const [count, setCount] = useState(0);

useEffect(() => {
  const timer = setInterval(() => {
    setCount((prev) => prev + 1);
  }, 1000);

  return () => clearInterval(timer);
}, []);
```

### Props Destructuring

**❌ Errado:**

```typescript
const Card = (props) => (
  <div>
    <h1>{props.title}</h1>
    <p>{props.description}</p>
  </div>
);
```

**✅ Certo:**

```typescript
interface CardProps {
  title: string;
  description: string;
}

export const Card: FC<CardProps> = ({ title, description }) => (
  <div>
    <h1>{title}</h1>
    <p>{description}</p>
  </div>
);
```

---

## 🦅 NestJS/Backend

### Estrutura de Módulo

```
feature/
├── feature.module.ts          (módulo principal)
├── feature.controller.ts      (rotas HTTP)
├── feature.service.ts         (lógica de negócio)
├── feature.service.spec.ts    (testes)
├── entities/
│   └── feature.entity.ts
├── dto/
│   ├── create-feature.dto.ts
│   └── update-feature.dto.ts
└── guards/
    └── feature.guard.ts       (se necessário)
```

### Injeção de Dependência

**❌ Errado:**

```typescript
@Injectable()
export class UserService {
  constructor() {
    this.repository = new UserRepository();
  }
}
```

**✅ Certo:**

```typescript
@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly emailService: EmailService
  ) {}

  async createUser(dto: CreateUserDto): Promise<User> {
    // uso de userRepository
  }
}
```

### DTOs (Data Transfer Objects)

**❌ Errado:**

```typescript
export class UserDto {
  name: string;
  email: string;
  password: string;
}
```

**✅ Certo:**

```typescript
import { IsEmail, IsString, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;
}

// Separar DTOs para diferentes operações
export class UpdateUserDto extends PartialType(CreateUserDto) {}
```

### Guards e Decoradores

**❌ Errado:**

```typescript
@Controller('users')
export class UserController {
  @Get()
  getAllUsers(req) {
    if (!req.user) {
      throw new UnauthorizedException();
    }
    // ...
  }
}
```

**✅ Certo:**

```typescript
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UserController {
  @Get()
  getAllUsers(@CurrentUser() user: JwtPayload): Promise<User[]> {
    // Usuário já está autenticado garantido
  }

  @Get('public')
  @Public()
  getPublicData(): Promise<PublicData[]> {
    // Rota pública
  }
}
```

### Error Handling

**❌ Errado:**

```typescript
@Get(':id')
getUser(@Param('id') id: string) {
  const user = this.userService.findOne(id);
  if (!user) {
    throw new Error('User not found');
  }
  return user;
}
```

**✅ Certo:**

```typescript
@Get(':id')
async getUser(@Param('id') id: string): Promise<User> {
  const user = await this.userService.findOne(id);
  if (!user) {
    throw new NotFoundException(`Usuário ${id} não encontrado`);
  }
  return user;
}
```

---

## 🪝 Git Hooks

### commit-msg (Husky + commitlint)

Valida a mensagem de **todo** commit (seu, de agente ou do runner do `ai-task`) contra `commitlint.config.js`
(Conventional Commits). Bloqueia: tipo ausente ou fora da lista, escopo fora de minúsculas, assunto vazio, com ponto
final ou em Start Case/PascalCase/MAIÚSCULAS, e título com mais de 100 caracteres. Linhas de corpo/rodapé acima de 100
caracteres só avisam.

```bash
# Arquivo: .husky/commit-msg (Node puro, funciona no Git Bash e no WSL)
node node_modules/@commitlint/cli/cli.js --edit "$1"
```

- Ativado pelo script `prepare` (`husky`) do `package.json`: rode `yarn install` uma vez no clone.
- Testar uma mensagem sem commitar: `echo "feat(auth): x" | yarn commitlint`.
- A CI repete a checagem nos commits do PR (`pr-validation.yml`); merge commits são ignorados.
- Pular o hook (`--no-verify`) só em emergência: a CI vai reprovar do mesmo jeito.

---

## ✅ Checklist de Código

Use este checklist antes de fazer commit:

### Geral

- [ ] Código compila sem erros
- [ ] Sem `console.log` em produção
- [ ] Sem `debugger` statements
- [ ] Sem imports não utilizados
- [ ] Imports organizados corretamente

### TypeScript

- [ ] Todos tipos estão explícitos
- [ ] Sem uso de `any`
- [ ] Generics utilizados corretamente
- [ ] Interfaces bem definidas

### Backend (NestJS)

- [ ] Módulos bem estruturados
- [ ] DTOs com validação
- [ ] Services com lógica
- [ ] Controllers com rotas claras
- [ ] Error handling apropriado
- [ ] Guards/Decoradores utilizados

### Frontend (React/Next.js)

- [ ] Props typed com interface
- [ ] Hooks utilizados corretamente
- [ ] Keys em listas
- [ ] Sem prop drilling excessivo
- [ ] Componentes testáveis
- [ ] Acessibilidade considerada

### Lint

- [ ] ESLint: 0 erros
- [ ] Prettier: Formatado
- [ ] Type check: Sem erros

### Commit

- [ ] Mensagem segue Conventional Commits
- [ ] Commit message é descritiva
- [ ] Uma única responsabilidade

---

## 🚀 Integração com CI/CD

ESLint roda automaticamente em:

1. **Pre-commit hook** - Antes de fazer commit
2. **GitHub Actions** - Em cada PR para `develop` ou `main`
3. **Build pipeline** - Antes de fazer build para produção

### Bloquear Merge sem ESLint passar

Status check `lint-backend` e `lint-frontend` são obrigatórios em PRs.

---

## 📚 Recursos Adicionais

- [ESLint Rules](https://eslint.org/docs/rules/)
- [TypeScript ESLint](https://typescript-eslint.io/)
- [Prettier Docs](https://prettier.io/docs/)
- [NestJS Best Practices](https://docs.nestjs.com/faq/common-errors)
- [React Best Practices](https://react.dev/learn)

---

## 🎯 Próximas Melhorias

- [ ] .editorconfig para consistency
- [ ] SonarQube integration
- [ ] Pre-push hooks
- [ ] Automated code reviews
- [ ] Security scanning (SAST)

---

**Última atualização:** Fevereiro 25, 2026
**Status:** ✅ Pronto para Uso
