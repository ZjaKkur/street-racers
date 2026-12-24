"""Unit tests for the Arch Linux native launcher, HTTP server, storage, and desktop metadata."""

from __future__ import annotations

import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

from street_racers_arch import CAR_IDS, TRACK_IDS
from street_racers_arch.main import build_launch_url, build_parser
from street_racers_arch.server import LocalAssetServer, _parse_range, find_web_root
from street_racers_arch.storage import get_cache_dir, get_data_dir, reset_saved_data

REPO_ROOT = Path(__file__).resolve().parents[1]


class ArchRuntimeTests(unittest.TestCase):
    def test_catalog_counts_match_spec(self) -> None:
        self.assertEqual(len(CAR_IDS), 16)
        self.assertEqual(len(set(CAR_IDS)), 16)
        self.assertEqual(len(TRACK_IDS), 7)
        self.assertEqual(len(set(TRACK_IDS)), 7)

    def test_cli_parser_and_url_builder(self) -> None:
        parser = build_parser()
        args = parser.parse_args(
            ["--fullscreen", "--car", "ferrari_f40", "--track", "japan_tokyo", "--quick-race", "--mute"]
        )
        self.assertTrue(args.fullscreen)
        self.assertEqual(args.car, "ferrari_f40")
        self.assertEqual(args.track, "japan_tokyo")
        self.assertTrue(args.quick_race)
        self.assertTrue(args.mute)

        url = build_launch_url("http://127.0.0.1:43210", args)
        self.assertIn("arch=1", url)
        self.assertIn("car=ferrari_f40", url)
        self.assertIn("track=japan_tokyo", url)
        self.assertIn("quickrace=1", url)
        self.assertIn("mute=1", url)

        with self.assertRaises(SystemExit):
            parser.parse_args(["--car", "not_a_real_car"])

        perf_args = parser.parse_args(["--performance", "--window-size", "1366x768"])
        self.assertTrue(perf_args.performance)
        self.assertEqual(perf_args.window_size, (1366, 768))
        self.assertIn("perf=performance", build_launch_url("http://127.0.0.1:1234", perf_args))

        ultra_args = parser.parse_args(["--ultra-low"])
        self.assertTrue(ultra_args.ultra_low)
        self.assertIn("perf=ultra_low", build_launch_url("http://127.0.0.1:1234", ultra_args))

        with self.assertRaises(SystemExit):
            parser.parse_args(["--window-size", "badsize"])

    def test_xdg_storage_helpers_and_reset(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            data_home = Path(tmp) / "data"
            cache_home = Path(tmp) / "cache"
            with patch.dict(
                os.environ,
                {"XDG_DATA_HOME": str(data_home), "XDG_CACHE_HOME": str(cache_home)},
            ):
                self.assertEqual(get_data_dir(), data_home / "street-racers")
                self.assertEqual(get_cache_dir(), cache_home / "street-racers")
                target = get_data_dir() / "localstorage"
                target.mkdir(parents=True)
                marker = target / "save.sqlite"
                marker.write_text("saved", encoding="utf-8")
                reset_saved_data()
                self.assertTrue(get_data_dir().exists())
                self.assertFalse(marker.exists())

    def test_range_parser(self) -> None:
        self.assertIsNone(_parse_range(None, 100))
        self.assertEqual(_parse_range("bytes=0-9", 100), (0, 9))
        self.assertEqual(_parse_range("bytes=50-", 100), (50, 99))
        self.assertEqual(_parse_range("bytes=-10", 100), (90, 99))
        self.assertIs(_parse_range("bytes=200-250", 100), False)
        self.assertIs(_parse_range("bytes=20-10", 100), False)

    def test_local_asset_server_mimes_range_and_security(self) -> None:
        web_root = find_web_root(REPO_ROOT / "dist")
        with LocalAssetServer(web_root) as srv:
            # 1) HTML root
            with urllib.request.urlopen(f"{srv.base_url}/") as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("text/html", resp.headers.get("Content-Type", ""))
                body = resp.read().decode("utf-8")
                self.assertIn("Street Racers (Version 1)", body)

            # 2) WebP MIME
            with urllib.request.urlopen(f"{srv.base_url}/assets/images/hero_cover.webp") as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Content-Type"), "image/webp")
                self.assertGreater(len(resp.read()), 1000)

            # 3) WAV MIME
            with urllib.request.urlopen(f"{srv.base_url}/assets/audio/victory_fanfare.wav") as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Content-Type"), "audio/wav")

            # 4) MP4 HTTP 206 Partial Content Range support
            req = urllib.request.Request(
                f"{srv.base_url}/assets/video/intro_trailer.mp4",
                headers={"Range": "bytes=0-1023"},
            )
            with urllib.request.urlopen(req) as resp:
                self.assertEqual(resp.status, 206)
                self.assertEqual(resp.headers.get("Content-Type"), "video/mp4")
                self.assertEqual(resp.headers.get("Accept-Ranges"), "bytes")
                self.assertTrue(resp.headers.get("Content-Range", "").startswith("bytes 0-1023/"))
                self.assertEqual(len(resp.read()), 1024)

            # 5) Path traversal rejected
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(f"{srv.base_url}/../package.json")
            self.assertIn(ctx.exception.code, (403, 404))

    def test_desktop_entry_and_svg_icon(self) -> None:
        desktop = (REPO_ROOT / "assets" / "street-racers.desktop").read_text(encoding="utf-8")
        self.assertIn("[Desktop Entry]", desktop)
        self.assertIn("Exec=street-racers", desktop)
        self.assertIn("Icon=street-racers", desktop)
        self.assertIn("StartupWMClass=street-racers", desktop)
        self.assertIn("[Desktop Action Performance]", desktop)
        self.assertIn("Exec=street-racers --performance", desktop)

        svg_path = REPO_ROOT / "assets" / "street-racers.svg"
        tree = ET.parse(svg_path)
        self.assertTrue(tree.getroot().tag.endswith("svg"))


if __name__ == "__main__":
    unittest.main()
