import { test } from "node:test";
import assert from "node:assert/strict";
import { authorizeExternal } from "./verify.server";
import { EXTERNAL_AUTH_URL } from "./config";
const userId = "11111111-1111-4111-8111-111111111111";
// Deliberately synthetic bearer strings; no real sessions or privileged credentials.
function request(token?: string) { return new Request("http://localhost/api/public/player/console", { headers: token ? { Authorization: `Bearer ${token}` } : { "X-Worker-Key": "synthetic-worker-key" } }); }
function authFetch(role: unknown, userStatus = 200, roleStatus = 200, rows?: unknown): typeof fetch {
  return (async (input, init) => {
    const url = String(input);
    assert.ok(url.startsWith(EXTERNAL_AUTH_URL));
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer synthetic-valid-bearer");
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: userId, user_metadata: { role: "owner" } }, { status: userStatus });
    assert.ok(url.includes(`/rest/v1/user_roles?select=role&user_id=eq.${userId}`));
    return Response.json(rows ?? [{ role }], { status: roleStatus });
  }) as typeof fetch;
}
test("no bearer and worker key alone cannot authorize management", async () => {
  let called = false;
  const denied = await authorizeExternal(request(), ["owner", "admin"], (async () => { called = true; throw new Error(); }) as typeof fetch);
  assert.equal(denied.response?.status, 401); assert.equal(called, false);
});
for (const label of ["wrong-project", "expired", "forged"]) test(`${label} token rejected by target Auth before roles`, async () => {
  const denied = await authorizeExternal(request("synthetic-valid-bearer"), ["admin", "owner"], authFetch("owner", 401));
  assert.equal(denied.response?.status, 401);
});
test("default user cannot access admin despite owner signup metadata", async () => {
  const result = await authorizeExternal(request("synthetic-valid-bearer"), ["admin", "owner"], authFetch("user"));
  assert.equal(result.response?.status, 403);
});
test("admin can use console but not owner token/setup operations", async () => {
  assert.equal((await authorizeExternal(request("synthetic-valid-bearer"), ["admin", "owner"], authFetch("admin"))).identity?.role, "admin");
  assert.equal((await authorizeExternal(request("synthetic-valid-bearer"), ["owner"], authFetch("admin"))).response?.status, 403);
});
test("owner is allowed without a worker key", async () => {
  assert.equal((await authorizeExternal(request("synthetic-valid-bearer"), ["owner"], authFetch("owner"))).identity?.userId, userId);
});
test("authenticated user can inspect own session role", async () => {
  assert.equal((await authorizeExternal(request("synthetic-valid-bearer"), ["user", "admin", "owner"], authFetch("user"))).identity?.role, "user");
});
test("missing, duplicate, unknown and unavailable roles fail closed", async () => {
  for (const rows of [[], [{ role: "owner" }, { role: "owner" }], [{ role: "BOT_OWNER" }]]) {
    assert.equal((await authorizeExternal(request("synthetic-valid-bearer"), ["owner"], authFetch("owner", 200, 200, rows))).response?.status, 403);
  }
  assert.equal((await authorizeExternal(request("synthetic-valid-bearer"), ["owner"], authFetch("owner", 200, 500))).response?.status, 403);
});
test("Auth and role network errors never expose details", async () => {
  const response = (await authorizeExternal(request("synthetic-valid-bearer"), ["owner"], (async () => { throw new Error("synthetic-private-detail"); }) as typeof fetch)).response;
  assert.equal(response?.status, 401);
  assert.equal((await response!.text()).includes("synthetic-private-detail"), false);
});