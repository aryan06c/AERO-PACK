import dotenv from 'dotenv';
import { getDb } from './index.js';
import { runMigrations } from './schema.js';

async function main() {
  dotenv.config({ path: ['.env.local', '.env'] });
  const db = getDb();
  await runMigrations(db);
  console.log(`[AeroPack] Migrations complete using driver=${db.driver}`);
  await db.close();
}

main().catch((err) => {
  console.error('[AeroPack] Migration failed:', err);
  process.exit(1);
});
