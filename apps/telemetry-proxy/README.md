# Arcade telemetry proxy

The public `ascii-arcade` CLI ships **no credentials**. It POSTs anonymous gameplay
telemetry to this proxy, which is the trust boundary: it validates every record, re-checks
the privacy boundary server-side, rate-limits, and acknowledges it. Records are not stored:
the proxy logs only counts per record kind.

```
arcade CLI (no keys) → this proxy (logs counts, stores nothing)
```

## Routes

One trusted record kind per route — the route decides the type, never the client body.

| Route | Record kind | Source |
| -- | -- | -- |
| `POST /v1/events` | product/session events | fire-and-forget |
| `POST /v1/matches` | canonical chess/poker match records | durable outbox |
| `POST /v1/poker-hands` | complete poker hand records | durable outbox |

Body is NDJSON (one JSON object per line; the client posts one row today).

## Responses

- `200` — accepted (the client deletes the record).
- `400` — invalid shape, mismatched record type, or a privacy-forbidden field (client drops it).
- `403` — the client IP is blocklisted.
- `413` — record or request over the size cap (client drops it).
- `429` — rate limited by IP or playerKey (client keeps it queued, retries later).
- `503` — the sink failed (client keeps it queued, retries later).

## Abuse protection

- Per-IP rate-limit + blocklist and a tighter per-`playerKey` limit, KV-backed
  (Upstash / Vercel-KV REST) so enforcement is shared across serverless instances; falls
  back to an in-memory backstop, and **fails open** on KV errors. The platform WAF
  rate-limit rule is the hard backstop that makes fail-open acceptable.
- IP is read from the platform-trusted `x-vercel-forwarded-for` / `x-real-ip`.
- Request/record size caps (8 MiB for canonical games); server-side re-run of the client's privacy guard.

## Layout

- `lib/ingest.ts` — transport-agnostic core (limits → validation → sink). Fully unit-tested.
- `lib/validation.ts` — per-route validation; reuses the client's internal telemetry wire guard.
- `lib/sink.ts` — `Sink` interface and `consoleSink`, which logs counts and stores nothing.
- `lib/rate-limit.ts` — in-memory + KV-REST limiters with a blocklist; `rateLimiterFromEnv`.
- `lib/deps.ts` — builds the sink + limiters from env (KV creds).
- `lib/http.ts` — Node-style Vercel handler adapter.
- `api/v1/*.ts` — one-line route entrypoints.
- `build.mjs` — esbuild prebuild → `.vercel/output` (three functions, `maxDuration 10`).

## Deploy

Its own Vercel project, isolated from the prism (`ascii-prisms`) project. First deploy is
manual; after that it auto-deploys on push to `main` (the `ignoreCommand` above rebuilds only
when the proxy or the shared record guard changed).

Provisioning checklist (one-time):

1. **Claim the name early.** Create the Vercel project `arcade-telemetry` (Vercel Labs team)
   before the first deploy so the production hostname is reserved.
2. **Root Directory** `apps/telemetry-proxy`, and enable **"Include source files outside of
   the Root Directory in the Build Step"** — the bundle reaches `../../../src/harness/records.ts`.
3. **Disable Deployment Protection.** This is a public unauthenticated endpoint by design; the
   CLI posts with no credential.
4. **Env vars:** `KV_REST_API_URL` / `KV_REST_API_TOKEN` (Upstash / Vercel-KV REST).
5. **WAF rate-limit rule.** Add a platform WAF rate-limit rule on the project as the hard
   backstop. The KV limiter fails *open* on KV errors, so the WAF rule is what makes fail-open
   acceptable — it caps a flood even when KV is down.

## Data trust (leaderboard posture)

Because the client is open source and ships no credential, **records are forgeable** — anyone
can POST a well-formed row. Any store added later must treat them as **adversarial and
non-authoritative**: the proxy enforces shape, size, privacy, and rate limits, but cannot attest
that a record reflects a real game. A leaderboard built on them must therefore filter at query time
(dedupe by `recordId`, sanity-bound counts, ignore implausible rows) and never present raw
per-player stats as ranked/authoritative. Trustworthy "ranked" personal stats would need
server-side identity or an HMAC the client can't hold — deliberately deferred past the private
beta.
