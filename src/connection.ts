import mysql from 'mysql2/promise';
import pg from 'pg';
import type { DbConfig } from './config.js';

export type DbPool = mysql.Pool | pg.Pool;

let poolMap: Map<string, { pool: DbPool; type: 'mysql' | 'pg' }> = new Map();

export function getOrCreatePool(name: string, config: DbConfig): DbPool {
  const existing = poolMap.get(name);
  if (existing) return existing.pool;

  let pool: DbPool;

  if (config.type === 'pg') {
    pool = new pg.Pool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      max: config.poolSize,
      idleTimeoutMillis: 60_000,
    });
  } else {
    pool = mysql.createPool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      connectionLimit: config.poolSize,
      idleTimeout: 60_000,
      enableKeepAlive: true,
    });
  }

  poolMap.set(name, { pool, type: config.type });
  return pool;
}

export function getPoolType(name: string): 'mysql' | 'pg' {
  const entry = poolMap.get(name);
  if (!entry) throw new Error(`Pool "${name}" not found`);
  return entry.type;
}

export function hasPool(name: string): boolean {
  return poolMap.has(name);
}

export async function closeAllPools(): Promise<void> {
  for (const [name, entry] of poolMap) {
    try {
      if (entry.type === 'mysql') {
        await (entry.pool as mysql.Pool).end();
      } else {
        await (entry.pool as pg.Pool).end();
      }
    } catch {
      // ignore close errors
    }
  }
  poolMap.clear();
}

/**
 * Unified query function for both MySQL and PostgreSQL.
 * MySQL: pool.query() returns [rows, fields]
 * PG: pool.query() returns { rows, fields }
 */
export async function dbQuery(
  pool: DbPool,
  type: 'mysql' | 'pg',
  sql: string,
  params?: any[],
  timeout?: number
): Promise<any[]> {
  if (type === 'pg') {
    if (timeout) {
      await (pool as pg.Pool).query(`SET statement_timeout = ${timeout}`);
    }
    const result = await (pool as pg.Pool).query(sql, params);
    if (timeout) {
      await (pool as pg.Pool).query(`SET statement_timeout = 0`);
    }
    return result.rows;
  }

  // MySQL
  const mysqlPool = pool as mysql.Pool;
  const [rows] = await mysqlPool.query({
    sql,
    values: params,
    timeout: timeout,
    rowsAsArray: false,
  });
  return rows as any[];
}