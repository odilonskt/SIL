## Regras

1. Dizer o que a pessoa faz, não a tecnologia ("conectar loja", não "integrar API").
2. Um nome por coisa: Loja, Chave de acesso, Lojas e acessos, Assistente de IA.
3. Manter a honestidade: "não oficial", risco de banimento e limites continuam ditos.
4. Nome copiado de site de terceiro não se traduz; ganha ajuda.

## Tabela (texto atual → proposto, pt-BR)

`pt` = `packages/frontend/messages/pt.json` (linha). Os outros 6 idiomas mudam na mesma chave.

| Onde | Atual | Proposto |
|---|---|---|
| pt:193 `Nav.integrations`, pt:408 | Marketplaces e canais | Lojas e canais |
| pt:228, pt:1185 | MCP / Conexões do MCP | Assistente de IA |
| pt:247, pt:1204, pt:2166 | Canvas | Criar artes |
| pt:280 | Integrações oficiais dos marketplaces | Conexões oficiais com as lojas |
| pt:293, pt:410 | Marketplaces compatíveis / suportados | Lojas compatíveis |
| pt:388, pt:392 | APIs oficiais / cada API | conexões oficiais / cada canal |
| pt:400 | Chaves de API e credenciais de integração são guardadas… | Suas chaves de acesso às lojas e canais são guardadas criptografadas |
| pt:403-404 | …o suporte e a API? / chaves de API … de forma programática | …o suporte e o acesso para outros sistemas? / chaves de acesso |
| pt:456 | cobrar pelo uso da API deles | cobrar para publicar automaticamente |
| pt:468, pt:470, pt:472 | API, banco de dados e Redis / endpoint / A própria API | Veja se o SIL está funcionando agora / Atualiza a cada 30 segundos / O SIL não respondeu |
| pt:480, pt:482 | API / Fila / rate limit (Redis) | Sistema / Fila de publicações |
| pt:500, pt:509 | o token não foi encontrado | Link incompleto. Abra de novo o link que enviamos por e-mail |
| pt:807-808 | Cliques por marketplace | Cliques por loja |
| pt:851, 965, 1022, 1343, 1633, 1675, 1998 | Marketplace(s) | Loja(s) |
| pt:1999 | Selecione um marketplace | Escolha uma loja |
| pt:896, pt:2253 | (BRL) | remover: "Valores cobrados em reais" |
| pt:907 `Pricing.api` | Acesso à API | Conectar assistente de IA e outros sistemas |
| pt:908 | Modo automático | Publicação automática |
| pt:929, pt:962 | marketplaces | lojas |
| pt:1029 | URL de destino (https) | Endereço da oferta na loja |
| pt:1047 | Use uma URL https | Cole um endereço que comece com https:// |
| pt:1074, 1100, 1108 | a plataforma oferece uma API / não tem API | só conseguimos testar em algumas lojas / não dá para testar nesta loja |
| pt:1201, 2029, 2153, 2339, 2348 | Credenciais | Lojas e acessos |
| pt:1221 | Gerencie suas chaves de API e IDs de afiliado | Suas contas nas lojas e os acessos de outros sistemas |
| pt:1212, 1432, 1981 | por marketplace | por loja |
| pt:1245 | Ligue o seu assistente pelo MCP… | Conecte seu assistente de IA para pesquisar e divulgar |
| pt:1375 | Credenciais inválidas | E-mail ou senha incorretos |
| pt:1435, pt:1440 | credenciais / marketplaces | chaves de acesso / lojas |
| pt:1489-1490 | Chave de API criada / revogada | Chave de acesso criada / cancelada |
| pt:1539 | Sem credenciais: | Sem conectar nada: |
| pt:1691, pt:133 | (Baileys), API oficial | só com a decisão 3 |
| pt:2328, pt:2334 | Outro cliente MCP / não se conecta pelo MCP | Outro assistente / Conecte este canal na tela dele |
| pt:2330, pt:2338 | chave(s) de API | chave(s) de acesso |

### Textos fixos no código (passam para `messages`)

| Arquivo (linha) | Atual | Proposto |
|---|---|---|
| `components/settings/billing-page.tsx` (botões ~55-60, trilha e cartões ~260-560) | Assinar, Renovar, "upgrade", todo o resto em português | mesmas frases em chaves `Payments.*`; "trocar de plano" no lugar de "upgrade" |
| `components/settings/plans-section.tsx` (40, 67-77, 115-133) | Acesso à API, /mês | chaves de `Pricing` já existentes, sem duplicar |
| `components/settings/api-keys-section.tsx` (112, 161) | Chaves de API | Chaves de acesso |
| `components/settings/credentials-page.tsx` (55, 69, 76) | credenciais / chaves de API por marketplace | Lojas e acessos |
| `components/affiliate-links/marketplace-tags-card.tsx` (92, 211, 328-345) | token da API, marketplace | loja; "Token da API" fica, com ajuda de onde copiar |
| `components/affiliate-links/types.ts` (146-172) | App ID, Secret, Tracking ID | nomes mantidos + ajuda |
| `components/automations/connection-platform-fields.tsx` (57-300) | Access Token, API Key, AppSecret | nomes mantidos + ajuda |
| `components/reports/my-affiliate-links-report.tsx` (41, 126) | Marketplace | Loja |
| `components/support/help-center.tsx` (13-14) | Integrações de marketplace | Conectar lojas |
| `components/profile/profile-form.tsx` (42-43) | chaves de API | chaves de acesso |
| `components/auth/session-required.tsx` | Entrar, erro de sessão | chaves de `messages` |

"Chat ID" e "webhook" não apareceram em texto do cliente: a conexão dos bots já é por código.
