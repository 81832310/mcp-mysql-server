import mysql from 'mysql2/promise';
import type { MysqlConfig } from './config.js';

let pool: mysql.Pool | null = null;

export function createPool(config: MysqlConfig): mysql.Pool {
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
  return pool;
}

export function getPool(): mysql.Pool {
  if (!pool) {
    throw new Error('Connection pool not initialized. Call createPool() first.');
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
