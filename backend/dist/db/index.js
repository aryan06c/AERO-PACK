import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Pool } from 'pg';
const require = createRequire(import.meta.url);
function convertPgParamsToSqlite(sql) {
    // Replace $1, $2, ... placeholders with ? for SQLite
    return sql.replace(/\$(\d+)/g, '?');
}
function normalizeParamForSqlite(val) {
    if (val === undefined || val === null)
        return null;
    if (typeof val === 'boolean')
        return val ? 1 : 0;
    if (val instanceof Date)
        return val.toISOString();
    if (typeof val === 'object' && !(val instanceof Uint8Array))
        return JSON.stringify(val);
    return val;
}
class SqliteDbClient {
    driver = 'sqlite';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    db;
    constructor(dbPath) {
        const resolved = path.resolve(dbPath);
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        // Node 22.5+ / 24 built-in node:sqlite
        const { DatabaseSync } = require('node:sqlite');
        this.db = new DatabaseSync(resolved);
        this.db.exec('PRAGMA journal_mode = WAL;');
        this.db.exec('PRAGMA foreign_keys = ON;');
    }
    async query(sql, params = []) {
        const sqliteSql = convertPgParamsToSqlite(sql);
        const bound = params.map(normalizeParamForSqlite);
        const trimmed = sqliteSql.trim().toUpperCase();
        const returnsRows = trimmed.startsWith('SELECT') ||
            trimmed.startsWith('WITH') ||
            trimmed.includes('RETURNING');
        const stmt = this.db.prepare(sqliteSql);
        if (returnsRows) {
            const rows = stmt.all(...bound);
            return { rows, rowCount: rows.length };
        }
        const info = stmt.run(...bound);
        return { rows: [], rowCount: Number(info?.changes ?? 0) };
    }
    async exec(sql) {
        this.db.exec(sql);
    }
    async close() {
        this.db.close();
    }
}
class PostgresDbClient {
    driver = 'postgres';
    pool;
    constructor(connectionString) {
        this.pool = new Pool({ connectionString });
    }
    async query(sql, params = []) {
        const res = await this.pool.query(sql, params);
        return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    }
    async exec(sql) {
        await this.pool.query(sql);
    }
    async close() {
        await this.pool.end();
    }
}
let singletonDb = null;
export function createDbClient(opts) {
    const driver = (opts?.driver ?? process.env.DB_DRIVER ?? 'sqlite');
    if (driver === 'postgres') {
        const url = opts?.databaseUrl ?? process.env.DATABASE_URL ?? 'postgresql://aeropack:aeropack_secret@localhost:5432/aeropack';
        return new PostgresDbClient(url);
    }
    const sqlitePath = opts?.sqlitePath ?? process.env.SQLITE_PATH ?? './data/aeropack.db';
    return new SqliteDbClient(sqlitePath);
}
export function getDb() {
    if (!singletonDb) {
        singletonDb = createDbClient();
    }
    return singletonDb;
}
export function setDbForTesting(client) {
    singletonDb = client;
}
