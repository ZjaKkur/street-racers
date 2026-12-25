"""CLI entrypoint for Street Racers (Version 1) on Arch Linux."""

from __future__ import annotations

import argparse
import sys
from urllib.parse import urlencode

from . import APP_TITLE, CAR_IDS, TRACK_IDS, __version__
from .gui import detect_sandy_bridge_gpu, launch_browser_fallback, launch_gtk_window
from .server import LocalAssetServer, find_icon_path, find_web_root
from .storage import load_save_json, reset_saved_data


def parse_window_size(value: str) -> tuple[int, int]:
    parts = value.lower().split("x")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError("Usa el formato ANCHOxALTO, ej: 1366x768")
    try:
        w, h = int(parts[0]), int(parts[1])
    except ValueError as exc:
        raise argparse.ArgumentTypeError("Ancho y alto deben ser números enteros") from exc
    if w < 640 or h < 400 or w > 3840 or h > 2160:
        raise argparse.ArgumentTypeError("Resolución fuera de rango (640x400 a 3840x2160)")
    return w, h


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="street-racers",
        description=f"{APP_TITLE} — Edición nativa para Arch Linux (GTK3 + WebKit2GTK).",
    )
    parser.add_argument("-f", "--fullscreen", action="store_true", help="Iniciar en pantalla completa (F11).")
    parser.add_argument("--performance", action="store_true", help="Activar Modo Rendimiento optimizado para ThinkPad T420 / Intel HD 3000.")
    parser.add_argument("--ultra-low", action="store_true", help="Activar Modo Ultra Bajo (50%% escala, 30 FPS máx.).")
    parser.add_argument("--window-size", type=parse_window_size, default=(1280, 720), help="Tamaño inicial de ventana ANCHOxALTO (ej: 1366x768).")
    parser.add_argument("--car", choices=CAR_IDS, help="Vehículo inicial al abrir el juego.")
    parser.add_argument("--track", choices=TRACK_IDS, help="Pista inicial seleccionada.")
    parser.add_argument("--quick-race", action="store_true", help="Entrar directo a carrera al abrir.")
    parser.add_argument("--mute", action="store_true", help="Iniciar con audio silenciado.")
    parser.add_argument("--reset-save", action="store_true", help="Reiniciar créditos, mejoras y récords guardados.")
    parser.add_argument("--no-dmabuf", action="store_true", help="Desactivar renderer DMABUF de WebKit (útil en NVIDIA/Wayland).")
    parser.add_argument("--software-gl", action="store_true", help="Forzar renderizado OpenGL por software (Mesa llvmpipe).")
    parser.add_argument("--devtools", action="store_true", help="Habilitar inspector WebKitGTK.")
    parser.add_argument("--browser", action="store_true", help="Abrir en ventana de navegador Chromium/Firefox en lugar de WebKit2GTK.")
    parser.add_argument("--web-root", help="Ruta alternativa al directorio compilado (conteniendo index.html).")
    parser.add_argument("--list-cars", action="store_true", help="Listar los 16 IDs de vehículos disponibles.")
    parser.add_argument("--list-tracks", action="store_true", help="Listar los 7 IDs de pistas disponibles.")
    parser.add_argument("--smoke-test-ms", type=int, default=0, help=argparse.SUPPRESS)
    parser.add_argument("--version", action="version", version=f"{APP_TITLE} v{__version__}")
    return parser


def build_launch_url(
    base_url: str,
    args: argparse.Namespace,
    *,
    auto_perf_default: str | None = None,
) -> str:
    params: dict[str, str] = {"arch": "1"}
    if getattr(args, "ultra_low", False):
        params["perf"] = "ultra_low"
    elif getattr(args, "performance", False):
        params["perf"] = "performance"
    elif auto_perf_default:
        params["perf_default"] = auto_perf_default
    if args.car:
        params["car"] = args.car
    if args.track:
        params["track"] = args.track
    if args.quick_race:
        params["quickrace"] = "1"
    if args.mute:
        params["mute"] = "1"
    if args.reset_save:
        params["reset"] = "1"
    return f"{base_url}/?{urlencode(params)}"


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.list_cars:
        print("\n".join(CAR_IDS))
        return 0
    if args.list_tracks:
        print("\n".join(TRACK_IDS))
        return 0

    if args.reset_save:
        reset_saved_data()

    try:
        web_root = find_web_root(args.web_root)
    except FileNotFoundError as exc:
        print(f"[Street Racers] {exc}", file=sys.stderr)
        return 1

    icon_path = find_icon_path()
    win_w, win_h = args.window_size

    auto_perf: str | None = None
    if (
        not args.performance
        and not args.ultra_low
        and load_save_json() is None
        and detect_sandy_bridge_gpu()
    ):
        auto_perf = "performance"
        print(
            "[Street Racers] GPU Intel HD 2000/3000 detectada: activando Modo Rendimiento (ThinkPad T420) inicial.",
            file=sys.stderr,
        )

    with LocalAssetServer(web_root) as srv:
        url = build_launch_url(srv.base_url, args, auto_perf_default=auto_perf)
        if args.browser:
            return launch_browser_fallback(url, fullscreen=args.fullscreen, width=win_w, height=win_h)

        try:
            return launch_gtk_window(
                url,
                icon_path=icon_path,
                width=win_w,
                height=win_h,
                fullscreen=args.fullscreen,
                devtools=args.devtools,
                smoke_test_ms=args.smoke_test_ms,
                no_dmabuf=args.no_dmabuf,
                software_gl=args.software_gl,
            )
        except Exception as exc:
            print(
                f"[Street Racers] No se pudo abrir la ventana GTK3/WebKit2GTK ({exc}).\n"
                "En Arch Linux instala: sudo pacman -S --needed python python-gobject gtk3 webkit2gtk-4.1\n"
                "Usando modo navegador alternativo...",
                file=sys.stderr,
            )
            return launch_browser_fallback(url, fullscreen=args.fullscreen, width=win_w, height=win_h)


if __name__ == "__main__":
    raise SystemExit(main())
