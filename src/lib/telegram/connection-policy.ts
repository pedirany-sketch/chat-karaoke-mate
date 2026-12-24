export function preferredToken(saved: string | null, environment: string | null) {
  return saved || environment || null;
}

export function workerCanServe(assigned: string | null, workerId: string) {
  return !assigned || assigned === workerId;
}

export function webhookMatches(actual: string, expected: string) {
  return actual === expected;
}

export function tokenMatchesBot(botId: string, username?: string) {
  return botId !== "pedi-music" || username?.toLowerCase() === "pedimusic_bot";
}