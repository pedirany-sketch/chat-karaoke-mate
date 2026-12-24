import unittest

from music_search import extract_catalog_candidate, resolve_search_query


class SearchPriorityTests(unittest.TestCase):
    def test_domestic_direct_audio_prevents_youtube(self):
        calls = []

        def domestic(_query):
            calls.append("domestic")
            return "https://host2.rjmusicmedia.com/media/mp3/song.mp3"

        def youtube(_query):
            calls.append("youtube")
            return "https://youtube.invalid/audio"

        result = resolve_search_query("آهنگ", domestic, self.fail, youtube)
        self.assertEqual(result, "https://host2.rjmusicmedia.com/media/mp3/song.mp3")
        self.assertEqual(calls, ["domestic"])

    def test_domestic_song_page_is_resolved_before_youtube(self):
        calls = []

        def domestic(_query):
            calls.append("domestic")
            return "https://www.radiojavan.com/song/example"

        def page(url):
            calls.append(f"page:{url}")
            return "https://host2.rjmusicmedia.com/media/mp3/song.m4a"

        def youtube(_query):
            calls.append("youtube")
            return None

        result = resolve_search_query("song", domestic, page, youtube)
        self.assertEqual(result, "https://host2.rjmusicmedia.com/media/mp3/song.m4a")
        self.assertEqual(calls, ["domestic", "page:https://www.radiojavan.com/song/example"])

    def test_missing_domestic_result_falls_back_to_youtube(self):
        calls = []

        def domestic(_query):
            calls.append("domestic")
            return None

        def youtube(_query):
            calls.append("youtube")
            return "https://youtube.invalid/audio"

        result = resolve_search_query("song", domestic, self.fail, youtube)
        self.assertEqual(result, "https://youtube.invalid/audio")
        self.assertEqual(calls, ["domestic", "youtube"])

    def test_unplayable_domestic_page_falls_back_to_youtube(self):
        result = resolve_search_query(
            "song",
            lambda _query: "https://www.radiojavan.com/song/example",
            lambda _url: None,
            lambda _query: "https://youtube.invalid/audio",
        )
        self.assertEqual(result, "https://youtube.invalid/audio")

    def test_parser_accepts_catalog_song_and_rejects_unrelated_links(self):
        document = """
            <a href="/artists/artist">Artist</a>
            <a href="https://example.com/song/not-trusted">External</a>
            <a href="/song/persian-track">Track</a>
        """
        self.assertEqual(
            extract_catalog_candidate(document, "https://www.radiojavan.com/search?q=x"),
            "https://www.radiojavan.com/song/persian-track",
        )


if __name__ == "__main__":
    unittest.main()