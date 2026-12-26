# Pedi Voice Worker (PyTgCalls)

Telegram's **Bot API cannot join or stream into a voice chat**. The only working
way is a Telegram *user session* (userbot) running PyTgCalls + ffmpeg on a
machine you control. The web app (Cloudflare Workers) cannot host that process —
so this folder is deployed separately on a small VPS.

Everything else is automatic: once this worker is running it picks up jobs from
the app by itself, joins the voice chat, applies the equalizer/bass/speed filter
chosen in the bot panel, and reports progress + track-ends back so the queue
advances on its own.

## Setup (3 steps)

1. Copy this folder onto a VPS (1 vCPU / 1 GB is enough).
2. Get credentials:
   - `WORKER_KEY` — send `/workerkey` to the bot in a private chat (bot owner only).
   - `API_ID` / `API_HASH` — from https://my.telegram.org.
   - `SESSION_STRING` — `API_ID=.. API_HASH=.. python session_string.py` (use a
     spare account; it must be a member of the groups it should stream in).
3. Run:

```bash
cp .env.example .env && nano .env     # fill the four values
bash install.sh                        # venv + systemd, starts on boot
# or:
docker compose up -d --build
```

Check it: `systemctl status pedi-voice` (or `docker compose logs -f`). In
Telegram the player panel switches from “Streamer offline” to live playback.

## Railway

1. Railway → New Project → Deploy from GitHub repo → this repository.
2. Service → Settings → **Root Directory** = `/worker`. The Dockerfile is
   automatically detected. Set start command `python -u voice_worker.py`,
   restart policy **Always**, healthcheck path `/health` (timeout 120 seconds).
   Do not rely on `railway.json` for new services: Railway has deprecated Config
   as Code; existing legacy services stop reading it on 2027-01-01.
   For legacy services only, set Config File Path explicitly to `/worker/railway.json`
   (this path is relative to the repository, not the Root Directory).
   Reference: https://docs.railway.com/builds/build-configuration and
   https://docs.railway.com/infrastructure-as-code
3. Service → Variables: `PLAYER_API`, `WORKER_KEY`, `API_ID`, `API_HASH`,
   `SESSION_STRING` (same values as `.env.example`). `TG_API_ID`, `TG_API_HASH`
   and `TG_SESSION_STRING` are also accepted aliases, but Lovable secrets are
   not copied to Railway automatically. Enter them privately in Railway.
   The worker cannot start without WORKER_KEY, API_ID, API_HASH and
   SESSION_STRING; it reports missing variable names without printing values.
4. Set a stable unique `WORKER_ID`, such as `music-shared` (not a secret).
   Use one replica per authorized user session. For a dedicated worker create
   another service with a separate authorized assistant account and worker ID.
5. In `/admin` select a group, leave its worker assignment blank for shared
   service, or enter the exact dedicated `WORKER_ID`. `/health` is a liveness
   check (HTTP 200 while the process runs); `/ready` becomes 200 only after a
   successful app poll. Neither endpoint proves audible audio.
6. If deployment fails, check Railway build/runtime logs. No Railway account or
   logs are available to the Lovable agent unless you provide an accessible connection.

## What runs where

| Piece | Where | Status |
| --- | --- | --- |
| Bot commands, panels, queue, security, game | Lovable app (this repo) | live |
| Voice-chat streaming (PyTgCalls) | this worker, on your VPS | needs the VPS above |

Without the worker the bot falls back to sending the audio file into the chat.

## Domestic-first / YouTube-fallback search

The worker resolves tracks in this order:

* a direct audio link (`.mp3`, `.m4a`, …) is streamed as-is;
* plain text (`/play shadmehr afsaneh`) first tries Radio Javan's public catalog;
* if that catalog is unavailable, returns no match, or its page has no playable
  audio, the same phrase automatically falls back to `ytsearch1:` on YouTube;
* a YouTube/SoundCloud/any supported page URL is resolved directly by `yt-dlp`.

Radio Javan search is best-effort and does not bypass access controls. Some
networks receive HTTP 403 from it; the short timeout and automatic YouTube
fallback keep playback moving. Set `DOMESTIC_SEARCH_ENABLED=false` to skip the
domestic attempt, or tune `DOMESTIC_SEARCH_TIMEOUT` (2–15 seconds).

`yt-dlp` is in `requirements.txt`; keep it updated (`pip install -U yt-dlp`) as
YouTube changes often. `ffmpeg` must be on PATH.

## Proxy configuration

- `PROXY_URL` optionally proxies Radio Javan and yt-dlp media resolution.
  Supported schemes: HTTP, HTTPS, SOCKS4 and SOCKS5.
- `TELEGRAM_PROXY_URL` optionally proxies the Pyrogram/MTProto connection.
  Supported schemes: HTTP CONNECT, SOCKS4 and SOCKS5.
- Standard `HTTPS_PROXY` / `HTTP_PROXY` variables can proxy HTTPX calls to
  `PLAYER_API`. Proxy credentials belong only in Railway Variables, never in
  GitHub, a public proxy-list file, logs or chat. Do not fetch credential-bearing
  proxy URLs from public JSON files.
- Leave proxy variables empty for direct connections. Media and Telegram
  proxies are independent; successful download does not prove MTProto access.

`DOWNLOAD_CONCURRENCY` controls simultaneous resolver jobs (default 2, max 8).
Each group has its own operation lock so command polling and stream-ended callbacks
cannot mutate the same group's playback state concurrently.

## Multiple workers

Each worker sends `X-Worker-Id` (env `WORKER_ID`, defaults to the hostname) and
the app hands a chat only to the worker holding its stream lease, so two
machines never stream into the same voice chat. Group joins and progress reports
obey the same lease; rejected workers cannot update another worker's group.
One process supports independent group queues and bounded concurrent dispatch,
so one slow search or failed group does not block the others.
Assign a dedicated `WORKER_ID` in `/admin` to keep a group on one service.
Each separate worker should have its own Telegram user session.

## Webhooks for both bots

Each bot has its own endpoint and its own secret:

- `POST /api/public/telegram/pedi-music` — token `PEDI_MUSIC_BOT_TOKEN`
- `POST /api/public/telegram/pedi` — token `PEDI_BOT_TOKEN`

Register both at once (uses the same worker key):

```bash
curl -sS -X POST https://chat-karaoke-mate.lovable.app/api/public/telegram/setup \
  -H "X-Worker-Key: $WORKER_KEY"
```