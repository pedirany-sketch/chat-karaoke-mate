export const ASSISTANT_INVITE_SECONDS = 3600;

export function reusableInvitation(at: string | null, pending: boolean, force: boolean, now = Date.now()) {
  if (force || !pending || !at) return false;
  const age = now - Date.parse(at);
  return Number.isFinite(age) && age >= 0 && age < ASSISTANT_INVITE_SECONDS * 1000;
}

export function assistantIsMember(status: string) {
  return ["member", "administrator", "creator"].includes(status);
}