# Street Racers (Version 1)

Juego de carreras callejeras **3D WebGL** construido con **Three.js**, **Vite**, **Vanilla CSS** y **Web Audio API**, con interfaz en español, personalización estética y mecánica completa, 16 vehículos icónicos divididos en 4 categorías y 7 circuitos internacionales en Europa, América y Asia.

![Portada de Street Racers (Version 1)](./public/assets/images/hero_cover.webp)

---

## Características Principales

- **GUI Estilo Motorsport**: Pantallas completas para Inicio, Garaje 3D interactivo (giro 360° y zoom), Taller de Personalización, Selector de Pistas Mundiales, Pantalla de Carga, HUD de carrera (tacómetro analógico/digital, marcha, medidor de nitro y minimapa en vivo) y Podio de Resultados.
- **16 Vehículos Seleccionables e Identificables Visualmente**:
  - **American Muscle (4)**:
    - *Camaro ZL1 Apex* (V8 6.2L Supercargado)
    - *Mustang GT500 Cobra* (V8 5.2L Predator SC)
    - *Charger Hellcat Widebody* (V8 6.2L HEMI SC)
    - *Challenger Demon 170* (V8 6.2L Drag SC)
  - **Leyendas JDM de Japón (5)**:
    - *Toyota 86 GT Drift* (Boxer 2.4L)
    - *Supra MK4 Twin-Turbo* (3.0L I6 2JZ Biturbo)
    - *Skyline GT-R R34 Spec* (2.6L I6 RB26 Biturbo AWD)
    - *Honda NSX-R Type* (V6 3.2L VTEC Central)
    - *Mazda RX-7 FD Spirit* (Rotativo 13B Biturbo)
  - **Exóticos Italianos (4)**:
    - *Ferrari 488 Pista* (V8 3.9L Biturbo Central)
    - *Ferrari F40 Competizione* (V8 2.9L Biturbo)
    - *Aventador SVJ V12* (V12 6.5L Atmosférico AWD)
    - *Huracán STO Corsa* (V10 5.2L Atmosférico)
  - **Ingeniería Alemana (3)**:
    - *Mercedes-AMG GT R* (V8 4.0L Biturbo)
    - *BMW M4 GT Motorsport* (3.0L I6 S58 Biturbo AWD)
    - *Audi R8 V10 Performance* (V10 5.2L Central Quattro)
- **Personalización Estética Completa (en tiempo real 3D)**:
  - Pintura principal con paleta y selector libre de color (`Brillante`, `Metálico`, `Mate`, `Cromo`).
  - Diseños y franjas (`Limpio`, `Franjas Dobles`, `Franja Central GT`, `Franjas Laterales`, `Cofre Carbono`, `Bitono Racing`, `Tri-Franja Motorsport`).
  - Aditamientos aerodinámicos: alerones (`De Fábrica`, `Cola de Pato`, `Alerón GT Carbono`, `Doble Drift`, `Wing Competición`), splitters/canards, cofres y tomas de aire, faldones/widebody.
  - 5 estilos de rines + color de rines y pinzas de freno, escape, color de llama de nitro, luz neón inferior (*underglow*) y polarizado de vidrios.
- **Mejoras de Rendimiento (6 subsistemas × 5 niveles)**:
  - Motor, Aceleración / Caja, Inducción / Turbo, Sistema Nitro (NOS), Frenos y Suspensión/Llantas con vista previa de mejora en telemetría y cálculo de **Clase PI (B / A / S / X)**.
  - Guardado automático en `localStorage` + botón Sandbox (`+ $100,000 Créditos`) en Ajustes.
- **7 Pistas Internacionales en 3 Continentes**:
  - **Europa**: *Italia — Costa de Amalfi & Monza*, *Alemania — Selva Negra GP*, *Mónaco — Puerto de Montecarlo* (con túnel costero iluminado y yates).
  - **América**: *Estados Unidos — Miami Ocean Drive* (puente atirantado y hoteles Art-Deco), *Brasil — Colinas de Interlagos*.
  - **Asia**: *Japón — Autopista Wangan, Tokio* (noche lluviosa, rascacielos de neón y Torre de Tokio), *Singapur — Marina Bay Nocturno* (noria gigante iluminada giratoria y skyline).
- **Audio, Video y Recursos IA**:
  - **12 obras visuales 16:9** optimizadas en WebP (`public/assets/images/`).
  - **Tráiler introductorio MP4 H.264/AAC** (`public/assets/video/intro_trailer.mp4`) reproducible desde el menú principal.
  - **Síntesis de Audio en tiempo real (Web Audio API)** con 4 perfiles de motor distintos (*V8 Muscle*, *JDM Turbo*, *Exótico Italiano*, *GT Alemán*), derrape de neumáticos, inyección nitro, impactos, fanfarria WAV de victoria y **Radio de Carreras con 3 estaciones** (*Tokyo Phonk*, *Miami Synth*, *Euro Techno*).
  - **Grabadora de Video WebM integrada**: Botón `REC` en plena carrera para grabar tu propia corrida con audio y descargar el archivo `.webm` desde la pantalla de resultados.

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

También incluye controles táctiles automáticos para pantallas móviles/tablets.

---

## Instalación y Uso Local

```bash
npm install
npm run dev
```

Para compilar la versión de producción:

```bash
npm run build
npm run preview
```

### Scripts de Verificación

- Verificar geometría de las 7 pistas (0 auto-intersecciones y radios seguros):
  ```bash
  node scripts/verify_tracks.mjs
  ```
- Regenerar assets multimedia WebP / WAV / MP4 (requiere Python 3, Pillow y ffmpeg):
  ```bash
  python3 scripts/convert_assets.py
  python3 scripts/build_media.py
  ```

---

## Tecnologías

- **Three.js** (`^0.170.0`) — Motor 3D WebGL
- **Vite** (`^6.0.0`) — Dev server y empaquetador
- **Vanilla CSS** — Sistema de diseño motorsport responsivo
- **Web Audio API & MediaRecorder API** — Motores, radio y grabación WebM en vivo
