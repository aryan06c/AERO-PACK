import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { databaseConnection } from './connection';
import { Prisma, PrismaClient } from './generated/client';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

const globalClients = globalThis as typeof globalThis & { aeroPackPrisma?: PrismaClient };

export function getPrisma() {
  if (!globalClients.aeroPackPrisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is required');

    const { url, schema } = databaseConnection(connectionString);
    if (url.hostname.endsWith('.neon.tech') && url.searchParams.get('sslmode') === 'require') {
      url.searchParams.set('sslmode', 'verify-full');
    }
    const adapter = new PrismaPg({
      connectionString: url.toString(),
      enableChannelBinding: true,
      max: 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    }, { schema });
    globalClients.aeroPackPrisma = new PrismaClient({ adapter });
  }
  return globalClients.aeroPackPrisma;
}

export class DbClient {
  constructor(readonly orm: Prisma.TransactionClient) {}

  // Existing ride analytics use positional parameters. Bind every value through Prisma.
  async query<T = Record<string, unknown>>(source: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const segments = source.split(/\$(\d+)/);
    const strings = segments.filter((_, index) => index % 2 === 0);
    const values = segments.filter((_, index) => index % 2 === 1).map((index) => params[Number(index) - 1] ?? null);
    const sql = Prisma.sql(strings, ...values);

    if (/^\s*(SELECT|WITH)\b/i.test(source) || /\bRETURNING\b/i.test(source)) {
      const result = await this.orm.$queryRaw<Record<string, unknown>[]>(sql);
      const rows = result.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [
        key, typeof value === 'bigint' ? Number(value) : value,
      ]))) as T[];
      return { rows, rowCount: rows.length };
    }

    return { rows: [], rowCount: await this.orm.$executeRaw(sql) };
  }
}

const requestDatabase = new AsyncLocalStorage<DbClient>();

export function getDb() {
  const db = requestDatabase.getStore();
  if (!db) throw new Error('Prisma accessed outside a database transaction');
  return db;
}

export async function withDatabase<T>(operation: () => Promise<T>, write = false): Promise<T> {
  const prisma = getPrisma();
  const { schema } = databaseConnection(process.env.DATABASE_URL!);

  return prisma.$transaction(async (tx) => {
    // SET LOCAL lasts only for this transaction, including on Neon's transaction pooler.
    await tx.$queryRaw`SELECT set_config('search_path', ${schema}, true)`;
    return requestDatabase.run(new DbClient(tx), operation);
  }, {
    isolationLevel: write ? Prisma.TransactionIsolationLevel.Serializable : Prisma.TransactionIsolationLevel.ReadCommitted,
    maxWait: 10_000,
    timeout: 20_000,
  });
}

export function retryableDatabaseError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2034' || (error.code === 'P2010' && ['40001', '40P01'].includes(String(error.meta?.code))));
}
