import { URL } from 'node:url';

export interface MysqlConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database?: string;
  readonly: boolean;
  allowDdl: boolean;
  maxRows: number;
  queryTimeout: number;
  poolSize: number;
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined) return fallback;
  return val.toLowerCase() === 'true' || val === '1';
}

function parseInt_(val: string | undefined, fallback: number): number {
  if (val === undefined) return fallback;
  const n = Number.parseInt(val, 10);
  return Number.isNaN(n) ? fallback : n;
}

export function loadConfig(): MysqlConfig {
  const env = process.env;
  const dsn = env.MYSQL_DSN;

  if (dsn) {
    const url = new URL(dsn);
    return {
      host: url.hostname || '127.0.0.1',
      port: url.port ? Number.parseInt(url.port, 10) : 3306,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.slice(1) || undefined,
      readonly: parseBool(env.READONLY, true),
      allowDdl: parseBool(env.ALLOW_DDL, false),
      maxRows: parseInt_(env.MAX_ROWS, 1000),
      queryTimeout: parseInt_(env.QUERY_TIMEOUT, 30000),
      poolSize: parseInt_(env.POOL_SIZE, 5),
    };
  }

  const host = env.MYSQL_HOST || '127.0.0.1';
  const port = parseInt_(env.MYSQL_PORT, 3306);
  const user = env.MYSQL_USER;
  const password = env.MYSQL_PASSWORD;

  if (!user || !password) {
    throw new Error('Missing MySQL credentials: set MYSQL_USER and MYSQL_PASSWORD (or MYSQL_DSN)');
  }

  return {
    host,
    port,
    user,
    password,
    database: env.MYSQL_DATABASE || undefined,
    readonly: parseBool(env.READONLY, true),
    allowDdl: parseBool(env.ALLOW_DDL, false),
    maxRows: parseInt_(env.MAX_ROWS, 1000),
    queryTimeout: parseInt_(env.QUERY_TIMEOUT, 30000),
    poolSize: parseInt_(env.POOL_SIZE, 5),
  };
}
