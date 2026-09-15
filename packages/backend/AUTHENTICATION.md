# 🔐 Sistema de Autenticação - Backend

Documentação completa do sistema de autenticação JWT implementado.

## 📋 Índice

- [Visão Geral](#visão-geral)
- [Endpoints](#endpoints)
- [Fluxo de Autenticação](#fluxo-de-autenticação)
- [JWT](#jwt)
- [Exemplos](#exemplos)
- [Erros](#erros)

## 🎯 Visão Geral

O sistema de autenticação é baseado em **JWT (JSON Web Token)** com cookies HttpOnly para segurança.

### Características

- ✅ Registro de usuários
- ✅ Login com email e senha
- ✅ JWT com expiração de 7 dias
- ✅ Cookies HttpOnly (seguro contra XSS)
- ✅ Logout com limpeza de cookies e revogação da sessão no servidor
- ✅ Sessões revogáveis (tabela `Session`): logout, troca de senha, redefinição de senha e alteração de papel/desativação de conta por um admin invalidam o token na hora, sem esperar a expiração de 7 dias
- ✅ Perfil do usuário
- ✅ Atualização de perfil
- ✅ Hash de senha com bcrypt

## 🔌 Endpoints

### 1. Registrar Usuário

**POST** `/auth/register`

#### Requisição

```json
{
  "name": "João Silva",
  "email": "joao@example.com",
  "password": "senha123456",
  "role": "USER"
}
```

#### Resposta (201 Created)

```json
{
  "message": "Usuário registrado com sucesso",
  "user": {
    "id": "uuid-123",
    "name": "João Silva",
    "email": "joao@example.com",
    "role": "USER",
    "createdAt": "2024-02-25T10:30:00Z"
  }
}
```

#### Erros

| Status | Descrição        |
| ------ | ---------------- |
| 400    | Email já existe  |
| 400    | Validação falhou |
| 500    | Erro interno     |

---

### 2. Login

**POST** `/auth/login`

#### Requisição

```json
{
  "email": "joao@example.com",
  "password": "senha123456"
}
```

#### Resposta (200 OK)

```json
{
  "message": "Login realizado com sucesso",
  "user": {
    "id": "uuid-123",
    "name": "João Silva",
    "email": "joao@example.com",
    "role": "USER"
  }
}
```

**Header de Resposta:**

```
Set-Cookie: access_token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...; HttpOnly; Secure; SameSite=Strict; Max-Age=604800
```

#### Erros

| Status | Descrição             |
| ------ | --------------------- |
| 401    | Credenciais inválidas |
| 400    | Validação falhou      |
| 500    | Erro interno          |

---

### 3. Logout

**POST** `/auth/logout`

**Requer autenticação:** ✅

#### Resposta (200 OK)

```json
{
  "message": "Logout realizado com sucesso"
}
```

**Header de Resposta:**

```
Set-Cookie: access_token=; HttpOnly; Secure; SameSite=Strict; Max-Age=0
```

---

### 4. Obter Perfil Atual

**GET** `/auth/me`

**Requer autenticação:** ✅

#### Resposta (200 OK)

```json
{
  "id": "uuid-123",
  "name": "João Silva",
  "email": "joao@example.com",
  "role": "USER",
  "profile": {
    "bio": "Desenvolvedor Full Stack",
    "phone": "+5511999999999",
    "website": "https://example.com",
    "imageUrl": "https://..."
  },
  "createdAt": "2024-02-25T10:30:00Z"
}
```

---

### 5. Atualizar Perfil

**PUT** `/auth/profile`

**Requer autenticação:** ✅

#### Requisição

```json
{
  "bio": "Desenvolvedor Senior",
  "phone": "+5511999999999",
  "website": "https://example.com",
  "imageUrl": "https://..."
}
```

#### Resposta (200 OK)

```json
{
  "id": "uuid-profile-123",
  "userId": "uuid-123",
  "bio": "Desenvolvedor Senior",
  "phone": "+5511999999999",
  "website": "https://example.com",
  "imageUrl": "https://..."
}
```

---

## 🔄 Fluxo de Autenticação

```
┌─────────┐
│ Usuário │
└────┬────┘
     │
     ├─────────────────────┐
     │                     │
     ▼                     ▼
[Registrar]           [Login]
  │                     │
  ├─────────────┬───────┘
  │             │
  ▼             ▼
[Validar]   [Validar]
  │             │
  ├────┬────────┤
  │    │        │
  ▼    ▼        ▼
[Hash Password] [Verificar Password]
  │                    │
  ▼                    ▼
[Criar no BD]      [Gerado JWT]
  │                    │
  └────────┬───────────┘
           │
           ▼
    [Cookie HttpOnly]
           │
           ▼
    [User Authenticated]
           │
           ├──────────────────────┐
           │                      │
           ▼                      ▼
      [Requests]            [Logout]
      (com JWT)                │
           │                   ▼
           │            [Limpar Cookie]
           │                   │
           ▼                   ▼
       [Protected]         [Unauthenticated]
      Resources
```

## 🔑 JWT

### Estructura do Token

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.
eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6Ikpvw6NvIiwiZW1haWwiOiJqb2FvQGV4YW1wbGUuY29tIiwicm9sZSI6IlVTRVIiLCJpYXQiOjE0NTE2MjI0MjIsImV4cCI6MTQ1MTcwODgyMn0.
signature
```

### Payload Decodificado

```json
{
  "sub": "uuid-123",
  "name": "João",
  "email": "joao@example.com",
  "role": "USER",
  "iat": 1451622422,
  "exp": 1451708822
}
```

### Informações

- **sub**: Subject (User ID)
- **email**: Email do usuário
- **name**: Nome do usuário
- **role**: Papel do usuário (USER, ADMIN, etc)
- **iat**: Issued At (quando foi criado)
- **exp**: Expiration (quando expira)
- **expiresIn**: 7 dias (604800 segundos)

## 📝 Exemplos

### cURL - Registrar

```bash
curl -X POST http://localhost:3001/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "João Silva",
    "email": "joao@example.com",
    "password": "senha123456",
    "role": "USER"
  }'
```

### cURL - Login

```bash
curl -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -c cookies.txt \
  -d '{
    "email": "joao@example.com",
    "password": "senha123456"
  }'
```

### cURL - Get Profile

```bash
curl -X GET http://localhost:3001/auth/me \
  -b cookies.txt \
  -H "Content-Type: application/json"
```

### cURL - Logout

```bash
curl -X POST http://localhost:3001/auth/logout \
  -b cookies.txt \
  -H "Content-Type: application/json"
```

### cURL - Update Profile

```bash
curl -X PUT http://localhost:3001/auth/profile \
  -b cookies.txt \
  -H "Content-Type: application/json" \
  -d '{
    "bio": "Desenvolvedor Senior",
    "phone": "+5511999999999",
    "website": "https://example.com"
  }'
```

### JavaScript/Fetch

```javascript
// Registrar
const registerRes = await fetch('http://localhost:3001/auth/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'include',
  body: JSON.stringify({
    name: 'João',
    email: 'joao@example.com',
    password: 'senha123456',
    role: 'USER',
  }),
});

const registerData = await registerRes.json();
console.log(registerData);

// Login
const loginRes = await fetch('http://localhost:3001/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'include',
  body: JSON.stringify({
    email: 'joao@example.com',
    password: 'senha123456',
  }),
});

const loginData = await loginRes.json();
console.log(loginData);

// Get Profile
const meRes = await fetch('http://localhost:3001/auth/me', {
  method: 'GET',
  credentials: 'include',
});

const meData = await meRes.json();
console.log(meData);

// Logout
const logoutRes = await fetch('http://localhost:3001/auth/logout', {
  method: 'POST',
  credentials: 'include',
});

const logoutData = await logoutRes.json();
console.log(logoutData);
```

### Axios

```javascript
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:3001',
  withCredentials: true, // importante para cookies
});

// Registrar
const register = async () => {
  const res = await api.post('/auth/register', {
    name: 'João',
    email: 'joao@example.com',
    password: 'senha123456',
    role: 'USER',
  });
  return res.data;
};

// Login
const login = async () => {
  const res = await api.post('/auth/login', {
    email: 'joao@example.com',
    password: 'senha123456',
  });
  return res.data;
};

// Get Profile
const getProfile = async () => {
  const res = await api.get('/auth/me');
  return res.data;
};

// Logout
const logout = async () => {
  const res = await api.post('/auth/logout');
  return res.data;
};

// Update Profile
const updateProfile = async (data) => {
  const res = await api.put('/auth/profile', data);
  return res.data;
};
```

## ❌ Erros Comuns

### 401 Unauthorized

```json
{
  "statusCode": 401,
  "message": "Credenciais inválidas"
}
```

**Soluções:**

- Verificar email e senha
- Certificar-se de que a conta foi registrada
- Verificar expiração do token

### 400 Bad Request

```json
{
  "statusCode": 400,
  "message": "Email já existe",
  "error": "Bad Request"
}
```

**Soluções:**

- Usar um email diferente
- Fazer login ao invés de registrar

### 403 Forbidden

```json
{
  "statusCode": 403,
  "message": "Não autorizado"
}
```

**Soluções:**

- Fazer login primeiro
- Verificar se o token está válido
- Verificar expiração do token

## 🔒 Segurança

### Boas Práticas

1. ✅ **Sempre use HTTPS em produção**
2. ✅ **Nunca exponha o JWT em localStorage** (use cookies HttpOnly)
3. ✅ **Use senhas fortes** (mínimo 8 caracteres)
4. ✅ **Implemente rate limiting** para login/registro
5. ✅ **Use CORS corretamente**
6. ✅ **Valide entrada do usuário** (realizado via class-validator)
7. ✅ **Hash de senhas com bcrypt** (realizado)
8. ✅ **Refresh tokens** (considere implementar)

### Headers de Segurança

```typescript
// Configurado em main.ts
app.use(helmet()); // Adiciona headers de segurança
app.use(
  cors({
    // Configura CORS
    origin: process.env.FRONTEND_URL,
    credentials: true,
  }),
);
```

## 📞 Suporte

Para mais informações sobre a documentação:

- [NestJS Auth](https://docs.nestjs.com/security/authentication)
- [JWT.io](https://jwt.io)
- [Bcryptjs](https://github.com/dcodeIO/bcrypt.js)
- [Passport.js](http://www.passportjs.org/)
