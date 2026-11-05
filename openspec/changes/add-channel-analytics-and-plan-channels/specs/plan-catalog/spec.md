## ADDED Requirements

### Requirement: Tabela de preços lista as plataformas por plano (Fase 2)
`/precos` SHALL exibir uma linha de canais com, para cada plano, somente as plataformas presentes em
`enabledPlatforms` retornado por `GET /payments/plans`, com textos i18n nos 7 idiomas. A linha MUST NOT aparecer se a
API não enviar o campo em todos os planos. Preço e copy comercial não fazem parte deste requisito.

#### Scenario: API envia enabledPlatforms
- **Dado** planos com `enabledPlatforms` (FREE sem DISCORD, PRO com DISCORD)
- **Quando** `/precos` renderiza
- **Então** DISCORD aparece só na coluna PRO

#### Scenario: Campo ausente
- **Dado** a resposta sem `enabledPlatforms` em algum plano
- **Quando** `/precos` renderiza
- **Então** a linha de canais não é exibida

#### Scenario: Plataforma desabilitada no plano
- **Dado** o plano FREE com `enabledPlatforms` sem DISCORD
- **Quando** o usuário vê a tabela
- **Então** DISCORD não é listado como incluído no FREE
