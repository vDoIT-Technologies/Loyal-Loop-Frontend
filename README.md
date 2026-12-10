# LoyalLoop — Frontend (`loyalloop-frontend`)

Loyalty & rewards for local shops. One React SPA, code-split by route: owner dashboard, staff billing screen,
customer pages and super-admin panel. Built to the LoyalLoop spec sheet.

**Full end-to-end flow:** see [`docs/WORKFLOW.md`](docs/WORKFLOW.md) or open `/workflow` in the running app.

## Tech stack (per spec §5)

| Layer | Used |
|---|---|
| UI | React 19 · Vite · TypeScript · React Router 7 · Tailwind CSS 4 · shadcn/ui (Radix + CVA) |
| Data / forms | TanStack Query 5 · React Hook Form · Zod 4 |
| Charts | Recharts |
| QR / phone | qrcode · libphonenumber-js |
| API types | orval from backend OpenAPI (`npm run gen:api`) |
| Tests | Vitest (unit/contract) · Playwright (E2E) |
| Hosting (dev) | Docker → Nginx (SPA + `/api` proxy) · GitHub Actions deploy over SSH |

## Run it

```bash
npm install
npm run dev                   # http://localhost:5173
```

Runs on the in-browser mock API by default — no backend or `.env` needed.
To use the real Express backend, start it on `:4000` and add `VITE_USE_MOCKS=false` to `.env`.

| Demo login | Email / password |
|---|---|
| Owner (Brew & Bake Café) | owner@demo.in / demo1234 |
| Staff (Indiranagar) | staff@demo.in / demo1234 |
| Second tenant (Glow Salon) | glow@demo.in / demo1234 |
| Super admin | admin@loyalloop.in / admin1234 |
| Customer | +91 98765 43210 → OTP appears in the **Dev inbox** |

## Scripts

| | |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run typecheck` | `tsc -b` |
| `npm test` | Vitest — business-rule contract tests (ledger, idempotency, isolation, OTP, consent, webhooks, AI off) |
| `npm run e2e` | Playwright — staff earn+redeem, customer QR join, owner onboarding |
| `npm run build` | Production build (browser routing, real API) |
| `npm run build:preview` | Self-contained demo build (hash routing + in-browser mock API) |
| `npm run gen:api` | Regenerate typed client/hooks from backend OpenAPI |

## Structure

```
src/
  api/          client.ts (JWT + refresh-cookie retry, Idempotency-Key, mock switch) · hooks.ts (all TanStack Query hooks) · types.ts (PDF §7 data model + Zod form schemas)
  mocks/        db.ts (seeded data) · server.ts (mock REST API enforcing PDF §8 rules) · server.test.ts
  auth/         AuthProvider, RequireRole guards (owner / staff / customer / super_admin)
  components/   ui/ (shadcn) · layout/ (OwnerLayout, AdminLayout, Brand)
  features/
    auth/       Login, Signup (3-step onboarding)
    owner/      Dashboard, Customers, Campaigns, Loyalty (rules+rewards), Team, Wallet, Subscription, Activity, QrStandee, Settings
    staff/      StaffScreen (Add points · Redeem with OTP · Enrol)
    customer/   Join (QR self-enrol), CustomerLogin (WhatsApp OTP), MyPoints
    admin/      AdminShops, AdminPricing, AdminTemplates
    dev/        DevInbox + DevDock (ConsoleProvider message inbox, STOP simulator, job triggers)
    Home.tsx, Workflow.tsx
```

## Frontend rules that mirror the backend contract

- **Money** is integer paise everywhere (`rupeesToPaise`, `formatPaise`). No floats in state.
- **Points** are never edited — UI only creates `earn / redeem / adjust / reverse` ledger rows.
- **Idempotency**: every earn sends a UUID `Idempotency-Key`, reused on retry, rotated per bill.
- **Multi-tenancy**: no `shop_id` is ever sent in a body; the query cache is cleared on every sign-in/out.
- **Consent**: campaign builder shows reachable vs excluded (opt-out + 2/week cap) and quiet hours before sending.
- **Wallet**: campaign blocked client-side warning + server-side hold; credit only via verified Razorpay webhook.
- **AI** is behind a per-shop flag; the campaign builder works fully without it.

## Database schema (= schema PDF)

| File | What it is |
|---|---|
| `db/schema.prisma` | PostgreSQL 16 schema for Prisma 6 — **21 tables + 18 enums, column-for-column with the schema PDF**. The backend repo uses this file. |
| `db/migrations/0001_constraints.sql` | CHECK constraints, partial indexes, invoice sequence and append-only grants that Prisma can't express |
| `src/types/db.ts` | TypeScript row type per table (shared by the API types and the mock backend) |
| `src/api/types.ts` | API JSON = table columns minus secrets (`password_hash`, `google_sub`, `invite_token_hash`), with `logo_key → logo_url`, `pdf_key → pdf_url` |

`src/mocks/schema.test.ts` parses `db/schema.prisma` and fails if any mock table's columns or enum values drift from it.

## Mock backend → real API

The app always talks HTTP to `/api/v1`. With mocks on (default), `fetch` is swapped for an in-browser backend that returns real
`Response` objects; everything else (JSON, errors, Bearer token, 401 → refresh, Idempotency-Key) is the same code path.

```
src/mocks/
  http.ts            (url, init) → Response   — auth, role check, transaction, JSON/CSV
  routes.ts          every /api/v1 route: method + path + roles → service   ← the contract the Express API implements
  router.ts          tiny router, HttpError
  services/          auth · points · campaigns · billing · messaging (ConsoleProvider + Redis OTP) · reports · common
  db/                store (21 PDF tables + Redis keys, localStorage) · seed · ops (ledger/wallet invariants) · util
```

**Going live:** set `VITE_USE_MOCKS=false` (and `VITE_API_URL` if the API isn't on `/api/v1`). No component or hook changes.
Run `npm run gen:api` to regenerate types from the backend's OpenAPI doc.
