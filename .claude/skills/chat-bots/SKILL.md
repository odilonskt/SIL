---
name: chat-bots
description: Checklist for Telegram, Discord and WhatsApp Business bot work on official APIs - webhooks, signatures, opt-in, limits. Used by the bots agent.
---

Official APIs only; if one can't do it, flag the limit. Confirm any number below in the official doc before coding.

## Every bot
- Verify the signature before reading the body; compare with `shared/crypto/timing-safe-equal.ts`.
- Handlers are idempotent (platforms retry); answer fast, work async.
- Message only chats/users that opted in or added the bot. On 429 back off (`retry_after`), never rotate tokens.
- Tokens: encrypted at rest, never logged or returned. New env var -> `env.schema.ts` first.
- Link a chat to a user only via a server-verified flow; scope by `userId`; limits via `PlanAccessService`.
- Errors shown in chat are mapped to friendly text, no stack or token.

## Telegram (core.telegram.org/bots/api)
- Webhook auth: `X-Telegram-Bot-Api-Secret-Token` == `TELEGRAM_WEBHOOK_SECRET`.
- Text 4096 chars, caption 1024; escape the chosen `parse_mode`.
- Rate: about 1 msg/s per chat, 20/min per group.

## Discord (discord.com/developers/docs)
- Interactions: verify Ed25519 (`X-Signature-Ed25519`, `X-Signature-Timestamp`) with `DISCORD_PUBLIC_KEY`; reply within 3s, defer for longer work.
- Message content 2000 chars; honor per-route rate-limit headers.

## WhatsApp Business Cloud (developers.facebook.com/docs/whatsapp)
- Webhook: verify `X-Hub-Signature-256` (app-secret HMAC) and the GET verify token.
- Free text only inside the 24h window; outside it, approved templates only. Text body 4096 chars.
- Respect the number's messaging tier and quality rating; opt-in is required.
- Known gap: `whatsapp.publisher.ts` sends free text and ignores `imageUrl`.
