"""Small dependency-free health and group-isolation helpers."""
import asyncio
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread


class WorkerHealth:
    def __init__(self):
        self.last_poll = 0.0

    def record_poll(self):
        self.last_poll = time.monotonic()

    def ready(self, now=None):
        return self.last_poll > 0 and (time.monotonic() if now is None else now) - self.last_poll < 90

    def start(self, port):
        health = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                ok = health.ready()
                self.send_response(200 if ok else 503)
                self.end_headers()
                self.wfile.write(b"ok" if ok else b"not ready")

            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
        Thread(target=server.serve_forever, daemon=True).start()


async def dispatch_groups(jobs, handler, concurrency=4):
    """One slow or failed group must not stop the other groups."""
    limit = asyncio.Semaphore(concurrency)

    async def run(job):
        async with limit:
            return await handler(job)

    return await asyncio.gather(*(run(job) for job in jobs), return_exceptions=True)