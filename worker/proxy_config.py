"""Validated proxy configuration helpers. Never log proxy credentials."""
from urllib.parse import unquote, urlsplit
import re


def parse_proxy_url(raw, *, telegram=False):
    value = (raw or "").strip()
    if not value:
        return None
    parts = urlsplit(value)
    scheme = (parts.scheme or "").lower()
    allowed = {"socks4", "socks5", "http", "https"}
    try:
        port = parts.port
    except ValueError as exc:
        raise ValueError("Proxy port must be numeric and between 1 and 65535") from exc
    if scheme not in allowed or not parts.hostname or port is None or not 1 <= port <= 65535:
        raise ValueError("Proxy URL must include a supported scheme, host and port")
    if telegram and scheme not in {"socks4", "socks5", "http"}:
        raise ValueError("Telegram proxy scheme must be socks4, socks5 or http")
    if parts.path not in ("", "/") or parts.query or parts.fragment:
        raise ValueError("Proxy URL must not include a path, query or fragment")
    result = {"scheme": scheme, "hostname": parts.hostname, "port": port}
    if parts.username is not None:
        result["username"] = unquote(parts.username)
    if parts.password is not None:
        result["password"] = unquote(parts.password)
    return result


def redact_proxy_credentials(message):
    """Remove user:password@ from proxy URLs before writing logs."""
    return re.sub(r"(://)[^/@\s]+@", r"\1[redacted]@", str(message))
