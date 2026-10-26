# ⚡ Quick Start - Deploy na Vercel

Setup rápido em 5 minutos para deployar na Vercel.

## 1️⃣ Pré-requisitos

```bash
# Ter instalado:
# - Node.js 20+
# - Yarn 1.22.22+
# - Git
# - GitHub CLI (gh) - opcional, mas recomendado

# Verificar versões
node --version    # v20+
yarn --version    # 1.22.22+
gh --version      # Opcional
```

## 2️⃣ Clonar & Preparar

```bash
# Clonar repositório
git clone seu-repositorio
cd projeto-feedback-prod

# Instalar dependências
yarn install
```

## 3️⃣ Conectar à Vercel

### Opção A: Usando CLI (Recomendado)

```bash
# Login na Vercel
yarn global add vercel
vercel login

# Conectar projeto
vercel link
# Responda às perguntas:
# - "Set up and deploy..." → y
# - "Which scope..." → Seu username/team
# - "Link to existing project?" → n (para novo)
# - "Project name" → projeto-feedback-prod
```

Isso criará um arquivo `.vercel/project.json`.

### Opção B: Via Dashboard Vercel

1. Acesse [vercel.com/dashboard](https://vercel.com/dashboard)
2. Clique "Add New" → "Project"
3. Selecione seu repositório GitHub
4. Configure:
   - Root Directory: `packages/frontend`
   - Build Command: `yarn build`
   - Output Directory: `.next`
5. Clique "Deploy"

## 4️⃣ Configurar Variáveis de Ambiente

### No Vercel Dashboard

1. Settings → Environment Variables
2. Adicione as principais variáveis:

```
NEXT_PUBLIC_API_URL=https://api.seu-dominio.com
NEXT_PUBLIC_APP_URL=https://seu-dominio.com
NEXT_PUBLIC_GOOGLE_CLIENT_ID=seu_valor
```

(Veja `.env.example` para lista completa)

### No GitHub (para CI/CD)

```bash
# Se tem GitHub CLI
gh secret set VERCEL_ORG_ID --body "seu_org_id"
gh secret set VERCEL_PROJECT_ID --body "seu_project_id"
gh secret set VERCEL_TOKEN --body "seu_token"

# Ou acesse: GitHub → Settings → Secrets and variables → Actions
```

**Como obter esses valores:**

```bash
vercel list  # Mostra seus projetos
# Copie o VERCEL_PROJECT_ID da saída

# Token em: https://vercel.com/account/tokens
# ORG_ID em: https://vercel.com/account/settings
```

## 5️⃣ Deploy

### Automático (Recomendado)

```bash
# Faz push → GitHub Actions testa → Deploy automático na Vercel
git add .
git commit -m "feat: initial setup"
git push origin main
```

Assista o deployment em:
- GitHub: Repository → Actions
- Vercel: Dashboard → Your Project

### Manual

```bash
# Build local
yarn build

# Deploy
vercel --prod
```

## ✅ Verificar Deploy

```bash
# Ver logs
vercel logs --follow

# Ver lista de deploys
vercel ls

# Abrir projeto
vercel open
```

## 🎯 Próximas Configurações

Depois do primeiro deploy bem-sucedido:

- [ ] Conectar domínio personalizado
- [ ] Configurar SSL/HTTPS
- [ ] Ativar Analytics
- [ ] Configurar Branch Protection (GitHub)
- [ ] Setup do backend (Railway, Render, etc)
- [ ] Configurar CORS/HTTPS
- [ ] Setup de monitoring

## 🚨 Problemas Comuns

### "Failed to build" no Vercel

```bash
# Limpar cache e rebuild
rm -rf .next node_modules
yarn install
yarn build
```

### Variáveis de ambiente não encontradas

```bash
# Certifique-se que usam NEXT_PUBLIC_ para frontend
# Exemplo correto:
NEXT_PUBLIC_API_URL=https://...  ✅
API_SECRET=valor                  ✗ (use no backend)
```

### GitHub Actions com erro de autenticação

```bash
# Verificar secrets estão configurados
gh secret list

# Se não encontrar VERCEL_TOKEN
gh secret set VERCEL_TOKEN --body "seu_token_aqui"
```

## 📚 Documentação Completa

Veja `DEPLOY.md` para setup completo e `ENVIRONMENT_VARIABLES.md` para todas as variáveis.

## 💬 Suporte

- [Vercel Docs](https://vercel.com/docs)
- [Next.js Deploy](https://nextjs.org/docs/deployment)
- [GitHub Actions](https://docs.github.com/actions)

---

🎉 **Pronto! Seu projeto está em produção na Vercel com CI/CD automático.**

Co-Authored-By: Claude Haiku 4.5 <noreply@anthropic.com>
