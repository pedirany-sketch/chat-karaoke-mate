/** Public Auth-only configuration. Never use this client for the existing Cloud data. */
export const EXTERNAL_AUTH_URL = "https://qudpmashmavzbodgszjq.supabase.co";
// Public publishable key, not a privileged credential.
export const EXTERNAL_AUTH_PUBLISHABLE_KEY = "sb_publishable_YNwPGB3YI19x3pMheX6qog_-ANeepNK";
export type WebRole = "owner" | "admin" | "user";
export type WebIdentity = { userId: string; role: WebRole };

export function authConfig(url?: string, key?: string) {
  const resolvedUrl = url || EXTERNAL_AUTH_URL;
  const resolvedKey = key || EXTERNAL_AUTH_PUBLISHABLE_KEY;
  if (resolvedUrl !== EXTERNAL_AUTH_URL || resolvedKey !== EXTERNAL_AUTH_PUBLISHABLE_KEY) {
    throw new Error("External Auth configuration does not match the approved project");
  }
  return { url: resolvedUrl, key: resolvedKey };
}