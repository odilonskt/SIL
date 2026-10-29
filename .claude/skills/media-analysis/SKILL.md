---
name: media-analysis
description: Lean checklist for post media (images/video) per channel and for analyzing media performance from the product's own data. Used by the media agent.
---

## Pipeline today
`SocialPublishPayload` = `message` + `imageUrl`. No video, no alt text, no per-channel media type. WhatsApp ignores
`imageUrl`. Anything else is a gap to spec.

## Per channel, record
format | max size | aspect ratio | duration | caption limit | alt text | fallback when rejected.
Source: the platform's official doc. A value not checked there is `unconfirmed`.

## Safety (not creative choices)
- Media only from the marketplace's official API or what the program permits; no scraped or hotlinked images.
- No edits that misrepresent the product; AI-made or edited images follow the platform's disclosure rule.
- Server-fetched media URL: SSRF checks. Uploads: validate real content (`detectImageType`), not name or client MIME.
- Alt text wherever the channel supports it. Rejected media: fall back to text, mark the post, never retry in a loop.

## Analysis
- Data: `AnalyticsService` and post records per channel. Compare media type, format and caption length with clicks
  and conversions.
- State the sample size and window. Too few posts (rule of thumb: under ~30 per group) -> "no conclusion".
- Correlation is not cause: other variables (hour, product, channel) must be held or named.
- Output: finding, evidence (n, window), one action. Google-side numbers go to `metrics`, copy to `creative`.
