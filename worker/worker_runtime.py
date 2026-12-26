"""Health and per-chat concurrency helpers for the voice worker."""
import asyncio
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread


class WorkerHealth:
    """Expose process liveness separately from application readiness."""

    def __init__(self):
        self.last_poll = 0.0
        self.server = None

    def record_poll(self):
        self.last_poll = time.monotonic()

    def live(self):
        return True

    def ready(self, now=None):
        current = time.monotonic() if now is None else now
        return self.last_poll > 0 and current - self.last_poll < 90

    def start(self, port):
        health = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path == "/health":
                    status, body = 200, b"ok"
                elif self.path == "/ready":
                    ok = health.ready()
                    status, body = (200, b"ready") if ok else (503, b"not ready")
                else:
                    status, body = 404, b"not found"
                self.send_response(status)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(("0.0.0.0", int(port)), Handler)
        self.server.daemon_threads = True
        Thread(target=self.server.serve_forever, daemon=True, name="worker-health").start()


class GroupLockRegistry:
    """One asyncio lock per chat; different chats remain independent."""

    def __init__(self):
        self._locks = {}

    def for_chat(self, chat_id):
        key = int(chat_id)
        lock = self._locks.get(key)
        if lock is None:
            lock = self._locks[key] = asyncio.Lock()
        return lock


async def dispatch_groups(jobs, handler, concurrency=4):
    """One slow or failed group must not stop the other groups."""
    limit = asyncio.Semaphore(max(1, int(concurrency)))

    async def run(job):
        async with limit:
            return await handler(job)

    return await asyncio.gather(*(run(job) for job in jobs), return_exceptions=True)
