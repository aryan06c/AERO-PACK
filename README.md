# AeroPack

AeroPack is a Next.js app with the frontend in `src/app` and the API in `src/server`. Prisma uses Neon PostgreSQL for accounts, group rides, telemetry, alerts, and recordings. The [Prisma schema](src/server/db/prisma/schema.prisma) and migrations live under `src/server/db/prisma`.

## Local development

Use Node.js 24 and pnpm. Copy `.env.example` to `.env.local` and set `DATABASE_URL` to the Neon pooled connection string and `JWT_SECRET` to a random secret. The app uses a dedicated `aeropack` schema by default. Set `DIRECT_URL` if you have a separate direct connection for migrations. For standard Neon pooler URLs, the Prisma config derives the direct endpoint automatically.

```sh
pnpm install
pnpm db:migrate
pnpm dev
```

Open [localhost:3000](http://localhost:3000) and register an account. `/api/health` checks the database and reports PostgreSQL with Prisma. Ride updates refresh every 15 seconds while the app is visible. Browser GPS recording requires HTTPS or localhost and geolocation permission.

## Vercel

Use the Next.js framework preset and the repository root. Set `DATABASE_URL` and `JWT_SECRET` in each deployment environment. Run `pnpm db:migrate` against the target database before deploying changes that require a new migration. The build generates Prisma Client automatically. After deployment, open `/api/health` to verify connectivity.

The old local JSON file is a backup. It is ignored by Git and excluded from Vercel uploads. New accounts and rides are stored in Neon.

## Verification

```sh
pnpm lint
pnpm typecheck
pnpm build
```

Set `TEST_DATABASE_URL` before running `pnpm test`. The API tests migrate and seed a randomly named schema in that database and remove the schema after the suite. Use a separate branch or database for regular test runs.
