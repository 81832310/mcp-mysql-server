import { URL } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';

export type DbType = 'mysql' | 'pg';

export interface DbConfig {
  type: DbType;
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

/** @deprecated use DbConfig */
export type MysqlConfig = DbConfig;

export interface ProfileConfig {
  host: string;
  port?: number;
  user: string;
  password: string;
  database?: string;
  type?: DbType;
  readonly?: boolean;
  allowDdl?: boolean;
  maxRows?: number;
  queryTimeout?: number;
  poolSize?: number;
}

export interface ProfilesFile {
  default: string;
  profiles: Record<string, ProfileConfig>;
}

export const DEFAULTS = {
  type: 'mysql' as DbType,
  mysqlPort: 3306,
  pgPort: 5432,
  readonly: true,
  allowDdl: false,
  maxRows: 1000,
  queryTimeout: 30000,
  poolSize: 5,
};

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined) return fallback;
  return val.toLowerCase() === 'true' || val === '1';
}

function parseInt_(val: string | undefined, fallback: number): number {
  if (val === undefined) return fallback;
  const n = Number.parseInt(val, 10);
  return Number.isNaN(n) ? fallback : n;
}

function parseDbType(val: string | undefined): DbType {
  if (val === 'pg' || val === 'postgres' || val === 'postgresql') return 'pg';
  return 'mysql';
}

export function getProfilesFilePath(): string {
  return process.env.MYSQL_PROFILES_FILE || process.env.DB_PROFILES_FILE || join(homedir(), '.mcp-mysql', 'profiles.yml');
}

export function loadProfiles(): ProfilesFile | null {
  const path = getProfilesFilePath();
  if (!existsSync(path)) return null;

  const raw = readFileSync(path, 'utf8');
  const parsed = parseYaml(raw) as ProfilesFile;

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Invalid profiles file at ${path}: not an object`);
  }
  if (!parsed.profiles || typeof parsed.profiles !== 'object') {
    throw new Error(`Invalid profiles file at ${path}: missing "profiles" map`);
  }
  if (!parsed.default || typeof parsed.default !== 'string') {
    throw new Error(`Invalid profiles file at ${path}: missing "default" profile name`);
  }
  if (!parsed.profiles[parsed.default]) {
    throw new Error(`Default profile "${parsed.default}" not found in profiles map`);
  }
  for (const [name, p] of Object.entries(parsed.profiles)) {
    if (!p.host || !p.user || p.password === undefined) {
      throw new Error(`Profile "${name}" missing required field: host/user/password`);
    }
  }
  return parsed;
}

export function resolveConfig(profile: ProfileConfig): DbConfig {
  const type = profile.type ?? DEFAULTS.type;
  const defaultPort = type === 'pg' ? DEFAULTS.pgPort : DEFAULTS.mysqlPort;
  return {
    type,
    host: profile.host,
    port: profile.port ?? defaultPort,
    user: profile.user,
    password: profile.password,
    database: profile.database,
    readonly: profile.readonly ?? DEFAULTS.readonly,
    allowDdl: profile.allowDdl ?? DEFAULTS.allowDdl,
    maxRows: profile.maxRows ?? DEFAULTS.maxRows,
    queryTimeout: profile.queryTimeout ?? DEFAULTS.queryTimeout,
    poolSize: profile.poolSize ?? DEFAULTS.poolSize,
  };
}

function detectTypeFromEnv(): DbType {
  const hasPg = !!(process.env.PG_HOST || process.env.PG_DSN || process.env.PG_USER);
  const hasMysql = !!(process.env.MYSQL_HOST || process.env.MYSQL_DSN || process.env.MYSQL_USER);
  if (hasPg && !hasMysql) return 'pg';
  return parseDbType(process.env.DB_TYPE);
}

export function loadConfig(): DbConfig {
  const env = process.env;
  const type = detectTypeFromEnv();

  if (type === 'pg') {
    return loadPgConfig(env);
  }
  return loadMysqlConfig(env);
}

function loadMysqlConfig(env: typeof process.env): DbConfig {
  const dsn = env.MYSQL_DSN;

  if (dsn) {
    const url = new URL(dsn);
    return {
      type: 'mysql',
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
    throw new Error('Missing MySQL credentials: set MYSQL_USER and MYSQL_PASSWORD (or MYSQL_DSN), or create ~/.mcp-mysql/profiles.yml');
  }

  return {
    type: 'mysql',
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

function loadPgConfig(env: typeof process.env): DbConfig {
  const dsn = env.PG_DSN;

  if (dsn) {
    const url = new URL(dsn);
    return {
      type: 'pg',
      host: url.hostname || '127.0.0.1',
      port: url.port ? Number.parseInt(url.port, 10) : 5432,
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

  const host = env.PG_HOST || '127.0.0.1';
  const port = parseInt_(env.PG_PORT, 5432);
  const user = env.PG_USER;
  const password = env.PG_PASSWORD;

  if (!user || !password) {
    throw new Error('Missing PostgreSQL credentials: set PG_USER and PG_PASSWORD (or PG_DSN), or create ~/.mcp-mysql/profiles.yml');
  }

  return {
    type: 'pg',
    host,
    port,
    user,
    password,
    database: env.PG_DATABASE || undefined,
    readonly: parseBool(env.READONLY, true),
    allowDdl: parseBool(env.ALLOW_DDL, false),
    maxRows: parseInt_(env.MAX_ROWS, 1000),
    queryTimeout: parseInt_(env.QUERY_TIMEOUT, 30000),
    poolSize: parseInt_(env.POOL_SIZE, 5),
  };
}