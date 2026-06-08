import mysql from 'mysql2/promise';
import type { MysqlConfig } from './config.js';

const pools: Map<string, mysql.Pool> = new Map();

export function getOrCreatePool(name: string, config: MysqlConfig): mysql.Pool {
  const existing = pools.get(name);
  if (existing) return existing;

  const pool = mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    connectionLimit: config.poolSize,
    idleTimeout: 60_000,
    enableKeepAlive: true,
  });
  pools.set(name, pool);
  return pool;
}

export function hasPool(name: string): boolean {
  return pools.has(name);
}

export async function closeAllPools(): Promise<void> {
  for (const pool of pools.values()) {
    try {
      await pool.end();
    } catch {
      // ignore close errors
    }
  }
  pools.clear();
}
