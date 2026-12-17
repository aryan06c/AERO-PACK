import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Pool } from 'pg';

const require = createRequire(import.meta.url);

export type DbDriver = 'sqlite' | 'postgres';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  driver: DbDriver;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

function convertPgParamsToSqlite(sql: string): string {
  // Replace $1, $2, ... placeholders with ? for SQLite
  return sql.replace(/\$(\d+)/g, '?');
}

function normalizeParamForSqlite(val: unknown): string | number | null | Uint8Array {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object' && !(val instanceof Uint8Array)) return JSON.stringify(val);
  return val as string | number | Uint8Array;
}

class SqliteDbClient implements DbClient {
  public readonly driver: DbDriver = 'sqlite';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private db: any;

  constructor(dbPath: string) {
    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    // Node 22.5+ / 24 built-in node:sqlite
    const { DatabaseSync } = require('node:sqlite');
    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const sqliteSql = convertPgParamsToSqlite(sql);
    const bound = params.map(normalizeParamForSqlite);
    const trimmed = sqliteSql.trim().toUpperCase();
    const returnsRows =
      trimmed.startsWith('SELECT') ||
      trimmed.startsWith('WITH') ||
      trimmed.includes('RETURNING');

    const stmt = this.db.prepare(sqliteSql);
    if (returnsRows) {
      const rows = stmt.all(...bound) as T[];
      return { rows, rowCount: rows.length };
    }
    const info = stmt.run(...bound);
    return { rows: [], rowCount: Number(info?.changes ?? 0) };
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresDbClient implements DbClient {
  public readonly driver: DbDriver = 'postgres';
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const res = await this.pool.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

let singletonDb: DbClient | null = null;

export function createDbClient(opts?: { driver?: DbDriver; sqlitePath?: string; databaseUrl?: string }): DbClient {
  const driver = (opts?.driver ?? (process.env.DB_DRIVER as DbDriver) ?? 'sqlite') as DbDriver;
  if (driver === 'postgres') {
    const url = opts?.databaseUrl ?? process.env.DATABASE_URL ?? 'postgresql://aeropack:aeropack_secret@localhost:5432/aeropack';
    return new PostgresDbClient(url);
  }
  const sqlitePath = opts?.sqlitePath ?? process.env.SQLITE_PATH ?? './data/aeropack.db';
  return new SqliteDbClient(sqlitePath);
}

export function getDb(): DbClient {
  if (!singletonDb) {
    singletonDb = createDbClient();
  }
  return singletonDb;
}

export function setDbForTesting(client: DbClient): void {
  singletonDb = client;
}
