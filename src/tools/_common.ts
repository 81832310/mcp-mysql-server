import type { MysqlConfig } from '../config.js';
import type { Pool } from 'mysql2/promise';
import { getOrCreatePool } from '../connection.js';
import { getConfigByName, getCurrentConfig, getCurrentName } from '../registry.js';

export interface ResolvedConn {
  name: string;
  config: MysqlConfig;
  pool: Pool;
}

export function resolveConn(profile?: string): ResolvedConn {
  if (profile) {
    const config = getConfigByName(profile);
    if (!config) {
      throw new Error(`Profile "${profile}" not found. Use list_profiles to see available profiles.`);
    }
    return { name: profile, config, pool: getOrCreatePool(profile, config) };
  }
  const name = getCurrentName();
  const config = getCurrentConfig();
  return { name, config, pool: getOrCreatePool(name, config) };
}
