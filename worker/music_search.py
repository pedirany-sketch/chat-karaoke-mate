"""Public domestic-catalog search with a deterministic YouTube fallback.

Radio Javan is best-effort: network blocks, markup changes and unplayable pages
must never prevent the caller from trying YouTube. No challenge, login or DRM
bypass is attempted here.
"""

from __future__ import annotations

import html
import re
import sys
from html.parser import HTMLParser
from typing import Callable
from urllib.parse import urljoin, urlsplit

DIRECT_AUDIO_EXTENSIONS = (".mp3", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".wav", ".flac")
MEDIA_URL_RE = re.compile(
    r"https?://[^\s\"'<>\\]+?\.(?:mp3|m4a|aac|ogg|oga|opus|wav|flac)(?:\?[^\s\"'<>\\]*)?",
    re.IGNORECASE,
)


def is_direct_audio(url: str) -> bool:
    return url.lower().split("?", 1)[0].endswith(DIRECT_AUDIO_EXTENSIONS)


def _host_is(hostname: str | None, domain: str) -> bool:
    host = (hostname or "").lower().rstrip(".")
    return host == domain or host.endswith(f".{domain}")


def _catalog_url(raw: str, base_url: str) -> str | None:
    candidate = urljoin(base_url, html.unescape(raw.strip()))
    parts = urlsplit(candidate)
    if parts.scheme != "https":
        return None
    if is_direct_audio(candidate) and (
        _host_is(parts.hostname, "radiojavan.com") or _host_is(parts.hostname, "rjmusicmedia.com")
    ):
        return candidate
    if _host_is(parts.hostname, "radiojavan.com") and parts.path.startswith(
        ("/song/", "/mp3s/mp3/")
    ):
        return candidate
    return None


class _CatalogParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.links: list[str] = []
        self.media: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if tag == "a" and values.get("href"):
            self.links.append(values["href"] or "")
        if tag in ("audio", "source") and values.get("src"):
            self.media.append(values["src"] or "")


def extract_catalog_candidate(document: str, base_url: str) -> str | None:
    """Extract only public Radio Javan song pages or trusted audio CDN links."""
    parser = _CatalogParser()
    try:
        parser.feed(document[:1_500_000])
    except Exception:
        return None

    raw_media = [*parser.media, *MEDIA_URL_RE.findall(document[:1_500_000])]
    for raw in raw_media:
        candidate = _catalog_url(raw, base_url)
        if candidate and is_direct_audio(candidate):
            return candidate
    for raw in parser.links:
        candidate = _catalog_url(raw, base_url)
        if candidate:
            return candidate
    return None


class RadioJavanProvider:
    """Search Radio Javan's public website without attempting access-control bypasses."""

    def __init__(self, timeout: float = 7.0, proxy: str | None = None) -> None:
        self.endpoint = "https://www.radiojavan.com/search"
        self.timeout = max(2.0, min(timeout, 15.0))
        self.proxy = proxy

    def search(self, query: str) -> str | None:
        import httpx

        term = query.strip()[:120]
        if not term or term.lower().startswith(("http://", "https://")):
            return None
        try:
            with httpx.Client(
                timeout=self.timeout,
                follow_redirects=True,
                proxy=self.proxy,
                headers={
                    "Accept": "text/html,application/xhtml+xml",
                    "User-Agent": "PediMusic/1.0 public-catalog-search",
                },
            ) as client:
                response = client.get(self.endpoint, params={"q": term})
            if response.status_code != 200:
                print(f"[domestic] Radio Javan returned HTTP {response.status_code}", file=sys.stderr)
                return None
            content_type = response.headers.get("content-type", "")
            if "html" not in content_type.lower():
                return None
            return extract_catalog_candidate(response.text, str(response.url))
        except (httpx.HTTPError, ValueError) as exc:
            print(f"[domestic] Radio Javan unavailable: {exc}", file=sys.stderr)
            return None


def resolve_search_query(
    query: str,
    domestic_search: Callable[[str], str | None] | None,
    page_resolver: Callable[[str], str | None],
    youtube_resolver: Callable[[str], str | None],
) -> str | None:
    """Try domestic catalog first; YouTube runs only when it yields no playable audio."""
    if domestic_search is not None:
        try:
            candidate = domestic_search(query)
            if candidate:
                if is_direct_audio(candidate):
                    return candidate
                resolved = page_resolver(candidate)
                if resolved:
                    return resolved
        except Exception as exc:
            print(f"[domestic] search failed, using YouTube: {exc}", file=sys.stderr)
    return youtube_resolver(query)