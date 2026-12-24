#!/usr/bin/env bash
# Keeps the voice worker alive forever (VPS or Termux). Restarts on crash.
# Termux: run `termux-wake-lock` first, then `nohup bash start_permanent.sh &`.
cd "$(dirname "$0")"
command -v termux-wake-lock >/dev/null && termux-wake-lock
while true; do
  echo "[$(date)] starting voice worker"
  python3 voice_worker.py
  echo "[$(date)] worker exited ($?), restarting in 5s"
  sleep 5
done