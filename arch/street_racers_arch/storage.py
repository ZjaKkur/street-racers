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


def ensure_runtime_dirs() -> tuple[Path, Path]:
    data_dir = get_data_dir()
    cache_dir = get_cache_dir()
    data_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    return data_dir, cache_dir


def reset_saved_data() -> None:
    """Delete persisted WebKit localStorage/website data inside XDG data dir."""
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
