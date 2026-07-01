Personal finance tracker (double-entry ledger).

After making changes, run `npm run validate`. It runs prisma generate/validate, typecheck, lint, and tests in one shot. Use this as the feedback loop instead of running the individual commands separately.

After changing `prisma/schema.prisma`, run `npm run prisma:migrate` to create/apply a migration.
