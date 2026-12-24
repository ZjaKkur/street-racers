"""Convert generated AI artwork images to optimized 1280x720 WebP files."""
from pathlib import Path
from PIL import Image, ImageOps

ARTIFACT_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/6ad1cfba-d4c5-49d8-875c-d5c043e7a2c0"
)
OUT_DIR = Path("/home/antigravity/street-racers/public/assets/images")
TARGET_SIZE = (1280, 720)

ASSET_NAMES = [
    "hero_cover",
    "div_muscle",
    "div_jdm",
    "div_italian",
    "div_german",
    "track_italy",
    "track_germany",
    "track_monaco",
    "track_usa",
    "track_brazil",
    "track_japan",
    "track_singapore",
]


def find_source(prefix: str) -> Path:
    candidates = sorted(
        [
            p
            for p in ARTIFACT_DIR.iterdir()
            if p.is_file()
            and p.name.startswith(prefix + "_")
            and p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
        ],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if not candidates:
        raise FileNotFoundError(f"Missing generated image for prefix: {prefix}")
    return candidates[0]


def build_tokyo_fallback(dst: Path) -> None:
    """Create a rich rain-slicked Tokyo Wangan night card using our Tokyo skyline photo."""
    from PIL import ImageDraw, ImageEnhance, ImageFilter
    import math, random

    w, h = TARGET_SIZE
    jdm_src = find_source("div_jdm")
    with Image.open(jdm_src) as img:
        base = ImageOps.fit(img.convert("RGB"), (w, h), method=Image.Resampling.LANCZOS)

    # Crop upper Tokyo skyline half and stretch subtly for a dramatic horizon
    skyline = base.crop((0, 0, w, int(h * 0.56))).resize((w, int(h * 0.62)), Image.Resampling.LANCZOS)
    skyline = ImageEnhance.Color(skyline).enhance(1.35)
    skyline = ImageEnhance.Contrast(skyline).enhance(1.22)
    skyline = ImageEnhance.Brightness(skyline).enhance(0.86)

    canvas = Image.new("RGB", (w, h), (7, 10, 18))
    canvas.paste(skyline, (0, 0))

    # Draw subtle glowing Tokyo-style red lattice tower in distance
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    tx, base_y, top_y = int(w * 0.72), int(h * 0.56), int(h * 0.14)
    tower_pts = [
        (tx - 38, base_y),
        (tx - 10, int(h * 0.34)),
        (tx - 3, top_y),
        (tx + 3, top_y),
        (tx + 10, int(h * 0.34)),
        (tx + 38, base_y),
    ]
    od.polygon(tower_pts, fill=(220, 42, 42, 90))
    od.line([(tx - 38, base_y), (tx - 3, top_y), (tx + 38, base_y)], fill=(255, 110, 80, 220), width=3)
    od.line([(tx - 20, int(h * 0.44)), (tx + 20, int(h * 0.44))], fill=(255, 220, 180, 210), width=4)
    od.line([(tx - 11, int(h * 0.31)), (tx + 11, int(h * 0.31))], fill=(255, 240, 200, 220), width=3)
    od.ellipse((tx - 65, top_y + 10, tx + 65, base_y - 40), fill=(255, 70, 50, 45))

    # Horizon reflection haze
    for y in range(int(h * 0.46), int(h * 0.62)):
        t = (y - h * 0.46) / (h * 0.16)
        od.line([(0, y), (w, y)], fill=(12, 18, 34, int(t * 210)))

    # Wet elevated expressway roadbed converging to vanishing point
    vp_x, vp_y = int(w * 0.46), int(h * 0.53)
    road_poly = [(vp_x - 36, vp_y), (vp_x + 36, vp_y), (w + 180, h), (-180, h)]
    od.polygon(road_poly, fill=(14, 18, 26, 255))

    # Subtle mirrored skyline reflection inside wet asphalt
    refl = skyline.transpose(Image.Transpose.FLIP_TOP_BOTTOM).resize((w, int(h * 0.47)), Image.Resampling.LANCZOS)
    refl = refl.filter(ImageFilter.GaussianBlur(radius=6))
    refl_rgba = refl.convert("RGBA")
    refl_rgba.putalpha(62)
    canvas = Image.alpha_composite(canvas.convert("RGBA"), overlay)
    canvas.alpha_composite(refl_rgba, (0, int(h * 0.53)))

    d2 = ImageDraw.Draw(canvas, "RGBA")
    # Guardrails
    d2.line([(vp_x - 36, vp_y), (-160, h)], fill=(150, 168, 190, 210), width=5)
    d2.line([(vp_x + 36, vp_y), (w + 160, h)], fill=(150, 168, 190, 210), width=5)
    # Dashed cyan/white lane markers
    for k in range(1, 14):
        p0 = (k / 14.0) ** 2.1
        p1 = ((k + 0.52) / 14.0) ** 2.1
        y0 = int(vp_y + (h - vp_y) * p0)
        y1 = int(vp_y + (h - vp_y) * p1)
        for lane in (-0.33, 0.33):
            x0 = int(vp_x + lane * (w * 0.62) * p0)
            x1 = int(vp_x + lane * (w * 0.62) * p1)
            d2.line([(x0, y0), (x1, y1)], fill=(235, 244, 255, 210), width=max(1, int(5 * p1)))

    # Amber highway streetlamps and wet glow streaks
    for k in range(1, 9):
        p = (k / 8.5) ** 2.2
        y = int(vp_y + (h - vp_y) * p)
        lx = int(vp_x - 38 - (w * 0.56) * p)
        rx = int(vp_x + 38 + (w * 0.56) * p)
        pole_h = int(18 + 190 * p)
        for px, side in ((lx, 1), (rx, -1)):
            d2.line([(px, y), (px, y - pole_h)], fill=(80, 92, 110, 220), width=max(1, int(4 * p)))
            gx = px + side * int(10 + 48 * p)
            gy = y - pole_h
            r = int(8 + 26 * p)
            d2.ellipse((gx - r * 2, gy - r, gx + r * 2, gy + r), fill=(255, 175, 70, 85))
            d2.ellipse((gx - r // 2, gy - r // 3, gx + r // 2, gy + r // 3), fill=(255, 235, 185, 240))
            # Wet light reflection streak on asphalt
            d2.ellipse((gx - r, y - 4, gx + r, y + int(42 * p) + 8), fill=(255, 150, 55, 58))

    # Motion-blurred neon red/cyan light streaks along lanes
    d2.line([(vp_x - 8, vp_y + 8), (int(w * 0.14), h)], fill=(255, 45, 70, 145), width=7)
    d2.line([(vp_x + 12, vp_y + 8), (int(w * 0.78), h)], fill=(0, 212, 255, 110), width=5)

    # Light rain streaks
    rng = random.Random(101)
    for _ in range(180):
        rx = rng.randint(0, w)
        ry = rng.randint(0, h)
        rl = rng.randint(14, 34)
        d2.line([(rx, ry), (rx - 4, ry + rl)], fill=(200, 225, 255, 38), width=1)

    canvas.convert("RGB").save(dst, "WEBP", quality=86, method=6)
    print(f"OK {dst.name} ({dst.stat().st_size / 1024:.1f} KB) <- Tokyo skyline composite")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name in ASSET_NAMES:
        dst = OUT_DIR / f"{name}.webp"
        try:
            src = find_source(name)
        except FileNotFoundError:
            if name == "track_japan":
                build_tokyo_fallback(dst)
                continue
            raise
        with Image.open(src) as img:
            rgb = img.convert("RGB")
            fitted = ImageOps.fit(rgb, TARGET_SIZE, method=Image.Resampling.LANCZOS)
            fitted.save(dst, "WEBP", quality=86, method=6)
        size_kb = dst.stat().st_size / 1024.0
        print(f"OK {name}.webp ({size_kb:.1f} KB) <- {src.name}")


if __name__ == "__main__":
    main()
