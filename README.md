# Sill · uPVC Window & Door Quoting ERP

Multi-tenant quoting, CAD/SVG design, Bill of Materials (BOM), cutting optimization, revision workflow, and production order workspace for window & door fabricators.

## Repository Architecture

```text
UPVC-CRM/
├── frontend/                     # React 19 + TypeScript + Vite web application
│   ├── index.html
│   ├── public/                   # Brand icons and static assets
│   └── src/
│       ├── adapters/             # Typed persistence adapters (cloud bridge & Supabase)
│       ├── components/           # Shared form controls & shadcn/ui primitives
│       ├── features/             # Workflow-organized UI modules
│       │   ├── auth/             # Sign-in and organization onboarding
│       │   ├── catalog/          # Profiles, hardware, price lists, CSV/JSON import & bulk edit
│       │   ├── designer/         # Interactive SVG/3D designer, inspector, parts & layout editor
│       │   ├── orders/           # Production orders, workshop progress & payment tracking
│       │   ├── pricing/          # Rate books, markup/margin, tax & costing breakdown
│       │   ├── quotes/           # Quote/customer directory, gallery, overview dashboard & revisions
│       │   ├── reports/          # Quotation preview, workshop plans, cutting schedules & QR labels
│       │   └── settings/         # Business branding, prefixes, defaults & team roles
│       ├── lib/                  # Supabase client & generated database types
│       ├── App.tsx               # Top-nav page routing shell (`#/quotes`, `#/orders`, etc.)
│       └── store.ts              # Zustand workspace state & draft undo/redo history
├── backend/
│   └── supabase/                 # Supabase project configuration, SQL migrations & Edge Functions
│       ├── config.toml
│       ├── functions/            # Deno Edge Functions (`save-quote`, `issue-revision`, `create-order`)
│       ├── migrations/           # Multi-tenant Postgres schema, RLS policies & trusted RPCs
│       └── tests/                # Database RLS isolation & integrity verification SQL
├── shared/                       # Isomorphic TypeScript domain & security core
│   ├── domain/                   # Geometry, layout rules, BOM, pricing, formulas, cutting & workflow
│   ├── security/                 # Secret/token & customer PII redaction utilities
│   └── index.ts                  # Public barrel exports (`@shared`)
├── tests/
│   ├── unit/                     # Domain engine, workflow, formula & security tests (Vitest)
│   └── e2e/                      # End-to-end browser workflows & responsive tests (Playwright)
├── docs/                         # Engineering status notes & fabricator trial worksheet
└── .github/workflows/ci.yml      # Automated format, lint, typecheck, unit, build & E2E verification
```

## Quick Start

```bash
npm ci
npm run dev -- --port 5173 --strictPort
```

- Opens directly into the local browser demo workspace (no login required unless `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are configured in `.env`).
- Copy `.env.example` to `.env` when connecting to a Supabase backend:

```bash
npx supabase start --workdir backend
```

## Scripts

- `npm run format:check` — Prettier formatting check across shared, frontend, backend functions, and tests
- `npm run lint` — ESLint checks
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm test` — Vitest unit and feature tests (`frontend/src` & `tests/unit`)
- `npm run build` — Typecheck + production Vite bundle (`dist/`)
- `npm run test:e2e -- --workers=2` — Playwright end-to-end browser test suite (`tests/e2e`)
