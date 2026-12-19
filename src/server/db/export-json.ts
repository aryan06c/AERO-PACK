import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { DbClient } from './index';
import { initializeSchema } from './schema';

const sourcePath = process.argv[2];
const targetPath = process.argv[3] || 'src/server/data/aeropack.json';

if (!sourcePath) {
  throw new Error('Usage: pnpm db:export-json <sqlite-file> [json-file]');
}

const source = new DbClient(sourcePath, true);
const verification = new DbClient();
try {
  const result = await source.query<{ integrity_check: string }>('PRAGMA integrity_check');
  assert.equal(result.rows[0]?.integrity_check, 'ok');
  const snapshot = source.snapshot();
  initializeSchema(verification);
  verification.restore(snapshot);
  assert(isDeepStrictEqual(verification.snapshot(), snapshot), 'A restored snapshot differs from the source');
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, JSON.stringify(snapshot), { flag: 'wx', mode: 0o600 });
  assert(isDeepStrictEqual(JSON.parse(await readFile(targetPath, 'utf8')), snapshot), 'The saved JSON differs from the source');
  console.log(`Exported and verified ${Object.keys(snapshot.tables).length} tables.`);
} finally {
  verification.close();
  source.close();
}
