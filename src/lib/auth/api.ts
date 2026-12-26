import { externalAuth } from "./client";
import type { WebIdentity } from "./config";

export type ApiResult = { ok?: boolean; error?: string };
type ManagementPath = "/api/public/player/console" | "/api/public/telegram/tokens" | "/api/public/telegram/setup";
const controllers = new Set<AbortController>();
export function cancelManagementRequests() {
  for (const controller of controllers) controller.abort();
  controllers.clear();
}

async function authHeaders() {
  let accessToken: string | undefined;
  try { accessToken = (await externalAuth().auth.getSession()).data.session?.access_token; } catch { /* Telegram cookie remains usable. */ }
  return {
    "Content-Type": "application/json",
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}

export async function authenticatedApi<T extends ApiResult>(path: ManagementPath, payload: Record<string, unknown>): Promise<T> {
  const controller = new AbortController();
  controllers.add(controller);
  try {
    const headers = await authHeaders();
    let response = await fetch(path, {
      method: "POST", headers, credentials: "include",
      body: JSON.stringify(payload), signal: controller.signal, cache: "no-store",
    });
    // A stale Supabase token must not mask a valid Telegram owner cookie.
    if ((response.status === 401 || response.status === 403) && "Authorization" in headers) {
      response = await fetch(path, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify(payload), signal: controller.signal, cache: "no-store",
      });
    }
    if (response.status === 401 || response.status === 403) {
      window.dispatchEvent(new Event("external-auth-access-changed"));
      return { ok: false, error: response.status === 401 ? "Sign in required or session expired" : "You do not have permission for this operation" } as T;
    }
    if (!response.ok) return { ok: false, error: "The operation could not be completed" } as T;
    return await response.json() as T;
  } catch { return { ok: false, error: "The operation could not be completed" } as T; }
  finally { controllers.delete(controller); }
}

export async function currentIdentity(): Promise<{ identity?: WebIdentity; status: number }> {
  try {
    let accessToken: string | undefined;
    try { accessToken = (await externalAuth().auth.getSession()).data.session?.access_token; } catch { /* Continue with the Telegram HttpOnly cookie. */ }

    const requestIdentity = async (token?: string) => fetch("/api/public/auth/session", {
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      credentials: "include", cache: "no-store",
    });

    let response = await requestIdentity(accessToken);
    // A legacy/stale Supabase identity must not shadow the signed Telegram owner cookie.
    if ((response.status === 401 || response.status === 403) && accessToken) {
      response = await requestIdentity();
    }
    if (!response.ok) return { status: response.status };
    const identity = await response.json() as WebIdentity;
    if (!identity.userId || !["owner", "admin", "user"].includes(identity.role)) return { status: 403 };
    return { identity, status: 200 };
  } catch { return { status: 401 }; }
}
