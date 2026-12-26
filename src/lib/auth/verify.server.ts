import { authConfig, type WebIdentity, type WebRole } from "./config";
import { isTrustedAppRequest, verifyTelegramSession } from "./telegram.server";

type Authorization = { identity: WebIdentity; response?: never } | { response: Response; identity?: never };
export function authDenied(status: 401 | 403) {
  return Response.json({ ok: false, error: status === 401 ? "Sign in required or session expired" : "You do not have permission for this operation" }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Accepts either the existing Supabase bearer session or a signed owner-only Telegram Mini App cookie. */
export async function authorizeExternal(request: Request, allowed: readonly WebRole[], fetcher: typeof fetch = fetch): Promise<Authorization> {
  const header = request.headers.get("Authorization") ?? "";
  const match = /^Bearer ([^\\s]+)$/i.exec(header);
  const token = match?.[1];

  if (!token) {
    const telegramSession = await verifyTelegramSession(request).catch(() => null);
    if (!telegramSession) return { response: authDenied(401) };
    if (request.method !== "GET" && !isTrustedAppRequest(request)) return { response: authDenied(403) };
    if (!allowed.includes("owner")) return { response: authDenied(403) };
    return { identity: { userId: `telegram:${telegramSession.telegramId}`, role: "owner" } };
  }
  if (token.length > 16384) return { response: authDenied(401) };

  let url: string, key: string;
  try {
    ({ url, key } = authConfig(process.env['EXTERNAL_SUPABASE_URL'], process.env['EXTERNAL_SUPABASE_PUBLISHABLE_KEY']));
  } catch { return { response: authDenied(401) }; }
  const headers = { apikey: key, Authorization: `Bearer ${token}` };
  let user: { id?: unknown };
  try {
    const result = await fetcher(`${url}/auth/v1/user`, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!result.ok) return { response: authDenied(401) };
    user = await result.json();
    if (typeof user.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)) return { response: authDenied(401) };
  } catch { return { response: authDenied(401) }; }
  try {
    const result = await fetcher(`${url}/rest/v1/user_roles?select=role&user_id=eq.${encodeURIComponent(user.id as string)}&limit=2`, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!result.ok) return { response: authDenied(403) };
    const rows: unknown = await result.json();
    if (!Array.isArray(rows) || rows.length !== 1) return { response: authDenied(403) };
    const role: unknown = rows[0]?.role;
    if (role !== "owner" && role !== "admin" && role !== "user") return { response: authDenied(403) };
    if (!allowed.includes(role)) return { response: authDenied(403) };
    return { identity: { userId: user.id as string, role } };
  } catch { return { response: authDenied(403) }; }
}
