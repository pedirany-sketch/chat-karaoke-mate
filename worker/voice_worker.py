"""
Pedi Music — Voice Chat streamer (PyTgCalls + yt-dlp).

This process is the ONLY component that can actually join a Telegram voice
chat and push audio into it: the Bot API cannot do that, so this runs as a
Telegram *user session* (userbot) next to the bot.

It polls the app's worker API for jobs, tries public domestic catalogs first,
falls back to YouTube through yt-dlp when needed, streams with ffmpeg +
PyTgCalls and reports progress back.

    PLAYER_API   https://<your-app>/api/public/player/worker
    WORKER_KEY   value of /workerkey in the bot's private chat
    API_ID/API_HASH   from https://my.telegram.org
    SESSION_STRING    Pyrogram string session of the streaming account
    WORKER_ID         optional stable id (defaults to hostname) — used for the
                      distributed stream lease so two workers never fight

Run:  python voice_worker.py     (or: docker compose up -d)
"""

import asyncio
import os
import socket
import sys
import time
from urllib.parse import urlsplit

from worker_runtime import GroupLockRegistry, WorkerHealth, dispatch_groups
from proxy_config import parse_proxy_url, redact_proxy_credentials

import httpx
from music_search import RadioJavanProvider, is_direct_audio, resolve_search_query
from pyrogram import Client
from pytgcalls import PyTgCalls
from pytgcalls.types import MediaStream, AudioQuality

try:
    from pytgcalls.types import GroupCallConfig  # py-tgcalls >= 2.1
except Exception:  # pragma: no cover - older versions
    GroupCallConfig = None

try:
    from yt_dlp import YoutubeDL
except Exception:  # pragma: no cover
    YoutubeDL = None

def _required_env(name, *aliases):
    for candidate in (name, *aliases):
        value = os.environ.get(candidate, "").strip()
        if value:
            return value
    raise SystemExit(f"Missing required worker variable: {name}")


PLAYER_API = _required_env("PLAYER_API").rstrip("/")
parsed_player_api = urlsplit(PLAYER_API)
if parsed_player_api.scheme != "https" and parsed_player_api.hostname not in {"localhost", "127.0.0.1"}:
    raise SystemExit("PLAYER_API must use HTTPS outside localhost")
WORKER_KEY = _required_env("WORKER_KEY")
try:
    API_ID = int(_required_env("API_ID", "TG_API_ID"))
except ValueError as exc:
    raise SystemExit("API_ID must be a positive integer") from exc
if API_ID <= 0:
    raise SystemExit("API_ID must be a positive integer")
API_HASH = _required_env("API_HASH", "TG_API_HASH")
SESSION_STRING = _required_env("SESSION_STRING", "TG_SESSION_STRING")
try:
    POLL_SECONDS = float(os.environ.get("POLL_SECONDS", "3"))
except ValueError as exc:
    raise SystemExit("POLL_SECONDS must be numeric") from exc
if not 1 <= POLL_SECONDS <= 30:
    raise SystemExit("POLL_SECONDS must be between 1 and 30 seconds")
WORKER_ID = os.environ.get("WORKER_ID") or socket.gethostname()
PROXY_URL = os.environ.get("PROXY_URL", "").strip() or None
TELEGRAM_PROXY_URL = os.environ.get("TELEGRAM_PROXY_URL", "").strip() or None
TELEGRAM_PROXY = parse_proxy_url(TELEGRAM_PROXY_URL, telegram=True)
DOWNLOAD_CONCURRENCY = max(1, min(8, int(os.environ.get("DOWNLOAD_CONCURRENCY", "2"))))
download_slots = asyncio.Semaphore(DOWNLOAD_CONCURRENCY)
group_locks = GroupLockRegistry()

HEADERS = {"X-Worker-Key": WORKER_KEY, "X-Worker-Id": WORKER_ID}

app = Client(
    "pedi-voice",
    api_id=API_ID,
    api_hash=API_HASH,
    session_string=SESSION_STRING,
    proxy=TELEGRAM_PROXY,
)
calls = PyTgCalls(app)

# chat_id -> {"track": int, "started": float}
active: dict[int, dict] = {}
# track_id -> resolved direct media url (yt-dlp results are short-lived but reusable)
resolved_cache: dict[str, tuple[float, str]] = {}

YDL_OPTS = {
    "format": "bestaudio/best",
    "quiet": True,
    "no_warnings": True,
    "noplaylist": True,
    "skip_download": True,
    "default_search": "ytsearch1",
    "geo_bypass": True,
    "source_address": "0.0.0.0",
    # YouTube blocks the default web client from datacenter IPs ("Sign in to
    # confirm you're not a bot"); the android client still resolves fine.
    "extractor_args": {"youtube": {"player_client": ["android", "ios", "web"]}},
    **({"proxy": PROXY_URL} if PROXY_URL else {}),
}


DOMESTIC_SEARCH_ENABLED = os.environ.get("DOMESTIC_SEARCH_ENABLED", "true").lower() not in (
    "0",
    "false",
    "off",
    "no",
)
domestic_provider = (
    RadioJavanProvider(
        timeout=float(os.environ.get("DOMESTIC_SEARCH_TIMEOUT", "7")),
        proxy=PROXY_URL,
    )
    if DOMESTIC_SEARCH_ENABLED
    else None
)


def _ytdlp_resolve(query: str) -> str | None:
    """Return a direct media URL for a page link or a plain search phrase."""
    if YoutubeDL is None:
        print("[ytdlp] yt-dlp is not installed — run pip install -r requirements.txt", file=sys.stderr)
        return None
    try:
        with YoutubeDL(YDL_OPTS) as ydl:
            info = ydl.extract_info(query, download=False)
        if info and info.get("entries"):
            info = info["entries"][0]
        if not info:
            return None
        if info.get("url"):
            return info["url"]
        for fmt in reversed(info.get("formats") or []):
            if fmt.get("acodec") not in (None, "none") and fmt.get("url"):
                return fmt["url"]
    except Exception as exc:
        print(f"[ytdlp] resolution failed: {redact_proxy_credentials(exc)}", file=sys.stderr)
    return None


def _search_resolve(query: str) -> str | None:
    return resolve_search_query(
        query,
        domestic_provider.search if domestic_provider else None,
        _ytdlp_resolve,
        lambda term: _ytdlp_resolve(f"ytsearch1:{term}"),
    )


async def resolve_media_url(track: dict) -> str | None:
    """Keep direct links; search domestic catalogs first, then YouTube."""
    key = str(track.get("id") or track.get("title"))
    cached = resolved_cache.get(key)
    if cached and time.time() - cached[0] < 1800:
        return cached[1]

    url = track.get("source_url") or track.get("stream_url")
    if url and is_direct_audio(url):
        return url

    query = url or track.get("query") or track.get("title")
    if not query:
        return None
    loop = asyncio.get_running_loop()
    resolver = _ytdlp_resolve if url else _search_resolve
    async with download_slots:
        direct = await loop.run_in_executor(None, resolver, query)
    if direct:
        resolved_cache[key] = (time.time(), direct)
        return direct
    # last resort: whatever the app gave us (e.g. an iTunes preview / file URL)
    return url


async def handle_join_jobs(jobs: list, client: httpx.AsyncClient):
    """Enter groups the panel added: join by invite link, then tell the app who we are."""
    me_id = (await app.get_me()).id
    for job in jobs:
        chat_id = job.get("chat_id")
        link = job.get("invite_link")
        if chat_id is None:
            continue
        joined = False
        try:
            if link:
                await app.join_chat(link)
            else:
                await app.join_chat(chat_id)
            joined = True
        except Exception as exc:
            text = str(exc)
            # already inside the group -> nothing to do, still report ourselves
            joined = "USER_ALREADY_PARTICIPANT" in text.upper() or "already" in text.lower()
            if not joined:
                print(f"[join] {chat_id}: {redact_proxy_credentials(exc)}", file=sys.stderr)
                await report(client, chat_id, "join_error", message=f"join failed: {redact_proxy_credentials(text)[:300]}", action_id=job.get("id"))
                continue
        if joined:
            print(f"[join] assistant is in {chat_id}")
            await report(
                client, chat_id, "joined", assistant_id=me_id, action_id=job.get("id")
            )


async def report(client: httpx.AsyncClient, chat_id: int, event: str, **extra):
    try:
        response = await client.post(
            PLAYER_API,
            headers=HEADERS,
            json={"chat_id": chat_id, "event": event, "worker_id": WORKER_ID, **extra},
        )
        response.raise_for_status()
    except Exception as exc:  # network hiccup must never kill the loop
        print(f"[report] {event} failed: {redact_proxy_credentials(exc)}", file=sys.stderr)


def call_config():
    # auto_start=True makes the assistant open the group call when nobody
    # started one yet, instead of failing with "no active group call".
    if GroupCallConfig is None:
        return None
    try:
        return GroupCallConfig(auto_start=True)
    except Exception:
        return None


async def apply(job: dict, client: httpx.AsyncClient):
    chat_id = job["chat_id"]
    action = job["action"]
    track = job.get("track") or {}
    track_id = track.get("id")

    if action in ("idle", "stopped"):
        if chat_id in active:
            try:
                await calls.leave_call(chat_id)
            except Exception:
                pass
            active.pop(chat_id, None)
        return

    if action == "paused":
        if chat_id in active:
            try:
                await calls.pause(chat_id)
            except Exception:
                pass
        return

    if action in ("playing", "buffering"):
        current = active.get(chat_id)
        if current and current["track"] == track_id:
            try:
                await calls.resume(chat_id)
            except Exception:
                pass
            await report(
                client, chat_id, "progress", position_sec=int(time.time() - current["started"])
            )
            return

        if not track:
            return
        url = await resolve_media_url(track)
        if not url:
            await report(client, chat_id, "error", message="could not resolve a playable url")
            return

        ffmpeg_params = job.get("audio_filter") or None
        media = MediaStream(
            url,
            audio_parameters=AudioQuality.HIGH,
            video_flags=MediaStream.Flags.IGNORE,
            ffmpeg_parameters=f"-af {ffmpeg_params}" if ffmpeg_params else None,
        )

        try:
            config = call_config()
            if config is not None:
                await calls.play(chat_id, media, config=config)
            else:
                await calls.play(chat_id, media)
            volume = int(job.get("volume") or 60)
            try:
                await calls.change_volume_call(chat_id, max(1, min(200, volume)))
            except Exception:
                pass
            active[chat_id] = {"track": track_id, "started": time.time()}
            await report(client, chat_id, "progress", position_sec=0, track_id=track_id)
        except Exception as exc:
            await report(client, chat_id, "error", message=redact_proxy_credentials(exc)[:400])


@calls.on_update()
async def on_update(_, update):  # stream ended -> ask the app for the next track
    chat_id = getattr(update, "chat_id", None)
    if chat_id is None:
        return
    if "StreamEnded" in type(update).__name__:
        async with group_locks.for_chat(chat_id):
            async with httpx.AsyncClient(timeout=20) as client:
                active.pop(chat_id, None)
                await report(client, chat_id, "finished")


async def main():
    health = WorkerHealth()
    health.start(int(os.environ.get("PORT", "8080")))
    # /health is liveness; /ready reports whether the app poll has succeeded.
    await app.start()
    await calls.start()
    me = await app.get_me()
    print(f"[voice] streaming as {me.first_name} (@{me.username}) id={WORKER_ID} -> {PLAYER_API}")
    if YoutubeDL is None:
        print("[voice] WARNING: yt-dlp missing, only direct audio links will play", file=sys.stderr)

    async with httpx.AsyncClient(timeout=60) as client:
        while True:
            try:
                res = await client.get(
                    PLAYER_API, headers=HEADERS, params={"worker_id": WORKER_ID}
                )
                res.raise_for_status()
                payload = res.json()
                health.record_poll()
                # Join and playback for the same chat stay ordered; different
                # chats run independently with bounded concurrency.
                batches = {}
                for join in payload.get("join_jobs", []):
                    batches.setdefault(join["chat_id"], {"joins": [], "job": None})["joins"].append(join)
                for job in payload.get("jobs", []):
                    batches.setdefault(job["chat_id"], {"joins": [], "job": None})["job"] = job
                async def handle_group(batch):
                    chat_id = (
                        batch["job"]["chat_id"] if batch["job"]
                        else batch["joins"][0]["chat_id"]
                    )
                    async with group_locks.for_chat(chat_id):
                        await handle_join_jobs(batch["joins"], client)
                        if batch["job"]:
                            await apply(batch["job"], client)
                            await report(client, chat_id, "heartbeat")
                outcomes = await dispatch_groups(list(batches.values()), handle_group)
                for outcome in outcomes:
                    if isinstance(outcome, Exception):
                        print(f"[group] {outcome}", file=sys.stderr)
            except Exception as exc:
                print(f"[loop] {redact_proxy_credentials(exc)}", file=sys.stderr)
            await asyncio.sleep(POLL_SECONDS)


if __name__ == "__main__":
    asyncio.run(main())