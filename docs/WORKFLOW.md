# LoyalLoop — End-to-end workflow

Every flow below is implemented in this repo. The route column is where it lives in the SPA; the API column is the REST call the
backend (`<project>-backend`, Express + Prisma) must implement — the in-browser mock (`src/mocks/server.ts`) already implements
them with the same shapes and rules, so the frontend can be built and tested before the backend is ready.

## 1. System view

```mermaid
flowchart LR
  subgraph Browser["React 19 SPA (Vite)"]
    O[Owner dashboard /app]
    S[Staff billing /staff]
    C[Customer pages /c/:slug/join · /me]
    A[Admin /admin]
  end
  Browser -->|REST + JWT| API[Node 22 + Express API]
  API --> PG[(PostgreSQL 16 / Prisma)]
  API --> R[(Redis 7)]
  R --> W[BullMQ workers]
  W -->|MessageProvider| WA[Meta WhatsApp Cloud API / ConsoleProvider]
  W --> PDF[Puppeteer → S3]
  RZ[Razorpay] -->|signed webhook| API
  WA -->|delivery + STOP webhook| API
  API --> AI[OpenAI gpt-4o-mini · feature flag]
```

## 2. Onboarding (Definition of Done: first points in < 10 minutes)

| # | Actor | Step | Route | API |
|---|---|---|---|---|
| 1 | Owner | Sign up (email/password or Google) → shop (name, category, state, GSTIN) → first outlet. 14-day trial on Basic. | `/signup` | `POST /auth/signup`, `POST /auth/google` |
| 2 | Owner | Setup checklist on dashboard tracks the remaining steps | `/app` | `GET /reports/dashboard` |
| 3 | Owner | Earning rules: points per ₹100, min bill, expiry, welcome/referral/birthday bonus, **max bill + staff daily limit** | `/app/loyalty` | `GET/PUT /loyalty-rule` |
| 4 | Owner | Rewards catalogue (title, points cost, active) | `/app/loyalty` | `GET/POST/PATCH /rewards` |
| 5 | Owner | Invite staff (email invite), add outlets (Multi-outlet plan for >1) | `/app/team` | `POST /staff`, `POST /outlets` |
| 6 | Owner | Print QR standee | `/app/qr` | Puppeteer PDF in worker |
| 7 | Owner | Top up message wallet via Razorpay Checkout (test mode) | `/app/wallet` | `POST /wallet/topup` → Razorpay → `POST /webhooks/razorpay` |

## 3. Counter loop

```mermaid
sequenceDiagram
  participant St as Staff (/staff)
  participant API
  participant DB as Postgres
  participant Q as BullMQ
  participant WA as WhatsApp
  participant Cu as Customer
  St->>API: POST /points/earn {phone, bill_paise}<br/>Idempotency-Key: uuid
  API->>DB: BEGIN · SELECT membership FOR UPDATE
  API->>DB: INSERT PointsLedger(earn, +pts, rule_snapshot)<br/>UPDATE balance · COMMIT
  API->>Q: enqueue points_earned message
  API-->>St: {points, new balance}
  Q->>WA: template points_earned
  WA-->>Cu: "You earned 32 points… Balance 136"
```

| Step | Rules enforced | Route | API |
|---|---|---|---|
| Customer self-enrols by scanning QR (phone + name + **consent**, optional referral code) | Consent stored on Membership; customer global, membership per shop | `/c/:slug/join` | `GET /public/shops/:slug`, `POST /public/shops/:slug/join` |
| Staff adds points: phone + amount. Unknown phone auto-enrols with welcome bonus | Idempotency key per bill · min/max bill · duplicate bill no. · staff daily limit · ledger row + balance in one transaction | `/staff` → Add points | `POST /points/earn` |
| Referral bonus | Both members credited on referred customer's **first** purchase | — | inside `/points/earn` |
| Customer checks points | WhatsApp OTP login, points across all shops, history, rewards, referral share, opt-out toggle | `/me/login`, `/me` | `POST /customer-auth/otp/request|verify`, `GET /me/memberships` |
| Redeem | Points deducted **only** after customer's OTP (Redis, 5 min TTL, 5 attempts) | `/staff` → Redeem | `POST /redemptions/start`, `POST /redemptions/verify` |
| Owner corrections | `adjust` / `reverse` ledger rows only (never edit), reason required, audit logged | `/app/customers` | `POST /points/adjust` |

## 4. Bring customers back (campaigns)

```mermaid
flowchart TD
  A[Pick segment] --> B[Pick approved template + offer text]
  B -->|optional, feature-flagged| AI[AI writer suggests → owner edits]
  AI --> E
  B --> E[Estimate: segment − opted-out − weekly cap]
  E --> Q{9 PM – 9 AM?}
  Q -->|yes| SCH[Auto-schedule 9 AM · BullMQ delayed job]
  Q -->|no| W{wallet ≥ estimate?}
  SCH --> W
  W -->|no| BL[Blocked · top up · Retry]
  W -->|yes| H[Hold estimate] --> SEND[Send via MessageProvider] --> D[Debit actual · release hold] --> R[Results: delivered / read / came back]
```

Segments: everyone, not visited in 30 days, birthday this week, top 20%, joined this month, points expiring.
Consent: marketing only to opted-in members; a `STOP` reply (Meta inbound webhook) opts out immediately; max 2 campaigns
per customer per shop per week.

## 5. Billing, jobs, platform

| Flow | Route | API |
|---|---|---|
| Plans Basic ₹299 / Growth ₹599 / Multi-outlet ₹799 per outlet, Razorpay subscription, GST invoice | `/app/subscription` | `GET /subscription`, `POST /subscription/change` |
| Dashboard: members, repeat rate, points issued/redeemed, campaign results, CSV export | `/app` | `GET /reports/dashboard`, `GET /reports/members.csv` |
| Audit + message logs | `/app/activity` | `GET /audit-logs`, `GET /messages` |
| AI on/off per shop (product fully works off) | `/app/settings`, `/admin` | `PATCH /shop`, `PATCH /admin/shops/:id` |
| Nightly jobs: points expiry, birthday bonus, weekly owner summary | `/dev/inbox` (manual trigger in dev) | BullMQ repeatable jobs |
| Super admin: shops, suspend/reactivate, plan prices, message pricing, template status | `/admin/*` | `/admin/shops`, `/admin/pricing`, `/admin/templates/:id` |

## 6. Definition of Done → where it's proven

| PDF §10 | Proof in this repo |
|---|---|
| Shop signs up, sets rules, first points < 10 min | `e2e/workflow.spec.ts` onboarding test + setup checklist |
| Ledger correct under concurrent requests | `src/mocks/server.test.ts` "stays correct under concurrent requests" (balance == Σ ledger) |
| Webhooks verified + idempotent | test "webhooks are verified and idempotent" |
| Shop A never sees Shop B's customers | test "tenant isolation" (shop_id from token only; cache cleared on login) |
| Opt-in / opt-out respected | test "STOP opts out immediately" |
| Works with AI off | test "product works with AI off" |
| CI, tests, Sentry, staging + prod | `.github/workflows/ci.yml`, Dockerfile, `deploy/nginx.conf` |
