#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# BotGuardian Player — one-command installer for the voice-chat streamer.
# Works on Termux (Android) and Debian/Ubuntu VPS.
#
#   bash install_botguardian_player.sh
#
# It installs ffmpeg + python, vendors PyTgCalls/Pyrogram into vendor/pytgcalls,
# creates worker/.env, helps you create the Voice-Chat assistant session and
# finally starts the streamer (systemd on a VPS, nohup on Termux).
# ---------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
WORKER="$ROOT/worker"
VENDOR="$ROOT/vendor/pytgcalls"
VENV="$ROOT/.venv"

is_termux() { [ -n "${PREFIX:-}" ] && [ -d "/data/data/com.termux" ]; }

echo "==> 1/5 system packages (ffmpeg + python)"
if is_termux; then
  pkg update -y || true
  pkg install -y python ffmpeg clang libffi openssl git
else
  SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
  $SUDO apt-get update -y
  $SUDO apt-get install -y ffmpeg python3 python3-pip python3-venv git
fi

command -v ffmpeg >/dev/null || { echo "ffmpeg missing — install it and re-run"; exit 1; }

echo "==> 2/5 python environment"
PY=python3; command -v python3 >/dev/null || PY=python
"$PY" -m venv "$VENV" 2>/dev/null || "$PY" -m venv --without-pip "$VENV"
PIP="$VENV/bin/pip"; PYBIN="$VENV/bin/python"
"$PIP" install --upgrade pip wheel

echo "==> 3/5 vendoring PyTgCalls into vendor/pytgcalls (pinned, offline-reusable)"
mkdir -p "$VENDOR"
if [ -z "$(ls -A "$VENDOR" 2>/dev/null)" ]; then
  "$PIP" install --upgrade --target "$VENDOR" -r "$WORKER/requirements.txt"
else
  echo "    vendor/pytgcalls already populated — reusing (delete it to refresh)"
fi
"$PIP" install --upgrade -r "$WORKER/requirements.txt"

echo "==> 4/5 configuration"
cd "$WORKER"
[ -f .env ] || cp .env.example .env
set -a; . ./.env; set +a

need() { [ -n "${!1:-}" ] && [ "${!1}" != "paste-output-of-/workerkey" ] && [ "${!1#xxxx}" = "${!1}" ]; }
if ! need WORKER_KEY || ! need API_ID || ! need API_HASH; then
  echo
  echo "    Fill worker/.env first:"
  echo "      WORKER_KEY  -> send /workerkey to the bot in private chat (owner only)"
  echo "      API_ID / API_HASH -> https://my.telegram.org"
  echo "    Then re-run: bash install_botguardian_player.sh"
  exit 0
fi

if [ -z "${SESSION_STRING:-}" ] || [ "${SESSION_STRING}" = "paste-output-of-session_string.py" ]; then
  echo "    creating the Voice-Chat assistant session (login with a spare account)"
  PYTHONPATH="$VENDOR" "$PYBIN" "$ROOT/bot/setup_voice_assistant.py" --ensure
  set -a; . ./.env; set +a
fi

echo "==> 5/5 starting the streamer"
if is_termux; then
  pkill -f voice_worker.py 2>/dev/null || true
  PYTHONPATH="$VENDOR" nohup "$PYBIN" -u voice_worker.py >"$WORKER/voice.log" 2>&1 &
  sleep 3
  tail -n 20 "$WORKER/voice.log" || true
  echo "    running in background — logs: tail -f worker/voice.log"
  echo "    tip: run 'termux-wake-lock' so Android keeps it alive"
else
  SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
  $SUDO tee /etc/systemd/system/pedi-voice.service >/dev/null <<EOF
[Unit]
Description=BotGuardian Player voice-chat streamer
After=network-online.target

[Service]
WorkingDirectory=$WORKER
EnvironmentFile=$WORKER/.env
Environment=PYTHONPATH=$VENDOR
ExecStart=$PYBIN -u $WORKER/voice_worker.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  $SUDO systemctl daemon-reload
  $SUDO systemctl enable --now pedi-voice
  $SUDO systemctl --no-pager status pedi-voice | head -20
fi

cat <<'DONE'

Done. Final step (manual, Telegram side):
  1. Add the assistant account to the group.
  2. Give it permission to join / manage voice chats (admin: "Manage voice chats").
  3. Start a voice chat, then send /play <song> to the bot.
The panel switches from "Streamer offline" to live playback within a few seconds.
DONE