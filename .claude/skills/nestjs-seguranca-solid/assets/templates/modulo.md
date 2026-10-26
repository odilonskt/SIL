# Módulo: <Nome>

> Responsável: <time/pessoa> · Última revisão: <AAAA-MM-DD> · Swagger: tag `<Tag>`

## Responsabilidade
<O que este módulo faz, em 2–3 frases.>

**Não faz:** <o que parece ser dele mas não é, e onde isso está.>

## Linguagem ubíqua
Termos deste contexto (ver `docs/domain/glossary.md`): **<Termo>** — <definição>.

## Agregados e invariantes
| Agregado (raiz) | Entidades/VOs internos | Invariantes | Métodos de mudança |
|---|---|---|---|
| `<Campaign>` | `<SalesPost>`, `<CampaignName>` | `<MOD>-R0x`: <invariante> | `activate`, `pause`, `rename` |

Concorrência: lock otimista (`version`).

## Eventos de domínio
| Evento | Publicado quando | Payload (só IDs) | Consumidores |
|---|---|---|---|
| `<CampaignActivated>` | | `campaignId`, `ownerId` | `<Publishing>` |

Eventos consumidos de outros contextos: <evento> → <reação>.

## Ports e adapters
| Port (aplicação) | Adapter (infra) | Contexto/serviço externo |
|---|---|---|
| `<PlanEntitlementsPort>` | `<BillingEntitlementsAdapter>` | Billing (API pública) |

## Modelo de dados
| Tabela | Descrição | Dono (escopo) | Observações |
|---|---|---|---|
| `<tabela>` | | `userId` | |

Relações e `onDelete`:
| De → Para | onDelete | Motivo |
|---|---|---|
| `<filho>` → `<pai>` | Cascade / Restrict / SetNull | |

Tabelas de domínio usadas: `<campaign_status>`, `<channel>` (valores em `GET /api/v1/lookups/...`).

## Regras de negócio
| Código | Regra | Implementação | Teste |
|---|---|---|---|
| `<MOD>-R01` | <descrição objetiva> | `<arquivo>#<método>` | `<spec>` › `<nome do teste>` |

## Máquina de estados
```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> ACTIVE: <ação> (<regra>)
```
Fonte da verdade: tabela `<..._transition>` (seed em `prisma/seed.ts`).

## Permissões
| Ação / Endpoint | Público | Usuário (dono) | Admin | Observações |
|---|---|---|---|---|
| `GET /<recurso>/:id` | ✗ | ✓ | ✓ | alheio → 404 |

## Dados sensíveis
| Campo | Classe | Proteção | Quem decifra e quando |
|---|---|---|---|
| `<campo>Encrypted` | <Pessoal sensível> | AES-256-GCM + blind index `<campo>Hash` | <método> — <motivo> (audit log) |

Detalhes: `docs/data-classification.md`.

## Jobs e eventos
| Job/Evento | Disparo | Idempotência | Revalida | Falha permanente |
|---|---|---|---|---|
| `<fila>:<job>` | | `jobId` + claim em `<tabela>` | recurso, plano, conexão | `UnrecoverableError` quando... |

## Códigos de erro
| Código | HTTP | Quando |
|---|---|---|
| `NOT_FOUND` | 404 | recurso inexistente **ou** de outro usuário |

## Endpoints
Contrato completo no Swagger (`/api/docs`, tag `<Tag>`). Resumo:
| Método | Rota | Descrição | Regras |
|---|---|---|---|

## Decisões relacionadas
- ADR-<NNNN>: <título>
