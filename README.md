# AeroPack

The frontend lives in `src/app` and the API logic lives in `src/server`. The Next.js route at `/api` handles the HTTP API in both local and Vercel deployments. Open `/api/health` for a JSON health response. The browser refreshes ride updates every 15 seconds while the app is visible.

## Local development

Use an up-to-date Node.js 22 or 24 release and pnpm.

```sh
pnpm install
pnpm dev
```

Open [localhost:3000](http://localhost:3000). The app creates `src/server/data/aeropack.json` on first use in development. Set `AEROPACK_JSON_PATH` in `.env.local` to use a different local file. Local JSON data is ignored by Git and excluded from Vercel uploads. Existing app queries run in memory with no on-disk SQL database.

To convert an older SQLite file without overwriting an existing JSON file, run `pnpm db:export-json <sqlite-file> [json-file]`. The export verifies the source and checks that the snapshot can be restored.

## Vercel

1. Use the Next.js framework preset with the repository root as the root directory and the default build command. Use Node.js 24 if choosing a runtime manually.
2. Connect a **private** Vercel Blob store and make `BLOB_READ_WRITE_TOKEN` available to the deployment. Set a random `JWT_SECRET` for the same environment.
3. Deploy and open `/api/health`. A working storage connection returns JSON with `"dbDriver": "json"`.

The server writes to `aeropack/data.json` in the private store. Use separate stores or set `AEROPACK_BLOB_PATH` separately for Preview and Production. A new Vercel store starts empty. Local ride and account data stays local unless explicitly imported into the private store.

Browser recording requires HTTPS or localhost and geolocation permission.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
