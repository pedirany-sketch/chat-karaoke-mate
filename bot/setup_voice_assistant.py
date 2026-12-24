"""Create / verify the Telegram assistant account used for Voice Chat streaming.

    python bot/setup_voice_assistant.py --ensure

--ensure  : do nothing if worker/.env already has a working SESSION_STRING,
            otherwise log in interactively and write it back into worker/.env.
--force   : always re-create the session.
--check   : only report whether the stored session works.

The assistant must be a REAL user account (Bot API cannot join voice chats).
Use a spare number; the session string is a full credential — never share it.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VENDOR = ROOT / "vendor" / "pytgcalls"
if VENDOR.is_dir():
    sys.path.insert(0, str(VENDOR))

ENV_PATH = ROOT / "worker" / ".env"

try:
    from pyrogram import Client
except ImportError:  # pragma: no cover
    sys.exit("pyrogram is missing — run: bash install_botguardian_player.sh")


def read_env() -> dict[str, str]:
    env: dict[str, str] = {}
    if ENV_PATH.is_file():
        for line in ENV_PATH.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    env.update({k: v for k, v in os.environ.items() if k in ("API_ID", "API_HASH", "SESSION_STRING")})
    return env


def write_env(key: str, value: str) -> None:
    ENV_PATH.parent.mkdir(parents=True, exist_ok=True)
    text = ENV_PATH.read_text() if ENV_PATH.is_file() else ""
    if re.search(rf"^{key}=.*$", text, flags=re.M):
        text = re.sub(rf"^{key}=.*$", f"{key}={value}", text, flags=re.M)
    else:
        text = (text.rstrip("\n") + "\n" if text else "") + f"{key}={value}\n"
    ENV_PATH.write_text(text)
    ENV_PATH.chmod(0o600)


async def check(api_id: int, api_hash: str, session: str) -> str | None:
    """Return the assistant's display name when the session is valid."""
    try:
        async with Client(
            "check", api_id=api_id, api_hash=api_hash, session_string=session, in_memory=True
        ) as app:
            me = await app.get_me()
            return f"{me.first_name} (@{me.username or me.id})"
    except Exception as exc:  # invalid / revoked session
        print(f"[assistant] session unusable: {exc}", file=sys.stderr)
        return None


async def create(api_id: int, api_hash: str) -> str:
    print("\n[assistant] logging in — enter the phone number of a SPARE account\n")
    async with Client("setup", api_id=api_id, api_hash=api_hash, in_memory=True) as app:
        me = await app.get_me()
        session = await app.export_session_string()
        print(f"[assistant] signed in as {me.first_name} (@{me.username or me.id})")
        return session


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ensure", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    env = read_env()
    try:
        api_id = int(env["API_ID"])
        api_hash = env["API_HASH"]
    except (KeyError, ValueError):
        return print("Set API_ID and API_HASH in worker/.env (https://my.telegram.org)") or 1

    session = env.get("SESSION_STRING", "")
    placeholder = (not session) or session.startswith("paste-output")

    if args.check:
        who = None if placeholder else await check(api_id, api_hash, session)
        print(f"[assistant] {'OK — ' + who if who else 'no valid session'}")
        return 0 if who else 1

    if not args.force and not placeholder:
        who = await check(api_id, api_hash, session)
        if who:
            print(f"[assistant] already configured: {who}")
            return 0
        print("[assistant] stored session is dead — creating a new one")

    session = await create(api_id, api_hash)
    write_env("SESSION_STRING", session)
    print(f"[assistant] SESSION_STRING saved to {ENV_PATH}")
    print("[assistant] now add this account to your group and allow it to manage voice chats")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))