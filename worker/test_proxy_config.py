import unittest

from proxy_config import parse_proxy_url, redact_proxy_credentials


class ProxyConfigTests(unittest.TestCase):
    def test_empty_proxy_is_disabled(self):
        self.assertIsNone(parse_proxy_url(""))

    def test_socks_proxy_with_credentials(self):
        value = parse_proxy_url("socks5://music:secret@127.0.0.1:1080", telegram=True)
        self.assertEqual(value, {
            "scheme": "socks5", "hostname": "127.0.0.1", "port": 1080,
            "username": "music", "password": "secret",
        })

    def test_telegram_rejects_https_proxy_scheme(self):
        with self.assertRaises(ValueError):
            parse_proxy_url("https://proxy.example:8443", telegram=True)

    def test_rejects_missing_port(self):
        with self.assertRaises(ValueError):
            parse_proxy_url("socks5://127.0.0.1", telegram=True)

    def test_redacts_credentials(self):
        self.assertEqual(
            redact_proxy_credentials("failed via socks5://name:pass@proxy.example:1080"),
            "failed via socks5://[redacted]@proxy.example:1080",
        )


if __name__ == "__main__":
    unittest.main()
