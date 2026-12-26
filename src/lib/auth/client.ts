import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authConfig } from "./config";

let client: SupabaseClient | undefined;
/** Lazy browser client, independent of generated Cloud clients and preview Auth. */
export function externalAuth() {
  if (!client) {
    const { url, key } = authConfig(import.meta.env['VITE_EXTERNAL_SUPABASE_URL'], import.meta.env['VITE_EXTERNAL_SUPABASE_PUBLISHABLE_KEY']);
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "voice-party-external-auth" },
    });
  }
  return client;
}

export function clearLegacyManagementKeys() {
  if (typeof window === "undefined") return;
  for (const storageName of ["localStorage", "sessionStorage"] as const) {
    try {
      for (const key of ["pedi_admin_key", "pedi_worker_key", "worker_key", "workerKey"]) window[storageName].removeItem(key);
    } catch { /* Storage can be blocked; never fall back to persisting a worker key. */ }
  }
}