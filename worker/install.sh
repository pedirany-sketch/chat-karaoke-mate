#!/usr/bin/env bash
# One-command install for the Pedi voice worker on a fresh Ubuntu/Debian VPS.
#   curl -fsSL <raw-url>/worker/install.sh | bash
set -euo pipefail

echo "==> installing ffmpeg + python"
sudo apt-get update -y
sudo apt-get install -y ffmpeg python3 python3-pip python3-venv

cd "$(dirname "$0")"
python3 -m venv .venv
./.venv/bin/pip install --upgrade pip
./.venv/bin/pip install -r requirements.txt

if [ ! -f .env ]; then
  cp .env.example .env
  echo "==> edit worker/.env (WORKER_KEY, API_ID, API_HASH, SESSION_STRING) then re-run"
  echo "    generate SESSION_STRING with: API_ID=.. API_HASH=.. ./.venv/bin/python session_string.py"
  exit 0
fi

echo "==> installing systemd service"
SERVICE=/etc/systemd/system/pedi-voice.service
sudo tee "$SERVICE" >/dev/null <<EOF
[Unit]
Description=Pedi Music voice-chat streamer
After=network-online.target

[Service]
WorkingDirectory=$(pwd)
EnvironmentFile=$(pwd)/.env
ExecStart=$(pwd)/.venv/bin/python -u voice_worker.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now pedi-voice
sudo systemctl --no-pager status pedi-voice | head -20