# Database tests

Run these files in the Supabase SQL Editor after `database/schema.sql` and all
files in `server/migrations/` have been applied:

1. `001_workflows.sql`
2. `002_auth_otp.sql`
3. `003_security_contract.sql`

The first two tests use transactions and end with `ROLLBACK`, so their clearly
labeled `TEST` rows are never retained. A successful run prints a `passed`
notice and produces no exception. Run these only against a development or
staging project before using the same migrations in production.
