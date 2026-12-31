# 🧪 Guia de Testes

Documentação completa sobre testes no projeto `SIL`.

## 📋 Índice

1. [Visão Geral](#visão-geral)
2. [Testes Unitários](#testes-unitários)
3. [Testes de Integração](#testes-de-integração)
4. [Testes E2E](#testes-e2e)
5. [Coverage](#coverage)
6. [Boas Práticas](#boas-práticas)

## 🎯 Visão Geral

### Tipos de Testes

```
                     ▲
                     │
                   / │ \
                  /  │  \
                 /   │   \
                / E2E│ I2  \
               /     │      \
              /      │       \
             /       │        \
            / Unit   │  Int.   \
           /         │          \
          /          │           \
         ────────────┴──────────────
              tempo vs cobertura
```

| Tipo           | Velocidade      | Cobertura | Foco           |
| -------------- | --------------- | --------- | -------------- |
| **Unit**       | ⚡ Muito rápido | Baixa     | Função/Método  |
| **Integração** | 🔶 Médio        | Média     | Módulo/Serviço |
| **E2E**        | 🐢 Lento        | Alta      | Fluxo completo |

### Estrutura de Testes

```
SIL/
├── packages/
│   ├── backend/
│   │   ├── src/
│   │   │   └── modules/
│   │   │       └── auth/
│   │   │           ├── auth.service.ts
│   │   │           ├── auth.service.spec.ts        # Unit test
│   │   │           ├── auth.controller.ts
│   │   │           └── auth.controller.spec.ts     # Unit test
│   │   └── test/
│   │       └── auth.e2e-spec.ts                    # E2E test
│   │
│   └── frontend/
│       ├── src/
│       │   └── components/
│       │       ├── AuthForm.tsx
│       │       └── AuthForm.test.tsx               # Unit test
│       └── __tests__/
│           └── e2e/
│               └── login.spec.ts                   # E2E test
```

## 🔬 Testes Unitários

### Backend (NestJS + Jest)

#### Serviço de Autenticação

```typescript
// src/modules/auth/auth.service.spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let authService: AuthService;
  let prismaService: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: jest.fn(),
              create: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
    prismaService = module.get<PrismaService>(PrismaService);
  });

  describe('register', () => {
    it('should create a new user', async () => {
      const createUserDto = {
        email: 'test@example.com',
        password: 'password123',
        name: 'Test User',
      };

      const mockUser = {
        id: '1',
        email: 'test@example.com',
        name: 'Test User',
        createdAt: new Date(),
      };

      jest.spyOn(prismaService.user, 'create').mockResolvedValue(mockUser);

      const result = await authService.register(createUserDto);

      expect(result).toEqual(mockUser);
      expect(prismaService.user.create).toHaveBeenCalled();
    });

    it('should throw error if email already exists', async () => {
      const createUserDto = {
        email: 'test@example.com',
        password: 'password123',
        name: 'Test User',
      };

      jest.spyOn(prismaService.user, 'findUnique').mockResolvedValue({ id: '1' } as any);

      await expect(authService.register(createUserDto)).rejects.toThrow('User already exists');
    });
  });

  describe('login', () => {
    it('should return access token on successful login', async () => {
      const loginDto = {
        email: 'test@example.com',
        password: 'password123',
      };

      const mockUser = {
        id: '1',
        email: 'test@example.com',
        password: await bcrypt.hash('password123', 10),
      };

      jest.spyOn(prismaService.user, 'findUnique').mockResolvedValue(mockUser as any);

      const result = await authService.login(loginDto);

      expect(result).toHaveProperty('access_token');
      expect(result).toHaveProperty('refresh_token');
    });

    it('should throw error on invalid credentials', async () => {
      const loginDto = {
        email: 'test@example.com',
        password: 'wrongpassword',
      };

      jest.spyOn(prismaService.user, 'findUnique').mockResolvedValue(null);

      await expect(authService.login(loginDto)).rejects.toThrow('Invalid credentials');
    });
  });
});
```

#### Controller Test

```typescript
// src/modules/auth/auth.controller.spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let authController: AuthController;
  let authService: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            register: jest.fn(),
            login: jest.fn(),
            logout: jest.fn(),
            getCurrentUser: jest.fn(),
          },
        },
      ],
    }).compile();

    authController = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
  });

  describe('POST /auth/register', () => {
    it('should return user and token', async () => {
      const createUserDto = {
        email: 'test@example.com',
        password: 'password123',
        name: 'Test User',
      };

      const expectedResult = {
        user: { id: '1', email: 'test@example.com' },
        access_token: 'token123',
      };

      jest.spyOn(authService, 'register').mockResolvedValue(expectedResult);

      const result = await authController.register(createUserDto);

      expect(result).toEqual(expectedResult);
    });
  });

  describe('POST /auth/login', () => {
    it('should return access token', async () => {
      const loginDto = {
        email: 'test@example.com',
        password: 'password123',
      };

      const expectedResult = {
        access_token: 'token123',
      };

      jest.spyOn(authService, 'login').mockResolvedValue(expectedResult);

      const result = await authController.login(loginDto);

      expect(result).toEqual(expectedResult);
    });
  });
});
```

### Frontend (React + Vitest/Jest)

```typescript
// src/components/AuthForm.test.tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthForm } from './AuthForm';
import * as apiService from '@/lib/api';

jest.mock('@/lib/api');

describe('AuthForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should render form fields', () => {
    render(<AuthForm mode="login" />);

    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /login/i })).toBeInTheDocument();
  });

  it('should submit form with valid data', async () => {
    const mockLogin = jest.fn().mockResolvedValue({ token: 'abc123' });
    (apiService.login as jest.Mock).mockImplementation(mockLogin);

    const user = userEvent.setup();
    render(<AuthForm mode="login" />);

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    const submitButton = screen.getByRole('button', { name: /login/i });

    await user.type(emailInput, 'test@example.com');
    await user.type(passwordInput, 'password123');
    await user.click(submitButton);

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
      });
    });
  });

  it('should show error message on invalid credentials', async () => {
    (apiService.login as jest.Mock).mockRejectedValue(
      new Error('Invalid credentials')
    );

    const user = userEvent.setup();
    render(<AuthForm mode="login" />);

    await user.type(screen.getByLabelText(/email/i), 'test@example.com');
    await user.type(screen.getByLabelText(/password/i), 'wrong');
    await user.click(screen.getByRole('button', { name: /login/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
    });
  });

  it('should validate email format', async () => {
    const user = userEvent.setup();
    render(<AuthForm mode="login" />);

    const emailInput = screen.getByLabelText(/email/i);
    await user.type(emailInput, 'invalid-email');

    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
  });
});
```

## 🔗 Testes de Integração

```typescript
// src/modules/auth/auth.integration.spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthModule } from './auth.module';

describe('Auth Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AuthModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Auth Flow', () => {
    it('should register user and login', async () => {
      const registerDto = {
        email: 'test@example.com',
        password: 'password123',
        name: 'Test User',
      };

      // Registrar usuário
      const registerResponse = await app.get('AuthService').register(registerDto);

      expect(registerResponse.user).toHaveProperty('id');
      expect(registerResponse).toHaveProperty('access_token');

      // Login com credenciais
      const loginResponse = await app.get('AuthService').login({
        email: registerDto.email,
        password: registerDto.password,
      });

      expect(loginResponse).toHaveProperty('access_token');
      expect(loginResponse).toHaveProperty('refresh_token');
    });

    it('should not allow duplicate email registration', async () => {
      const registerDto = {
        email: 'duplicate@example.com',
        password: 'password123',
        name: 'Test User',
      };

      // Primeira registração deve funcionar
      await app.get('AuthService').register(registerDto);

      // Segunda registração com mesmo email deve falhar
      await expect(app.get('AuthService').register(registerDto)).rejects.toThrow(
        'User already exists'
      );
    });
  });

  afterEach(async () => {
    // Limpar banco de dados após cada teste
    await prismaService.user.deleteMany({});
  });
});
```

## 🌐 Testes E2E

### Backend E2E

```typescript
// test/auth.e2e-spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/modules/prisma/prisma.service';

describe('Auth E2E Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Authentication Flow (GET /api/auth/*)', () => {
    const testUser = {
      email: 'e2e@example.com',
      password: 'password123',
      name: 'E2E Test User',
    };

    it('POST /auth/register - should register user', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send(testUser)
        .expect(201);

      expect(response.body).toHaveProperty('user');
      expect(response.body).toHaveProperty('access_token');
      expect(response.body.user.email).toBe(testUser.email);
    });

    it('POST /auth/login - should login user', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      expect(response.body).toHaveProperty('access_token');
    });

    it('GET /auth/me - should return current user', async () => {
      // Primeiro fazer login
      const loginResponse = await request(app.getHttpServer()).post('/api/auth/login').send({
        email: testUser.email,
        password: testUser.password,
      });

      const token = loginResponse.body.access_token;

      // Depois acessar perfil
      const response = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.email).toBe(testUser.email);
    });

    it('POST /auth/logout - should logout user', async () => {
      const loginResponse = await request(app.getHttpServer()).post('/api/auth/login').send({
        email: testUser.email,
        password: testUser.password,
      });

      const token = loginResponse.body.access_token;

      await request(app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });
  });

  afterEach(async () => {
    await prismaService.user.deleteMany({});
  });
});
```

### Frontend E2E (Cypress/Playwright)

```typescript
// __tests__/e2e/login.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Login Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Acessar página de login
    await page.goto('http://localhost:3000/login');
  });

  test('should login with valid credentials', async ({ page }) => {
    // Preencher form
    await page.fill('input[name="email"]', 'test@example.com');
    await page.fill('input[name="password"]', 'password123');

    // Clicar submit
    await page.click('button[type="submit"]');

    // Aguardar redirecionamento
    await page.waitForURL('http://localhost:3000/dashboard');

    // Verificar elemento da dashboard
    expect(page.url()).toContain('/dashboard');
    expect(page.locator('text=Welcome')).toBeVisible();
  });

  test('should show error on invalid credentials', async ({ page }) => {
    await page.fill('input[name="email"]', 'wrong@example.com');
    await page.fill('input[name="password"]', 'wrongpassword');
    await page.click('button[type="submit"]');

    // Verificar mensagem de erro
    expect(page.locator('text=Invalid credentials')).toBeVisible();
  });

  test('should validate email format', async ({ page }) => {
    const emailInput = page.locator('input[name="email"]');

    await emailInput.fill('invalid-email');
    await emailInput.blur();

    // Email inválido deve mostrar erro
    expect(page.locator('text=Invalid email')).toBeVisible();
  });
});
```

## 🔒 Teste de segurança por HTTP

`yarn test:security` (Node 24 e Docker ligado) roda `packages/backend/test/security.e2e-spec.ts` contra a API real:
sobe Postgres e Redis descartáveis (`sil-sectest-*`, só em 127.0.0.1), migra, compila, testa e remove os containers.
Cobre rota sem login, acesso a dado de outro usuário, rota de admin, conta desativada, 2FA, limite de tentativas,
`imageUrl`, campos a mais, cabeçalhos/CORS e webhooks. Sem `SECURITY_E2E_DATABASE_URL` o spec é pulado (caso do CI),
e ele se recusa a rodar contra banco fora de localhost. Rota pública nova precisa entrar em `PUBLIC_ROUTES`.

## 📊 Coverage

### Executar Testes com Coverage

```bash
# Backend
cd packages/backend
yarn test:cov

# Frontend
cd packages/frontend
yarn test:cov
```

### Arquivo `jest.config.js` com Coverage

```javascript
module.exports = {
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/**/*.interface.ts',
    '!src/main.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
  },
};
```

### Metas de Coverage

| Tipo       | Meta | Crítico |
| ---------- | ---- | ------- |
| Linhas     | 70%  | Sim     |
| Funções    | 70%  | Sim     |
| Branches   | 60%  | Não     |
| Statements | 70%  | Sim     |

## ✅ Boas Práticas

### 1. Arrange-Act-Assert (AAA)

```typescript
// ✓ Correto
it('should update user profile', async () => {
  // Arrange: Preparar dados
  const user = createMockUser();
  const updateDto = { name: 'New Name' };

  // Act: Executar ação
  const result = await userService.update(user.id, updateDto);

  // Assert: Verificar resultado
  expect(result.name).toBe('New Name');
});
```

### 2. Mockar Dependências Externas

```typescript
// ✓ Mockar serviços
const mockPrismaService = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

// ✓ Mockar chamadas HTTP
jest.mock('axios');
(axios.get as jest.Mock).mockResolvedValue({
  data: {
    /* ... */
  },
});
```

### 3. Testar Casos de Erro

```typescript
// ✓ Sempre testar cenários negativos
it('should throw error on invalid input', async () => {
  await expect(userService.create(null)).rejects.toThrow('Input cannot be null');
});
```

### 4. Use Factories para Dados de Teste

```typescript
// factory/user.factory.ts
export const createMockUser = (overrides = {}) => ({
  id: '1',
  email: 'test@example.com',
  name: 'Test User',
  createdAt: new Date(),
  ...overrides,
});

// Em um teste
const user = createMockUser({ email: 'custom@example.com' });
```

### 5. Isolamento de Testes

```typescript
// ✓ Cada teste deve ser independente
describe('UserService', () => {
  let userService: UserService;

  beforeEach(async () => {
    // Reinicializar antes de cada teste
    const module = await Test.createTestingModule({...}).compile();
    userService = module.get<UserService>(UserService);
  });

  afterEach(async () => {
    // Limpar após cada teste
    await clearDatabase();
  });
});
```

## 🚀 CI/CD

Veja [`.github/workflows/continuous-tests.yml`](../.github/workflows/continuous-tests.yml) para testes automatizados.

Os testes rodam automaticamente em:

- ✅ Cada commit
- ✅ Pull requests
- ✅ Agendadamente (diariamente)
- ✅ Manualmente via workflow_dispatch

## 📚 Referências

- [Jest Documentation](https://jestjs.io/docs/getting-started)
- [NestJS Testing Guide](https://docs.nestjs.com/fundamentals/testing)
- [React Testing Library](https://testing-library.com/docs/react-testing-library/intro)
- [Playwright Documentation](https://playwright.dev/docs/intro)
- [Testing Best Practices](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
