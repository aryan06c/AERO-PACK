import { BlobPreconditionFailedError, get, put } from '@vercel/blob';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DbClient, withDatabase, type DatabaseSnapshot } from './index';
import { initializeSchema } from './schema';
import { seedDatabaseIfEmpty } from './seed';

interface StoredSnapshot {
  snapshot: DatabaseSnapshot;
  version: string;
}

interface JsonStore {
  load(): Promise<StoredSnapshot | null>;
  save(snapshot: DatabaseSnapshot, version?: string): Promise<boolean>;
}

function localStore(): JsonStore {
  // Runtime data is supplied by the local operator and is excluded from deployments.
  const filename = path.resolve(/* turbopackIgnore: true */ process.env.AEROPACK_JSON_PATH || 'src/server/data/aeropack.json');
  return {
    async load() {
      try {
        return { snapshot: JSON.parse(await readFile(/* turbopackIgnore: true */ filename, 'utf8')), version: 'local' };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    async save(snapshot) {
      const temporary = filename + '.' + crypto.randomUUID() + '.tmp';
      await mkdir(path.dirname(filename), { recursive: true });
      try {
        await writeFile(temporary, JSON.stringify(snapshot), { flag: 'wx', mode: 0o600 });
        await rename(temporary, filename);
      } finally {
        await rm(temporary, { force: true });
      }
      return true;
    },
  };
}

function blobStore(): JsonStore {
  const filename = process.env.AEROPACK_BLOB_PATH || 'aeropack/data.json';
  async function load() {
    const result = await get(filename, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return { snapshot: await new Response(result.stream).json(), version: result.blob.etag };
  }
  return {
    load,
    async save(snapshot, version) {
      try {
        await put(filename, JSON.stringify(snapshot), {
          access: 'private',
          contentType: 'application/json',
          addRandomSuffix: false,
          ...(version ? { ifMatch: version } : { allowOverwrite: false }),
        });
        return true;
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError || (!version && await load())) return false;
        throw error;
      }
    },
  };
}

async function handleWithStore(store: JsonStore, request: Request, handle: (request: Request) => Promise<Response>) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const stored = await store.load();
    const db = new DbClient();
    try {
      initializeSchema(db);
      if (stored) db.restore(stored.snapshot);
      const loadedChanges = db.changeCount;
      if (!stored && process.env.VERCEL !== '1' && !process.env.BLOB_READ_WRITE_TOKEN && process.env.NODE_ENV !== 'production') {
        await seedDatabaseIfEmpty(db);
      }
      const seeded = db.changeCount !== loadedChanges;
      const response = await withDatabase(db, () => handle(request.clone()));
      if (response.status >= 400 || (!seeded && db.changeCount === loadedChanges)) return response;
      if (await store.save(db.snapshot(), stored?.version)) return response;
    } finally {
      db.close();
    }
  }
  return Response.json({ error: 'AeroPack data changed during this request. Please retry.' }, {
    status: 409,
    headers: { 'Cache-Control': 'no-store' },
  });
}

// Serialize file access for the local Next process. Blob writes use ETag checks across instances.
let fileQueue: Promise<unknown> = Promise.resolve();

export async function withJsonStore(request: Request, handle: (request: Request) => Promise<Response>) {
  if (process.env.VERCEL === '1' || process.env.BLOB_READ_WRITE_TOKEN) {
    return handleWithStore(blobStore(), request, handle);
  }
  const result = fileQueue.then(() => handleWithStore(localStore(), request, handle));
  fileQueue = result.catch(() => {});
  return result;
}
