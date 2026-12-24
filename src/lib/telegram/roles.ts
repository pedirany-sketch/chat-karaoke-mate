// Role hierarchy and permission matrix — ported from BotGuardian Pro (permissions/checker.py)
// and tightened per project spec: normal members only get the game.

export const ROLES = [
  "BOT_OWNER",
  "CO_OWNER",
  "GROUP_OWNER",
  "SUPER_ADMIN",
  "ADMIN",
  "MODERATOR",
  "VIP",
  "MEMBER",
  "MUTED",
  "RESTRICTED",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LEVEL: Record<Role, number> = {
  BOT_OWNER: 100,
  CO_OWNER: 90,
  GROUP_OWNER: 80,
  SUPER_ADMIN: 70,
  ADMIN: 60,
  MODERATOR: 50,
  VIP: 40,
  MEMBER: 20,
  MUTED: 0,
  RESTRICTED: -1,
};

export const ROLE_LABEL_FA: Record<Role, string> = {
  BOT_OWNER: "مالک ربات",
  CO_OWNER: "هم‌مالک ربات",
  GROUP_OWNER: "مدیر گروه",
  SUPER_ADMIN: "ادمین ارشد",
  ADMIN: "ادمین",
  MODERATOR: "ناظر",
  VIP: "کاربر ویژه",
  MEMBER: "ممبر",
  MUTED: "بی‌صدا",
  RESTRICTED: "محدود",
};

/**
 * Permission keys used across handlers.
 * - game        : play the Atari plane game (everyone, including plain members)
 * - media:*     : media player engine
 * - mod:*       : moderation actions
 * - security    : anti-spam / locks configuration
 * - manage_admins / settings / owner
 */
export type Permission =
  | "all"
  | "game"
  | "media.request"
  | "media.control"
  | "media.admin"
  | "media.vc"
  | "mod.warn"
  | "mod.mute"
  | "mod.kick"
  | "mod.ban"
  | "mod.purge"
  | "security"
  | "locks"
  | "settings"
  | "stats"
  | "manage_admins"
  | "manage_group_owner"
  | "owner";

const P = {
  member: ["game"] as Permission[],
  vip: ["game"] as Permission[],
  moderator: ["game", "mod.warn", "mod.mute", "mod.kick", "mod.purge", "stats"] as Permission[],
  admin: [
    "game",
    "media.request",
    "media.control",
    "media.vc",
    "mod.warn",
    "mod.mute",
    "mod.kick",
    "mod.ban",
    "mod.purge",
    "stats",
    "security",
  ] as Permission[],
  superAdmin: [
    "game",
    "media.request",
    "media.control",
    "media.admin",
    "media.vc",
    "mod.warn",
    "mod.mute",
    "mod.kick",
    "mod.ban",
    "mod.purge",
    "stats",
    "security",
    "locks",
    "settings",
    "manage_admins",
  ] as Permission[],
};

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  BOT_OWNER: ["all"],
  CO_OWNER: ["all"],
  GROUP_OWNER: [...P.superAdmin, "manage_group_owner"],
  SUPER_ADMIN: P.superAdmin,
  ADMIN: P.admin,
  MODERATOR: P.moderator,
  VIP: P.vip,
  MEMBER: P.member,
  MUTED: [],
  RESTRICTED: [],
};

export function normalizeRole(role?: string | null): Role {
  const upper = (role ?? "MEMBER").toUpperCase() as Role;
  return ROLES.includes(upper) ? upper : "MEMBER";
}

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[normalizeRole(role)];
  if (perms.includes("all")) return true;
  return perms.includes(permission);
}

export function levelOf(role?: string | null): number {
  return ROLE_LEVEL[normalizeRole(role)];
}

/** An actor may only act on a target with a strictly lower level. */
export function outranks(actor?: string | null, target?: string | null): boolean {
  return levelOf(actor) > levelOf(target);
}

/** Roles a given actor is allowed to assign. */
export function assignableRoles(actor?: string | null): Role[] {
  const level = levelOf(actor);
  return ROLES.filter((r) => ROLE_LEVEL[r] < level && ROLE_LEVEL[r] >= 0);
}