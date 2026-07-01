# 01 — Messous — double-entry transactions between accounts

## Context

The project is a personal double-entry finance tracker. Scaffolding is done: a
single `Account` model exists (`prisma/schema.prisma`), with a Prisma +
better-sqlite3 setup, Biome, and Vitest wired up via `npm run validate`. The
scaffolding plan (`docs/plans/00-project-scaffolding.md`) explicitly deferred
`Transaction`/`Posting` models to a later feature-focused change — this is
that change. The goal is to let money move between accounts as balanced
double-entry transactions (one purchase can split across multiple postings,
e.g. a payment split across two expense categories), with balance
verification done in application code (per project decision), while staying
proportional to a local, single-user tool — no repository layer, no event
sourcing, no decimal library, no FX-rate engine.

Key decisions (confirmed with user):
- Money stored as **integer cents** (`Int`), not Decimal/BigInt.
- Standard **`Transaction` (header) + `Posting` (line items)** shape, not a
  simple 2-account transfer model — supports arbitrary multi-line splits.
- Balance validation lives in a **thin service function** (`src/ledger.ts`),
  not DB constraints — consistent with the existing "no DB
  constraints/triggers" decision.

## Schema changes (`prisma/schema.prisma`)

Add two models and a back-relation on `Account`:

```prisma
model Transaction {
  id          String    @id @default(cuid())
  date        DateTime
  description String
  createdAt   DateTime  @default(now())
  postings    Posting[]
}

model Posting {
  id            String      @id @default(cuid())
  transactionId String
  transaction   Transaction @relation(fields: [transactionId], references: [id], onDelete: Cascade)
  accountId     String
  account       Account     @relation(fields: [accountId], references: [id])
  amount        Int
  currency      String

  @@index([accountId])
  @@index([transactionId])
}
```

Add `postings Posting[]` to the existing `Account` model.

Rationale:
- `Transaction.date` (value date) is kept separate from `createdAt` (row
  insert time, useful later for import auditing).
- `description` is a single free-text field — no separate memo field, that's
  unneeded splitting for a personal tracker.
- Currency lives on `Posting`, not `Transaction`, so a transaction can span
  currencies (each currency group must independently balance — see below).
- `amount` is `Int` (not `BigInt`): SQLite `Int` → JS `number`, safe to
  2^53-1 cents (~90 trillion dollars), far more than needed, and much more
  ergonomic than `BigInt` for arithmetic/JSON.
- No `runningBalance`/denormalized balance fields — compute on demand via
  `db.posting.aggregate({ where: { accountId }, _sum: { amount: true } })`
  per currency. Avoids a cache-invalidation problem with no current
  consumer.
- Indexes on `accountId` and `transactionId` support the common "postings for
  this account" and "postings for this transaction" queries; SQLite doesn't
  auto-index non-unique FK columns.
- `onDelete: Cascade` from `Posting → Transaction` so deleting a transaction
  cleans up its postings. No cascade on `Posting → Account` (accounts with
  postings shouldn't be deletable — not a supported operation).

After editing the schema, run `npm run prisma:migrate` (per CLAUDE.md) to
generate/apply the migration.

## Multi-currency handling

Zero-sum validation is **per currency, independently** — group a
transaction's postings by `currency`; each group must sum to zero. This
correctly handles the common case (all postings share one currency) and
correctly *rejects* a naive single-transaction cross-currency entry (e.g. USD
leg -100, CAD leg +137 won't balance under either currency alone).

No implicit FX gain/loss computation is built — that would require sourcing
exchange rates, which is out of scope. Document this as a known limitation in
`ledger.ts`. Recommended workaround for real FX transfers: record as two
separate same-currency-balanced transactions. This is additive to extend
later if needed (e.g. an explicit FX account + rate param) — not a schema
blocker now.

## `src/ledger.ts` (new)

A single exported function, no repository/service abstraction beyond this:

```ts
export type PostingInput = {
  accountId: string;
  amount: number; // integer minor units, positive/negative
  currency: string;
};

export type CreateTransactionInput = {
  date: Date;
  description: string;
  postings: PostingInput[];
};

export async function createTransaction(input: CreateTransactionInput) {
  // 1. postings.length >= 2
  // 2. group by currency, each group sums to zero
  // 3. all referenced accountIds exist (single findMany + set comparison)
  // 4. db.$transaction(...) creates Transaction + nested Posting rows atomically,
  //    returns the created transaction with postings included
}
```

- Validation (shape → balance → account existence) happens **before** opening
  `db.$transaction`, so failures don't need a rollback.
- Errors are **plain thrown `Error`s** — the codebase has no Result-type or
  custom error-class convention anywhere (`db.test.ts` already relies on
  Prisma throwing, e.g. `findUniqueOrThrow`); stay consistent rather than
  introducing a new pattern for one module.
- Returns the created `Transaction` with `postings` included.

## Extend `src/scripts/print-ledger.ts`

Reuse the existing script rather than adding a new one — it's already the
"dump the ledger to stdout" entry point (`npm run ledger:print`). After the
existing account table, add a section that queries
`db.transaction.findMany({ orderBy: { date: "asc" }, include: { postings: { include: { account: true } } } })`
and prints each transaction as a header line (date, description) followed by
its postings indented (account path, amount, currency).

## Tests: `src/ledger.test.ts` (new)

Follow the `src/db.test.ts` pattern exactly: real SQLite, no mocking,
`afterEach` cleanup. Since postings cascade-delete with their transaction,
clean up test transactions via `db.transaction.deleteMany()` and separately
clean up any test accounts created (matching a distinctive test `path`
prefix), in `afterEach`.

Cases:
1. Creates a balanced two-posting transaction (one ASSET, one EXPENSE
   account); asserts success and that postings sum to zero.
2. Creates a balanced multi-line (3+ posting) transaction — proves arbitrary
   splits work.
3. Rejects a transaction with fewer than 2 postings.
4. Rejects an unbalanced transaction; asserts no `Transaction`/`Posting` rows
   were persisted (atomicity).
5. Rejects a transaction referencing a nonexistent account id; asserts
   nothing was persisted.
6. Accepts a transaction with two independently-balancing currency groups
   (e.g. CAD legs sum to zero AND USD legs sum to zero in the same
   transaction).
7. Rejects a transaction where one currency group balances but another
   doesn't — proves the check is per-currency, not a grand total.

## Critical files

- `prisma/schema.prisma` — add `Transaction`/`Posting` models + back-relation
- `src/ledger.ts` (new) — `createTransaction()` service function
- `src/ledger.test.ts` (new) — tests per above
- `src/scripts/print-ledger.ts` — extend to print transactions
- `src/db.ts` — existing singleton, reused as-is

## Verification

1. `npm run prisma:migrate` — generates and applies the new migration,
   creates `dev.db` tables for `Transaction`/`Posting`.
2. `npm run validate` — prisma generate/validate, typecheck, lint, test all
   green (covers the new `ledger.test.ts` cases).
3. `npm run ledger:print` — manually run against the dev DB after inserting a
   sample transaction (e.g. via a quick script or ad hoc `tsx` snippet) to
   confirm the new transaction-printing section renders correctly.
