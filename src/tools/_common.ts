import type { DbConfig } from '../config.js';
import type { DbPool } from '../connection.js';
import { getOrCreatePool } from '../connection.js';
import { getConfigByName, getCurrentConfig, getCurrentName } from '../registry.js';

export interface ResolvedConn {
  name: string;
  config: DbConfig;
  pool: DbPool;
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