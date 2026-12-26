# Current tasks
- [x] Owner confirmed an actual Telegram /sync response.
- [x] Correct destination-token priority, ignore stale legacy music token, and show token connection table.
- [x] Isolate multi-group playback and dedicated worker assignment; browser verified unrelated workers cannot report or receive the group's jobs.
- [x] Correct Railway deployment guidance and add recent-poll healthcheck and independent group dispatch.
- [x] Verify browser controls; 12 TypeScript and 8 Python tests passed.
- [ ] Register new @Pedimusic_bot token in /setup (waiting for owner to enter it privately).
- [ ] Deploy voice worker on Railway and verify audio (requires owner's Railway service and authorized session; no Railway connector is available).
- [ ] Publish latest changes before registering new production webhook.
- [ ] Git sync requires owner connection in Project settings → Git.
- [ ] Live assistant audio requires an online authorized voice worker.

## External Auth-only implementation
- [ ] Separate target Auth client, verified role lookup, and protected pages/APIs.
- [ ] Verify authentication boundaries, existing machine flows, and browser behavior.
- [ ] Document configuration and trusted owner bootstrap; no publication requested.