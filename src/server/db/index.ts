import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

type JsonRow = Record<string, string | number | null>;

export interface DatabaseSnapshot {
  version: 1;
  tables: Record<string, JsonRow[]>;
}

function quoteIdentifier(value: string) {
  return '"' + value.replaceAll('"', '""') + '"';
}

function normalizeParam(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object' && !(value instanceof Uint8Array)) return JSON.stringify(value);
  return value as SQLInputValue;
}

export class DbClient {
  private readonly db: DatabaseSync;

  constructor(filename = ':memory:', readOnly = false) {
    this.db = new DatabaseSync(filename, { readOnly });
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const stmt = this.db.prepare(sql);
    const bindings = Object.fromEntries(params.map((value, index) => ['$' + (index + 1), normalizeParam(value)]));
    if (stmt.columns().length) {
      const rows = stmt.all(bindings) as T[];
      return { rows, rowCount: rows.length };
    }
    return { rows: [], rowCount: Number(stmt.run(bindings).changes) };
  }

  exec(sql: string) {
    this.db.exec(sql);
  }

  close() {
    this.db.close();
  }

  get changeCount(): number {
    return this.db.prepare('SELECT total_changes() AS count').get()?.count as number;
  }

  private tableNames(): string[] {
    return this.db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")
      .all().map(({ name }) => String(name));
  }

  snapshot(): DatabaseSnapshot {
    const tables = Object.fromEntries(this.tableNames().map((name) => [
      name,
      this.db.prepare('SELECT * FROM ' + quoteIdentifier(name)).all().map((row) => ({ ...row })) as JsonRow[],
    ]));
    return { version: 1, tables };
  }

  restore(snapshot: DatabaseSnapshot) {
    if (snapshot.version !== 1 || !snapshot.tables || typeof snapshot.tables !== 'object') {
      throw new Error('Unsupported JSON database format');
    }

    this.db.exec('BEGIN; PRAGMA defer_foreign_keys = ON;');
    try {
      for (const table of this.tableNames()) {
        const rows = snapshot.tables[table];
        if (!rows?.length) continue;
        const columns = Object.keys(rows[0]);
        const stmt = this.db.prepare(
          'INSERT INTO ' + quoteIdentifier(table) + ' (' + columns.map(quoteIdentifier).join(', ') +
          ') VALUES (' + columns.map(() => '?').join(', ') + ')',
        );
        for (const row of rows) stmt.run(...columns.map((column) => row[column]));
      }
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }
}

const requestDatabase = new AsyncLocalStorage<DbClient>();

export function withDatabase<T>(db: DbClient, operation: () => T): T {
  return requestDatabase.run(db, operation);
}

export function getDb(): DbClient {
  const db = requestDatabase.getStore();
  if (!db) throw new Error('AeroPack database accessed outside an API request');
  return db;
}
