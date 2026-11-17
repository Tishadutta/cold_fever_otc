# Cold Fever OTC

Full-stack OTC operations app with a Fastify/TypeScript API, PostgreSQL, Drizzle ORM, and a React/Vite admin frontend.

## Runtime requirements

- Node.js 24 or newer
- PostgreSQL 17
- PostGIS for the dark-store location migration

Copy `.env.example` to `.env`, set a private PostgreSQL URL, and replace the JWT placeholder with a random secret of at least 32 bytes. In production, set `NODE_ENV=production` and list the exact frontend origins in `FRONTEND_URL`, separated by commas. Configure both Razorpay values together only when checkout is enabled. Keep `.env` and local credential files out of source control.

## Database setup and migrations

For a new, empty database, run the Drizzle baseline migrations first:

```sh
npm run db:migrate:baseline
npm run db:migrate:app
```

The baseline journal contains migrations `0000` through `0009`. The application migration runner handles the later idempotent SQL migrations and records checksums in `cold_fever_app_migrations`. Run `npm run db:migrate:app:dry-run` to inspect the application migration set without connecting to PostgreSQL.

For an existing database, do not run the baseline command unless its Drizzle migration history has been verified. The application runner checks for the baseline tables before proceeding. Migration `0018_delivery_workflow.sql` is an alternate, conflicting schema draft and is intentionally excluded from the application migration set; the supported delivery schema is established by `0010` and `0011`.

The `0013` migration enables PostGIS. On managed PostgreSQL, ensure the extension is available to the database role before applying application migrations.

## Build and run

```sh
npm ci
npm run build
npm start
```

Build the admin frontend from its directory when deploying it:

```sh
cd frontend
npm ci
npm run build
```

The API binds to `0.0.0.0` by default for container and platform deployment. The Vite development server proxies API routes to `127.0.0.1:3000`. For a separately hosted frontend, set `VITE_API_BASE_URL` at frontend build time to the API origin; otherwise deploy the frontend behind a same-origin reverse proxy. `FRONTEND_URL` controls browser CORS access to the API.

The API exposes `/health` for process health and `/health/db` for PostgreSQL readiness. Send `SIGTERM` or `SIGINT` for graceful HTTP and database pool shutdown.
