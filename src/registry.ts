import type { DbConfig } from './config.js';
import { loadProfiles, loadConfig, resolveConfig, getProfilesFilePath } from './config.js';
import { getOrCreatePool } from './connection.js';

interface Registry {
  profileNames: string[];
  configs: Map<string, DbConfig>;
  currentName: string;
}

let registry: Registry | null = null;

export interface ProfileSummary {
  name: string;
  type: string;
  host: string;
  port: number;
  user: string;
  database: string | undefined;
  readonly: boolean;
  current: boolean;
}

function buildRegistry(): Registry {
  const profilesFile = loadProfiles();

  if (profilesFile) {
    const configs = new Map<string, DbConfig>();
    for (const [name, profile] of Object.entries(profilesFile.profiles)) {
      configs.set(name, resolveConfig(profile));
    }
    const profileNames = Object.keys(profilesFile.profiles);
    return {
      profileNames,
      configs,
      currentName: profilesFile.default,
    };
  }

  // Fallback: single anonymous config from env
  const config = loadConfig();
  const configs = new Map<string, DbConfig>();
  configs.set('default', config);
  return {
    profileNames: ['default'],
    configs,
    currentName: 'default',
  };
}

export function initRegistry(): void {
  registry = buildRegistry();
  // Pre-warm the current pool
  getOrCreatePool(registry.currentName, getCurrentConfig());
}

export function getCurrentConfig(): DbConfig {
  if (!registry) throw new Error('Registry not initialized. Call initRegistry() first.');
  const config = registry.configs.get(registry.currentName);
  if (!config) throw new Error(`Current profile "${registry.currentName}" not found in configs`);
  return config;
}

export function getProfileNames(): string[] {
  if (!registry) throw new Error('Registry not initialized.');
  return [...registry.profileNames];
}

export function getCurrentName(): string {
  if (!registry) throw new Error('Registry not initialized.');
  return registry.currentName;
}

export function getConfigByName(name: string): DbConfig | undefined {
  if (!registry) throw new Error('Registry not initialized.');
  return registry.configs.get(name);
}

export function setCurrentProfile(name: string): string {
  if (!registry) throw new Error('Registry not initialized.');
  if (!registry.configs.has(name)) {
    throw new Error(`Profile "${name}" not found. Available: ${registry.profileNames.join(', ')}`);
  }
  registry.currentName = name;
  // Warm the pool
  getOrCreatePool(name, registry.configs.get(name)!);
  return name;
}

export function listProfileSummaries(): ProfileSummary[] {
  if (!registry) throw new Error('Registry not initialized.');
  return registry.profileNames.map(name => {
    const cfg = registry!.configs.get(name)!;
    return {
      name,
      type: cfg.type,
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      database: cfg.database,
      readonly: cfg.readonly,
      current: name === registry!.currentName,
    };
  });
}

export function getProfilesFilePathInfo(): string {
  return getProfilesFilePath();
}