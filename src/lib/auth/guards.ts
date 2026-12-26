import { redirect } from "@tanstack/react-router";
import { currentIdentity } from "./api";
import type { WebRole } from "./config";

export async function requireWebRole(roles: readonly WebRole[]) {
  const result = await currentIdentity();
  if (result.status === 401) throw redirect({ to: "/login" });
  if (!result.identity || !roles.includes(result.identity.role)) throw redirect({ to: "/access-denied" });
  return { webIdentity: result.identity };
}