# Maintainer: Street Racers Contributors
pkgname=street-racers
pkgver=1.0.0
pkgrel=1
pkgdesc="Native GTK3 + WebKit2GTK 3D racing game with 16 cars (Muscle, JDM, Italian, German), tuning, 7 global tracks, and synth audio"
arch=('any')
url="https://github.com/ZjaKkur/street-racers"
license=('MIT')
depends=(
    'python'
    'python-gobject'
    'gtk3'
    'webkit2gtk-4.1'
    'gst-plugins-base'
    'gst-plugins-good'
    'hicolor-icon-theme'
)
makedepends=(
    'nodejs'
    'npm'
)
optdepends=(
    'gst-libav: reproducción H.264/AAC del tráiler introductorio MP4'
    'pipewire-pulse: audio recomendado en Arch Linux'
    'chromium: modo ventana alternativa usando --browser'
)
source=()

build() {
    cd "$startdir"
    make build
}

check() {
    cd "$startdir"
    make test
}

package() {
    cd "$startdir"
    make DESTDIR="$pkgdir" PREFIX=/usr install
    install -Dm644 LICENSE "$pkgdir/usr/share/licenses/$pkgname/LICENSE"
}
