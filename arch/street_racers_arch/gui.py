"""Native GTK3 + WebKit2GTK-4.1 desktop window and browser fallback."""

from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import webbrowser

from . import APP_ID, APP_TITLE
from .storage import ensure_runtime_dirs, get_videos_dir, load_save_json, write_save_json

# Intel Sandy Bridge (Gen6 HD 2000/3000, e.g. ThinkPad T420 / X220) PCI device IDs
SANDY_BRIDGE_PCI_IDS = frozenset({
    "0x0102",
    "0x0106",
    "0x010a",
    "0x0112",
    "0x0116",
    "0x0122",
    "0x0126",
})


def detect_sandy_bridge_gpu() -> bool:
    """Return True if an Intel Sandy Bridge (HD 2000/3000) GPU is present in /sys/class/drm."""
    drm_root = Path("/sys/class/drm")
    if not drm_root.is_dir():
        return False
    try:
        for card_dir in drm_root.glob("card[0-9]*"):
            dev_dir = card_dir / "device"
            vendor_file = dev_dir / "vendor"
            device_file = dev_dir / "device"
            if not (vendor_file.is_file() and device_file.is_file()):
                continue
            vendor = vendor_file.read_text(encoding="utf-8").strip().lower()
            device = device_file.read_text(encoding="utf-8").strip().lower()
            if vendor == "0x8086" and device in SANDY_BRIDGE_PCI_IDS:
                return True
    except OSError:
        return False
    return False


def configure_graphics_env(no_dmabuf: bool = False, software_gl: bool = False) -> None:
    """Configure WebKitGTK/Mesa environment flags before importing WebKit2."""
    is_wayland = os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland"
    has_nvidia = Path("/proc/driver/nvidia/version").exists()
    is_sandy_bridge = detect_sandy_bridge_gpu()
    force_dmabuf = os.environ.get("STREET_RACERS_FORCE_DMABUF") == "1"
    if no_dmabuf or (is_wayland and has_nvidia) or (is_sandy_bridge and not force_dmabuf):
        os.environ.setdefault("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
    if software_gl:
        os.environ.setdefault("LIBGL_ALWAYS_SOFTWARE", "1")


def _load_webkit():
    import gi  # type: ignore

    gi.require_version("Gtk", "3.0")
    gi.require_version("Gdk", "3.0")
    try:
        gi.require_version("WebKit2", "4.1")
    except ValueError:
        gi.require_version("WebKit2", "4.0")
    from gi.repository import Gdk, GLib, Gtk, WebKit2  # type: ignore

    return Gtk, Gdk, GLib, WebKit2


def launch_gtk_window(
    url: str,
    *,
    icon_path: Path | None = None,
    width: int = 1280,
    height: int = 720,
    fullscreen: bool = False,
    devtools: bool = False,
    smoke_test_ms: int = 0,
    no_dmabuf: bool = False,
    software_gl: bool = False,
) -> int:
    configure_graphics_env(no_dmabuf=no_dmabuf, software_gl=software_gl)
    Gtk, Gdk, GLib, WebKit2 = _load_webkit()

    GLib.set_prgname(APP_ID)
    GLib.set_application_name(APP_TITLE)

    gtk_settings = Gtk.Settings.get_default()
    if gtk_settings is not None:
        gtk_settings.set_property("gtk-application-prefer-dark-theme", True)

    data_dir, cache_dir = ensure_runtime_dirs()

    data_manager = WebKit2.WebsiteDataManager(
        base_data_directory=str(data_dir),
        base_cache_directory=str(cache_dir),
    )
    web_context = WebKit2.WebContext.new_with_website_data_manager(data_manager)

    def _on_download_started(_ctx, download) -> None:
        videos_dir = get_videos_dir()

        def _on_decide_destination(dl, suggested_filename: str) -> bool:
            safe_name = Path(suggested_filename or f"street-racers-{int(time.time())}.webm").name
            dest = videos_dir / safe_name
            dl.set_destination(dest.as_uri())
            print(f"[Street Racers] Guardando video en: {dest}", file=sys.stderr)
            return True

        download.connect("decide-destination", _on_decide_destination)

    web_context.connect("download-started", _on_download_started)

    settings = WebKit2.Settings()
    settings.set_enable_javascript(True)
    settings.set_enable_webgl(True)
    settings.set_enable_webaudio(True)
    settings.set_enable_html5_local_storage(True)
    settings.set_enable_developer_extras(bool(devtools))
    if hasattr(settings, "set_media_playback_requires_user_gesture"):
        settings.set_media_playback_requires_user_gesture(False)
    if hasattr(settings, "set_hardware_acceleration_policy") and hasattr(
        WebKit2, "HardwareAccelerationPolicy"
    ):
        policy = (
            WebKit2.HardwareAccelerationPolicy.ON_DEMAND
            if software_gl
            else WebKit2.HardwareAccelerationPolicy.ALWAYS
        )
        settings.set_hardware_acceleration_policy(policy)

    ucm = WebKit2.UserContentManager()
    initial_save = load_save_json()
    if initial_save and hasattr(WebKit2, "UserScript"):
        inject_js = f"window.__ARCH_INITIAL_SAVE__ = {initial_save};"
        script = WebKit2.UserScript.new(
            inject_js,
            WebKit2.UserContentInjectedFrames.TOP_FRAME,
            WebKit2.UserScriptInjectionTime.START,
            None,
            None,
        )
        ucm.add_script(script)

    webview = WebKit2.WebView(web_context=web_context, user_content_manager=ucm)
    webview.set_settings(settings)

    rgba = Gdk.RGBA()
    rgba.parse("#0b0d11")
    if hasattr(webview, "set_background_color"):
        webview.set_background_color(rgba)

    window = Gtk.Window(title=APP_TITLE)
    window.set_default_size(int(width), int(height))
    window.set_size_request(900, 540)
    if hasattr(window, "set_wmclass"):
        window.set_wmclass(APP_ID, APP_TITLE)
    if icon_path and icon_path.is_file():
        try:
            window.set_icon_from_file(str(icon_path))
        except Exception:
            pass

    state = {"fullscreen": bool(fullscreen), "load_failed": False}

    def _set_fullscreen(flag: bool) -> None:
        if flag:
            window.fullscreen()
            state["fullscreen"] = True
        else:
            window.unfullscreen()
            state["fullscreen"] = False

    def _on_window_state(_widget, event) -> bool:
        state["fullscreen"] = bool(event.new_window_state & Gdk.WindowState.FULLSCREEN)
        return False

    def _on_arch_window_msg(_ucm, js_result) -> None:
        try:
            import json as _json

            if hasattr(js_result, "get_js_value"):
                payload = _json.loads(js_result.get_js_value().to_json(0))
            else:
                return
            cmd = payload.get("type")
            if cmd == "toggleFullscreen":
                _set_fullscreen(not state["fullscreen"])
            elif cmd == "setFullscreen":
                _set_fullscreen(bool(payload.get("value")))
            elif cmd == "setWindowSize":
                w = max(800, min(3840, int(payload.get("width", 1280))))
                h = max(480, min(2160, int(payload.get("height", 720))))
                _set_fullscreen(False)
                window.resize(w, h)
            elif cmd == "saveState":
                raw = payload.get("raw")
                if isinstance(raw, str):
                    write_save_json(raw)
        except Exception as exc:
            print(f"[Street Racers] archWindow bridge error: {exc}", file=sys.stderr)

    ucm.connect("script-message-received::archWindow", _on_arch_window_msg)
    ucm.register_script_message_handler("archWindow")

    def _on_key_press(_widget, event) -> bool:
        keyval = event.keyval
        ctrl = bool(event.state & Gdk.ModifierType.CONTROL_MASK)
        if keyval == Gdk.KEY_F11:
            _set_fullscreen(not state["fullscreen"])
            return True
        if ctrl and keyval in (Gdk.KEY_q, Gdk.KEY_Q):
            Gtk.main_quit()
            return True
        return False

    def _on_load_failed(_view, _event, failing_uri: str, error) -> bool:
        state["load_failed"] = True
        print(f"[Street Racers] Error cargando {failing_uri}: {error}", file=sys.stderr)
        return False

    window.connect("window-state-event", _on_window_state)
    window.connect("key-press-event", _on_key_press)
    window.connect("destroy", Gtk.main_quit)
    webview.connect("load-failed", _on_load_failed)

    window.add(webview)
    webview.load_uri(url)
    window.show_all()
    if state["fullscreen"]:
        window.fullscreen()

    if smoke_test_ms > 0:
        def _finish_smoke() -> bool:
            Gtk.main_quit()
            return False

        GLib.timeout_add(int(smoke_test_ms), _finish_smoke)

    Gtk.main()
    return 1 if state["load_failed"] else 0


def launch_browser_fallback(
    url: str,
    fullscreen: bool = False,
    width: int = 1280,
    height: int = 720,
) -> int:
    chromium_bins = ("chromium", "google-chrome-stable", "google-chrome", "brave", "vivaldi")
    for bin_name in chromium_bins:
        exe = shutil.which(bin_name)
        if exe:
            args = [exe, f"--app={url}", f"--window-size={int(width)},{int(height)}"]
            if fullscreen:
                args.append("--start-fullscreen")
            proc = subprocess.Popen(args)
            try:
                return proc.wait()
            except KeyboardInterrupt:
                proc.terminate()
                return 0

    for bin_name in ("firefox",):
        exe = shutil.which(bin_name)
        if exe:
            args = [exe, "--new-window", url]
            proc = subprocess.Popen(args)
            try:
                return proc.wait()
            except KeyboardInterrupt:
                proc.terminate()
                return 0

    webbrowser.open(url)
    print(f"[Street Racers] Abierto en navegador: {url} (Ctrl+C para cerrar servidor).")
    try:
        while True:
            time.sleep(1.0)
    except KeyboardInterrupt:
        return 0
