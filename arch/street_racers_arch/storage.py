"""XDG Base Directory storage helpers for Street Racers (Version 1)."""

from __future__ import annotations

import os
from pathlib import Path
import shutil

from . import APP_ID


def get_data_dir() -> Path:
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / APP_ID


def get_cache_dir() -> Path:
    base = os.environ.get("XDG_CACHE_HOME") or str(Path.home() / ".cache")
    return Path(base) / APP_ID


def get_videos_dir() -> Path:
    xdg_videos = os.environ.get("XDG_VIDEOS_DIR")
    if xdg_videos:
        target = Path(xdg_videos)
    else:
        target = Path.home() / "Videos"
    try:
        target.mkdir(parents=True, exist_ok=True)
        return target
    except OSError:
        fallback = Path.home() / "Downloads"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


def get_save_file() -> Path:
    return get_data_dir() / "save.json"


def load_save_json() -> str | None:
    """Read persisted JSON save state from XDG data directory if valid."""
    import json

    save_path = get_save_file()
    if not save_path.is_file():
        return None
    try:
        raw = save_path.read_text(encoding="utf-8")
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return json.dumps(parsed, separators=(",", ":"))
    except (OSError, ValueError):
        return None
    return None


def write_save_json(raw_json: str) -> bool:
    """Atomically persist validated JSON save state into XDG data directory."""
    import json

    if not raw_json or len(raw_json) > 262144:
        return False
    try:
        parsed = json.loads(raw_json)
        if not isinstance(parsed, dict):
            return False
        normalized = json.dumps(parsed, separators=(",", ":"))
    except ValueError:
        return False

    data_dir = get_data_dir()
    try:
        data_dir.mkdir(parents=True, exist_ok=True)
        target = get_save_file()
        tmp = data_dir / "save.json.tmp"
        tmp.write_text(normalized, encoding="utf-8")
        os.replace(tmp, target)
        return True
    except OSError:
        return False


def ensure_runtime_dirs() -> tuple[Path, Path]:
    data_dir = get_data_dir()
    cache_dir = get_cache_dir()
    data_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    return data_dir, cache_dir


def reset_saved_data() -> None:
    """Delete persisted XDG save.json and WebKit localStorage/website data."""
    data_dir = get_data_dir()
    if data_dir.exists():
        for child in data_dir.iterdir():
            if child.is_dir():
                shutil.rmtree(child, ignore_errors=True)
            else:
                try:
                    child.unlink()
                except OSError:
                    pass
    data_dir.mkdir(parents=True, exist_ok=True)
