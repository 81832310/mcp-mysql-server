import { z } from 'zod';
import {
  listProfileSummaries,
  setCurrentProfile,
  getCurrentName,
  getConfigByName,
  getProfilesFilePathInfo,
} from '../registry.js';
import { getOrCreatePool, dbQuery } from '../connection.js';

// --- list_profiles ---

export async function listProfiles() {
  return {
    profilesFile: getProfilesFilePathInfo(),
    profiles: listProfileSummaries(),
  };
}

// --- use_profile ---

export const useProfileSchema = z.object({
  name: z.string().describe('Profile name to switch to (must exist in profiles.yml)'),
});

export type UseProfileInput = z.infer<typeof useProfileSchema>;

export async function useProfile(input: UseProfileInput) {
  const config = getConfigByName(input.name);
  if (!config) {
    throw new Error(`Profile "${input.name}" not found. Use list_profiles to see available profiles.`);
  }

  // Connectivity check before switching
  const pool = getOrCreatePool(input.name, config);
  try {
    await dbQuery(pool, config.type, 'SELECT 1');
  } catch (err: any) {
    throw new Error(`Failed to connect with profile "${input.name}": ${err.message}`);
  }

  setCurrentProfile(input.name);

  return {
    name: input.name,
    type: config.type,
    host: config.host,
    port: config.port,
    user: config.user,
    database: config.database,
    readonly: config.readonly,
    message: `Switched to profile "${input.name}"`,
  };
}

// --- current_profile ---

export async function currentProfile() {
  const name = getCurrentName();
  const config = getConfigByName(name)!;
  return {
    name,
    type: config.type,
    host: config.host,
    port: config.port,
    user: config.user,
    database: config.database,
    readonly: config.readonly,
  };
}