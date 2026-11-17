# Database migration notes

The Drizzle journal (`meta/_journal.json`) tracks the baseline migrations through `0009`. The checked-in SQL after that point came from more than one schema draft, so it is not safe to pass every SQL file to a generic runner.

Use `npm run db:migrate:app` for the supported post-baseline migrations. It applies the idempotent `0010`–`0021` application migrations, records checksums in `cold_fever_app_migrations`, and deliberately omits `0018_delivery_workflow.sql`. That file creates alternate delivery tables and uses different column names from the schema used by the API. The supported delivery tables come from `0010_delivery_partners.sql` and `0011_delivery_assignments.sql`.

For a new empty database, first run `npm run db:migrate:baseline`, then `npm run db:migrate:app`. For an existing database, verify the baseline tables and run only the application migration command. The runner checks that `users`, `products`, `orders`, `dark_stores`, and `store_inventory` exist before it performs any application migration.
