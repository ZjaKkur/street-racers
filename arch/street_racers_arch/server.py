"""Localhost static HTTP server with HTTP 206 Range support for WebKit2GTK."""

from __future__ import annotations

from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import mimetypes
import re
import threading
from urllib.parse import unquote, urlsplit

from . import APP_ID
from .storage import load_save_json, write_save_json

DEFAULT_PREFERRED_PORT = 47321

MIME_MAP = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".woff2": "font/woff2",
    ".ico": "image/x-icon",
}

RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")


class _ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def find_web_root(explicit_root: str | Path | None = None) -> Path:
    here = Path(__file__).resolve()
    candidates: list[Path] = []
    if explicit_root:
        candidates.append(Path(explicit_root).expanduser())
    # Repo layout: <repo>/arch/street_racers_arch/server.py -> <repo>/dist
    candidates.append(here.parents[2] / "dist")
    # Installed layout: <prefix>/share/street-racers/street_racers_arch/server.py -> ../app
    candidates.append(here.parents[1] / "app")
    # Standard Arch Linux install
    candidates.append(Path("/usr/share") / APP_ID / "app")
    candidates.append(Path.home() / ".local" / "share" / APP_ID / "app")

    for path in candidates:
        resolved = path.resolve()
        if (resolved / "index.html").is_file():
            return resolved

    searched = ", ".join(str(c) for c in candidates)
    raise FileNotFoundError(
        "No se encontró el compilado web (dist/index.html). "
        f"Ejecuta 'make build' o 'npm run build' primero. Rutas revisadas: {searched}"
    )


def find_icon_path() -> Path | None:
    here = Path(__file__).resolve()
    candidates = [
        here.parents[2] / "assets" / f"{APP_ID}.svg",
        here.parents[2] / "icons" / "hicolor" / "scalable" / "apps" / f"{APP_ID}.svg",
        Path("/usr/share/icons/hicolor/scalable/apps") / f"{APP_ID}.svg",
        Path.home() / ".local" / "share" / "icons" / "hicolor" / "scalable" / "apps" / f"{APP_ID}.svg",
    ]
    for path in candidates:
        if path.is_file():
            return path.resolve()
    return None


def _guess_mime(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in MIME_MAP:
        return MIME_MAP[ext]
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or "application/octet-stream"


def _parse_range(header: str | None, total_size: int) -> tuple[int, int] | None | bool:
    """Return (start, end) inclusive, None if absent, or False if unsatisfiable."""
    if not header:
        return None
    m = RANGE_RE.match(header.strip())
    if not m:
        return False
    start_s, end_s = m.groups()
    if not start_s and not end_s:
        return False
    if start_s == "":
        suffix = int(end_s)
        if suffix <= 0:
            return False
        start = max(0, total_size - suffix)
        end = total_size - 1
    else:
        start = int(start_s)
        end = int(end_s) if end_s else total_size - 1
    if start >= total_size or start > end:
        return False
    end = min(end, total_size - 1)
    return start, end


def _make_handler(web_root: Path):
    root_resolved = web_root.resolve()

    class AssetHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args) -> None:  # noqa: A002
            # Silence routine access logs in desktop window mode
            return

        def _check_save_header(self) -> bool:
            return self.headers.get("X-Street-Racers-Save") == "1"

        def _handle_get_save(self, send_body: bool) -> None:
            if not self._check_save_header():
                self.send_error(HTTPStatus.FORBIDDEN)
                return
            raw = load_save_json()
            if raw is None:
                self.send_response(HTTPStatus.NO_CONTENT)
                self.send_header("Content-Length", "0")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "close")
                self.end_headers()
                return
            payload = raw.encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            if send_body:
                self.wfile.write(payload)

        def _handle_post_save(self) -> None:
            if not self._check_save_header():
                self.send_error(HTTPStatus.FORBIDDEN)
                return
            try:
                length = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            if length <= 0 or length > 262144:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            body = self.rfile.read(length).decode("utf-8", errors="replace")
            if not write_save_json(body):
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            resp = b'{"ok":true}'
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(resp)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(resp)

        def _resolve_target(self) -> Path | HTTPStatus:
            raw_path = urlsplit(self.path).path
            rel = unquote(raw_path).lstrip("/")
            if not rel:
                rel = "index.html"
            # Reject explicit parent traversal before joining
            parts = Path(rel).parts
            if ".." in parts:
                return HTTPStatus.FORBIDDEN
            candidate = (root_resolved / rel).resolve()
            if not candidate.is_relative_to(root_resolved):
                return HTTPStatus.FORBIDDEN
            if candidate.is_dir():
                candidate = (candidate / "index.html").resolve()
                if not candidate.is_relative_to(root_resolved):
                    return HTTPStatus.FORBIDDEN
            if not candidate.is_file():
                return HTTPStatus.NOT_FOUND
            return candidate

        def _serve(self, send_body: bool) -> None:
            if urlsplit(self.path).path == "/__arch_save":
                self._handle_get_save(send_body=send_body)
                return

            target = self._resolve_target()
            if isinstance(target, HTTPStatus):
                self.send_error(target)
                return

            try:
                file_size = target.stat().st_size
            except OSError:
                self.send_error(HTTPStatus.NOT_FOUND)
                return

            rng = _parse_range(self.headers.get("Range"), file_size)
            if rng is False:
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self.send_header("Content-Range", f"bytes */{file_size}")
                self.send_header("Content-Length", "0")
                self.send_header("Connection", "close")
                self.end_headers()
                return

            content_type = _guess_mime(target)
            if rng is None:
                start, end = 0, max(0, file_size - 1)
                status = HTTPStatus.OK
                content_length = file_size
            else:
                start, end = rng
                status = HTTPStatus.PARTIAL_CONTENT
                content_length = (end - start) + 1

            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(content_length))
            self.send_header("Cache-Control", "no-cache")
            if status == HTTPStatus.PARTIAL_CONTENT:
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
            self.send_header("Connection", "close")
            self.end_headers()

            if not send_body or content_length == 0:
                return

            try:
                with target.open("rb") as fh:
                    fh.seek(start)
                    remaining = content_length
                    while remaining > 0:
                        chunk = fh.read(min(65536, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def do_GET(self) -> None:  # noqa: N802
            self._serve(send_body=True)

        def do_HEAD(self) -> None:  # noqa: N802
            self._serve(send_body=False)

        def do_POST(self) -> None:  # noqa: N802
            if urlsplit(self.path).path == "/__arch_save":
                self._handle_post_save()
                return
            self.send_error(HTTPStatus.METHOD_NOT_ALLOWED)

    return AssetHandler


class LocalAssetServer:
    """Thread-backed loopback HTTP server bound to a deterministic preferred port (with fallback)."""

    def __init__(self, web_root: Path, preferred_port: int = DEFAULT_PREFERRED_PORT):
        self.web_root = web_root.resolve()
        self.preferred_port = int(preferred_port)
        self._server: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self.port: int = 0

    @property
    def base_url(self) -> str:
        if not self._server:
            raise RuntimeError("Server is not running")
        return f"http://127.0.0.1:{self.port}"

    def start(self) -> "LocalAssetServer":
        if self._server is not None:
            return self
        handler = _make_handler(self.web_root)
        ports_to_try: list[int] = []
        if self.preferred_port > 0:
            ports_to_try.extend(range(self.preferred_port, self.preferred_port + 6))
        ports_to_try.append(0)

        last_err: OSError | None = None
        for candidate_port in ports_to_try:
            try:
                self._server = _ReusableThreadingHTTPServer(("127.0.0.1", candidate_port), handler)
                break
            except OSError as exc:
                last_err = exc
                self._server = None
        if self._server is None:
            raise RuntimeError(f"No se pudo iniciar servidor local: {last_err}")

        self.port = self._server.server_address[1]
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        return self

    def stop(self) -> None:
        if self._server is not None:
            try:
                self._server.shutdown()
            except Exception:
                pass
            try:
                self._server.server_close()
            except Exception:
                pass
            self._server = None
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None

    def __enter__(self) -> "LocalAssetServer":
        return self.start()

    def __exit__(self, exc_type, exc, tb) -> None:
        self.stop()
