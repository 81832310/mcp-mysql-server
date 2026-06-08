import { URL } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';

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

export interface ProfileConfig {
  host: string;
  port?: number;
  user: string;
  password: string;
  database?: string;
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
  port: 3306,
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

export function getProfilesFilePath(): string {
  return process.env.MYSQL_PROFILES_FILE || join(homedir(), '.mcp-mysql', 'profiles.yml');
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

export function resolveConfig(profile: ProfileConfig): MysqlConfig {
  return {
    host: profile.host,
    port: profile.port ?? DEFAULTS.port,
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
    throw new Error('Missing MySQL credentials: set MYSQL_USER and MYSQL_PASSWORD (or MYSQL_DSN), or create ~/.mcp-mysql/profiles.yml');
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
