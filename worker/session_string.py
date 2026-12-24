"""One-off helper: log in once and print a Pyrogram SESSION_STRING.

    pip install -r requirements.txt
    API_ID=... API_HASH=... python session_string.py

Paste the printed string into .env as SESSION_STRING. Never share it.
"""

import os
from pyrogram import Client

with Client(
    "gen", api_id=int(os.environ["API_ID"]), api_hash=os.environ["API_HASH"], in_memory=True
) as app:
    print(app.export_session_string())