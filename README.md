# Street Racers (Version 1) — Arch Linux Edition

Juego de carreras callejeras **3D WebGL** empaquetado para correr de forma **nativa en Arch Linux** con ventana integrada (**GTK3 + WebKit2GTK-4.1**), compatible con **Wayland** (Hyprland, Sway, GNOME, KDE) y **X11** (i3, XFCE, etc.), sin Electron ni abrir pestañas de navegador.

Incluye 16 vehículos icónicos divididos en 4 categorías, taller de personalización estética y mecánica, 7 circuitos internacionales en Europa, América y Asia, audio Web Audio API sintetizado y recursos multimedia creados con IA.

![Portada de Street Racers (Version 1)](./public/assets/images/hero_cover.webp)

---

## Instalación en Arch Linux (Recomendado: `makepkg`)

Desde la carpeta del repositorio:

```bash
makepkg -si
```

Esto compila la aplicación (`npm run build`), ejecuta las pruebas (`tests/test_arch_runtime.py` y `scripts/verify_tracks.mjs`), genera el paquete nativo `.pkg.tar.zst`, instala automáticamente las dependencias oficiales (`python`, `python-gobject`, `gtk3`, `webkit2gtk-4.1`, `gst-plugins-base`, `gst-plugins-good`, `hicolor-icon-theme`) y registra el juego en `pacman`.

> **Tip opcional:** instala `gst-libav` (`sudo pacman -S --needed gst-libav`) para decodificar el tráiler introductorio MP4 (H.264/AAC) dentro de WebKit2GTK.

### Desinstalar (si usaste `makepkg`)

```bash
sudo pacman -R street-racers
```

---

## Instalación local sin `sudo` (alternativa)

Primero asegúrate de tener las dependencias en Arch:

```bash
sudo pacman -S --needed python python-gobject gtk3 webkit2gtk-4.1 gst-plugins-base gst-plugins-good gst-libav nodejs npm
```

Luego instala en `~/.local`:

```bash
chmod +x install.sh
./install.sh
```

Para desinstalar:

```bash
./install.sh --uninstall
```

---

## Cómo jugar

- Desde tu lanzador de aplicaciones (**rofi**, **wofi**, GNOME, KDE): busca **Street Racers (Version 1)**.
- Desde terminal:
  ```bash
  street-racers
  ```
- Opciones de línea de comandos:
  ```bash
  street-racers --fullscreen
  street-racers --performance              # Modo Rendimiento (ThinkPad T420 / Intel HD 3000)
  street-racers --ultra-low                # Máximo FPS (50% escala, 30 FPS, sin blur/partículas)
  street-racers --window-size 1366x768     # Resolución nativa ThinkPad T420 (o 1024x576)
  street-racers --car ferrari_f40 --track japan_tokyo --quick-race
  street-racers --car nissan_gtr34 --track monaco_harbor
  street-racers --mute
  street-racers --reset-save
  street-racers --list-cars
  street-racers --list-tracks
  street-racers --no-dmabuf                # Útil si usas GPU NVIDIA en Wayland
  street-racers --software-gl              # Forzar renderizado OpenGL por software
  street-racers --browser                  # Abrir en ventana Chromium/Firefox alternativa
  ```

### Modo Rendimiento (ThinkPad T420 / Intel HD 3000)

El juego incluye un menú de **Configuración** completo con 4 pestañas (**Pantalla**, **Gráficos y Rendimiento**, **Audio**, **Juego y Controles**) y perfiles de un clic:

- **Ultra Bajo (T420 Máx. FPS)**: escala 3D al 50%, 30 FPS, shaders Lambert rápidos, distancia 450 m, sin partículas, sin antialiasing ni blur UI.
- **Modo Rendimiento (ThinkPad T420)**: escala 3D al 65%, 45 FPS, shaders Lambert rápidos, escenario de baja densidad, distancia 650 m, sin blur (`backdrop-filter`) y contador de FPS activo.
- **Equilibrado / Calidad Alta**: iluminación PBR completa, escala 85% / 100%, antialiasing y efectos completos.

En **Arch Linux con ThinkPad T420** (GPU integrada Intel HD Graphics 3000), asegúrate de usar el driver Mesa `crocus` (`sudo pacman -S --needed mesa lib32-mesa`). El lanzador detecta automáticamente GPUs Intel Sandy Bridge (HD 2000/3000) para activar el **Modo Rendimiento** en el primer arranque y ajustar la compatibilidad DMABUF de WebKit2GTK. También puedes forzarlo en cualquier momento desde las acciones del ícono del menú de aplicaciones (**Modo Rendimiento (ThinkPad T420)**) o con `street-racers --performance`.

> **Nota para Wayland + NVIDIA / Intel Gen6:** el lanzador detecta automáticamente sesiones Wayland con driver NVIDIA o GPUs Intel Sandy Bridge y activa `WEBKIT_DISABLE_DMABUF_RENDERER=1`. Si deseas forzar DMABUF manualmente puedes exportar `STREET_RACERS_FORCE_DMABUF=1`, o usar `street-racers --no-dmabuf` / `street-racers --browser`.

### Persistencia y videos grabados (XDG)

- Progreso, créditos, autos personalizados, ajustes y récords (guardado atómico independiente del puerto): `~/.local/share/street-racers/save.json`
- Caché WebKit: `~/.cache/street-racers/`
- Clips `.webm` / `.mp4` grabados en carrera (`REC`): `~/Videos/` (o `~/Downloads/` como respaldo)

---

## Características Principales

- **16 Vehículos Seleccionables e Identificables Visualmente**:
  - **American Muscle (4)**: *Camaro ZL1 Apex*, *Mustang GT500 Cobra*, *Charger Hellcat Widebody*, *Challenger Demon 170*.
  - **Leyendas JDM de Japón (5)**: *Toyota 86 GT Drift*, *Supra MK4 Twin-Turbo*, *Skyline GT-R R34 Spec*, *Honda NSX-R Type*, *Mazda RX-7 FD Spirit*.
  - **Exóticos Italianos (4)**: *Ferrari 488 Pista*, *Ferrari F40 Competizione*, *Aventador SVJ V12*, *Huracán STO Corsa*.
  - **Ingeniería Alemana (3)**: *Mercedes-AMG GT R*, *BMW M4 GT Motorsport*, *Audi R8 V10 Performance*.
- **Personalización Estética Completa (en vivo 3D)**:
  - Pintura con paleta + selector libre (`Brillante`, `Metálico`, `Mate`, `Cromo`), 7 diseños de franjas, alerones, splitters/canards, cofres/tomas, faldones/widebody, 5 estilos de rines, color de rines y pinzas de freno, escapes, color de llama de nitro, neón inferior y polarizado.
- **Mejoras de Rendimiento (6 × 5 niveles)**:
  - Motor, Aceleración / Caja, Inducción / Turbo, Sistema Nitro (NOS), Frenos y Suspensión/Llantas con telemetría en vivo, **Clase PI (B / A / S / X)** y botón Sandbox (`+$100,000`) en Ajustes.
- **7 Pistas Internacionales en 3 Continentes**:
  - **Europa**: *Italia (Costa de Amalfi & Monza)*, *Alemania (Selva Negra GP)*, *Mónaco (Puerto de Montecarlo con túnel y yates)*.
  - **América**: *Estados Unidos (Miami Ocean Drive)*, *Brasil (Colinas de Interlagos)*.
  - **Asia**: *Japón (Autopista Wangan, Tokio con lluvia nocturna y Torre de Tokio)*, *Singapur (Marina Bay Nocturno con noria giratoria)*.
- **Audio, Video y Recursos IA**:
  - 12 imágenes WebP 16:9, tráiler introductorio MP4 H.264/AAC (`public/assets/video/intro_trailer.mp4`), fanfarria WAV de victoria, 4 timbres de motor Web Audio API, radio procedural de 3 estaciones y grabadora `.webm` en vivo.

---

## Controles

| Tecla | Acción |
| --- | --- |
| `W` / `↑` | Acelerar |
| `S` / `↓` | Frenar / Reversa |
| `A` / `D` o `←` / `→` | Girar |
| `ESPACIO` | Freno de mano / Derrape (recarga Nitro) |
| `SHIFT` / `N` | Activar Nitro (NOS) |
| `C` | Cambiar cámara (4 modos) |
| `R` | Recuperar vehículo a la pista |
| `M` | Siguiente estación de radio |
| `ESC` | Pausa |
| `F11` | Pantalla completa |
| `Ctrl + Q` | Salir (en ventana nativa Arch Linux) |

---

## Desarrollo Web y Pruebas

```bash
npm install
npm run dev       # Servidor de desarrollo Vite
make build        # Compilar dist/
make test         # Pruebas unitarias Python + verificación matemática de las 7 pistas
make run          # Ejecutar ventana nativa desde el repo
```
