#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PREFIX="${HOME}/.local"

if [[ "${1:-}" == "--uninstall" ]]; then
    make -C "$SCRIPT_DIR" PREFIX="$PREFIX" uninstall
    if command -v update-desktop-database >/dev/null 2>&1; then
        update-desktop-database "${PREFIX}/share/applications" >/dev/null 2>&1 || true
    fi
    if command -v gtk-update-icon-cache >/dev/null 2>&1; then
        gtk-update-icon-cache -f -t "${PREFIX}/share/icons/hicolor" >/dev/null 2>&1 || true
    fi
    echo "Street Racers (Version 1) desinstalado de ${PREFIX}."
    exit 0
fi

if [[ ! -f "${SCRIPT_DIR}/dist/index.html" ]] && ! command -v npm >/dev/null 2>&1; then
    echo "Error: falta 'npm' para compilar dist/. Instala en Arch Linux: sudo pacman -S --needed nodejs npm" >&2
    exit 1
fi

make -C "$SCRIPT_DIR" PREFIX="$PREFIX" install

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "${PREFIX}/share/applications" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t "${PREFIX}/share/icons/hicolor" >/dev/null 2>&1 || true
fi

echo "Street Racers (Version 1) instalado en ${PREFIX}."
echo "Ejecútalo con: ${PREFIX}/bin/street-racers (o búscalo en tu lanzador de aplicaciones)."
