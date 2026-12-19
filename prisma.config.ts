import { loadEnvFile } from 'node:process';
import { defineConfig } from 'prisma/config';
import { migrationDatabaseUrl } from './src/server/db/connection';

for (const file of ['.env.local', '.env']) {
  try {
    loadEnvFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'src/server/db/prisma/schema.prisma',
  migrations: { path: 'src/server/db/prisma/migrations' },
  datasource: { url: url ? migrationDatabaseUrl(url, process.env.DIRECT_URL) : '' },
});
