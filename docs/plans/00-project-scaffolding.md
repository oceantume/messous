# 00 — Messous — project scaffolding plan

## Context

This is a brand-new, empty repo for a personal finance tracking project. The
goal (established through prior discussion) is to eventually scrape/import
transaction data from several institutions (NBC, CIBC, Amex, Desjardins,
Manulife) into a local SQLite database modeled as a double-entry ledger, with
Playwright driving human-in-the-loop (manual MFA) scraping later.

This plan covers **scaffolding only** — no scraping logic, no transaction
model, no real ledger logic yet. The goal is a working project skeleton with:
a working TypeScript + Prisma + SQLite setup, a Biome-based lint/format
config, a Vitest test setup, a single `npm run validate` command that proves
the whole toolchain is healthy (for fast AI-agent feedback loops), a minimal
`Account`-only Prisma schema (no transactions/postings yet), one example
Playwright script (opens google.com, does nothing else), and one example
script that prints ledger data (accounts) to stdout.

Decisions already made in conversation (do not re-litigate):
- Language/stack: TypeScript, npm, Node 22 (whatever is installed locally).
- ORM: Prisma, datasource SQLite, file lives outside git (gitignored).
- Double-entry, ledger-like model, but **schema kept simple** — chart of
  accounts as a single string `path` field (e.g. `Assets:NBC:Checking`),
  split/parsed in code rather than a relational parent/child accounts table.
- Currency: everything is CAD for now, but every account/amount should
  explicitly carry a currency field to avoid ambiguity later.
- Categories = expense/income accounts in the same chart of accounts (no
  separate category table).
- Verification/enforcement (balance = 0 per transaction, etc.) will live in
  **application code**, not DB constraints/triggers. Balance assertions are
  explicitly deferred — not part of this scaffold.
- Linter: Biome (chosen specifically for AI-agent-friendly fast feedback).
- Test runner: Vitest.
- No CI, no backup tooling, no UI yet — out of scope for this plan.

## Directory layout

```
messous/
├── package.json
├── tsconfig.json
├── biome.json
├── vitest.config.ts
├── .gitignore
├── docs/
│   └── plans/
│       └── 00-project-scaffolding.md
├── prisma/
│   └── schema.prisma
└── src/
    ├── db.ts                    # Prisma client singleton
    ├── db.test.ts               # smoke test: create + read an Account
    └── scripts/
        ├── scrape-example.ts     # Playwright: launch, open google.com, close
        └── print-ledger.ts       # queries all Accounts, prints to stdout
```

## Prisma schema (`prisma/schema.prisma`)

SQLite datasource pointing at `prisma/dev.db` (gitignored). One model only:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = "file:./dev.db"
}

enum AccountType {
  ASSET
  LIABILITY
  EQUITY
  INCOME
  EXPENSE
}

model Account {
  id        String      @id @default(cuid())
  path      String      @unique // e.g. "Assets:NBC:Checking", "Expenses:Groceries"
  type      AccountType
  currency  String      @default("CAD")
  createdAt DateTime    @default(now())
}
```

Rationale: `type` is stored explicitly (not inferred from `path`) because
app-level double-entry logic will need to know an account's normal balance
side (debit vs credit) reliably — deriving it by string-parsing the path
prefix would work but is more fragile than a real enum column. `path` stays a
plain unique string (no self-referential hierarchy table) per the "keep the
schema simple" decision — hierarchy is a code-level concern (`path.split(':')`).

No `Transaction`/`Posting` models yet — deliberately deferred to a future
feature-focused change.

## package.json scripts

- `typecheck`: `tsc --noEmit`
- `lint`: `biome check .`
- `format`: `biome format --write .`
- `test`: `vitest run`
- `prisma:generate`: `prisma generate`
- `prisma:migrate`: `prisma migrate dev`
- `validate`: runs `prisma generate`, `prisma validate`, `typecheck`, `lint`,
  and `test` in sequence — the single feedback-loop command
- `scrape:example`: `tsx src/scripts/scrape-example.ts`
- `ledger:print`: `tsx src/scripts/print-ledger.ts`

Dependencies: `typescript`, `tsx`, `@biomejs/biome`, `vitest`, `prisma`,
`@prisma/client`, `playwright` (+ note: `npx playwright install chromium`
must be run once after install to fetch browser binaries — a separate,
explicit step since it downloads a large binary and shouldn't happen silently
during `npm install`).

## Example scripts

**`src/scripts/scrape-example.ts`** — minimal proof that Playwright works and
that the project structure supports future scraper scripts:
```ts
import { chromium } from "playwright";

async function main() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  await page.goto("https://www.google.com");
  await browser.close();
}

main();
```
(Headed browser, since future scrapers will need a visible window for manual
MFA entry — establishing that convention now.)

**`src/scripts/print-ledger.ts`** — queries all `Account` rows via the Prisma
client and prints them as a simple text table (path, type, currency) to
stdout. No transactions to print yet, so this only proves the DB → stdout
path works end to end.

**`src/db.ts`** — exports a single shared `PrismaClient` instance for scripts
and tests to import.

**`src/db.test.ts`** — Vitest test: create an `Account`, read it back, assert
fields match. Proves the Prisma + SQLite + Vitest loop works together.

## .gitignore

`node_modules/`, `dist/`, `prisma/dev.db`, `prisma/dev.db-journal`, `.env`

## Verification

1. `npm install` succeeds.
2. `npm run validate` passes (prisma generate + validate, typecheck, lint,
   test all green).
3. `npm run prisma:migrate` creates the initial migration and `dev.db`.
4. `npm run ledger:print` runs against the (empty) DB and prints an empty
   table without erroring.
5. `npm run scrape:example` opens a browser window to google.com and closes
   cleanly (run manually/interactively since it's headed and needs browser
   binaries installed first).
