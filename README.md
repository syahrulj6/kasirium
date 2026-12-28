# Kasirium POS

Multi-tenant, multi-outlet Point of Sale (POS) untuk UMKM hingga usaha menengah. Dibangun sebagai modular monolith dengan Next.js App Router, React 19, tRPC v11, Prisma 7, PostgreSQL, Better Auth (Phase 1), dan Tailwind CSS v4.

## Dokumentasi

- [PRD](./docs/PRD.md) — visi produk, persona, permission matrix, ruang lingkup, NFR, roadmap
- [Arsitektur](./docs/ARCHITECTURE.md) — modular monolith, multi-tenancy, auth, transaksi, tech stack
- [ERD](./docs/ERD.md) — skema `m_`/`t_`/`r_`
- [Billing](./docs/BILLING.md) — plan, entitlement, subscription, invoice, provider adapter
- [POS Flows](./docs/POS_FLOWS.md) — alur onboarding, shift, checkout, refund, hutang, laporan
- [Indeks dokumentasi](./docs/README.md)

## Tech Stack

| Area                      | Teknologi                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------- |
| Runtime / package manager | Node 24 LTS (`.nvmrc`), pnpm 12                                                         |
| Framework                 | Next.js 16.5 (App Router target), React 19.3                                            |
| Bahasa                    | TypeScript 6.0 (strict)                                                                 |
| Data                      | PostgreSQL 16, Prisma 7.10 + `@prisma/adapter-pg`                                       |
| API / validasi            | tRPC v11, TanStack Query 5, Zod 4, `@t3-oss/env-nextjs`                                 |
| Auth                      | Better Auth 1.7 (email/password, verifikasi email, reset password, TOTP + backup codes) |
| UI                        | Tailwind CSS v4, shadcn/ui, Radix, Lucide, Recharts 3, Sonner                           |
| Email / jobs              | Nodemailer / Resend adapter, pg-boss (Postgres)                                         |
| Observability             | pino, Sentry (opsional via env), `/api/health`                                          |
| Testing                   | Vitest 5, Testing Library, Playwright                                                   |
| Lint / format             | ESLint 9 (flat config), Prettier 3, Husky + lint-staged + Commitlint                    |
| CI                        | GitHub Actions (Node 24, pnpm, PostgreSQL service)                                      |

## Prasyarat

- Node.js `>=24.15.0` (gunakan `.nvmrc`)
- pnpm `12.x` via Corepack: `corepack enable`
- PostgreSQL 15+ (lokal atau Docker) dengan database `kasirium`

## Setup Lokal

```bash
corepack enable
pnpm install
cp .env.example .env
# sesuaikan DATABASE_URL dan variabel lain di .env
pnpm prisma generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Aplikasi berjalan di `http://localhost:4000`.

Seed default membuat akun lokal `admin@local.test` dan `cashier@local.test` dengan password `password123` (ubah untuk environment non-lokal).

Route saat ini (Phase 1): `/`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/verify-mfa`, `/onboarding`, `/dashboard`, `/dashboard/account/security`, `/api/auth/*`, `/api/trpc/*`, `/api/health`.

## Scripts

| Script                                    | Fungsi                                |
| ----------------------------------------- | ------------------------------------- |
| `pnpm dev`                                | Dev server Turbopack di port 4000     |
| `pnpm build` / `pnpm start`               | Build dan jalankan production         |
| `pnpm lint` / `pnpm lint:fix`             | ESLint flat config                    |
| `pnpm typecheck`                          | `tsc --noEmit`                        |
| `pnpm test`                               | Vitest (unit, component, integration) |
| `pnpm test:coverage`                      | Coverage v8                           |
| `pnpm test:e2e`                           | Playwright smoke test                 |
| `pnpm format` / `pnpm format:check`       | Prettier                              |
| `pnpm db:generate`                        | Generate Prisma client                |
| `pnpm db:migrate` / `pnpm db:migrate:dev` | Deploy / dev migration                |
| `pnpm db:seed`                            | Seed admin/demo                       |
| `pnpm db:studio`                          | Prisma Studio                         |
| `pnpm db:backup`                          | Backup Postgres                       |

## Environment

Lihat [`.env.example`](./.env.example). Variabel utama: `DATABASE_URL`, `NEXT_PUBLIC_BASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `LOG_LEVEL`, `SMTP_*`/`RESEND_API_KEY`, `CLOUDINARY_*`, `BILLING_*`, dan opsional `SENTRY_*`.

Tanpa SMTP/Resend, email verifikasi/undangan tidak dikirim; di development pesan ditulis ke log.
