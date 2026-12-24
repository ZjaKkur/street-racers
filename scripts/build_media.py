"""Synthesize stereo WAV audio themes and compile the MP4 intro trailer."""
import math
import random
import struct
import subprocess
import wave
from pathlib import Path

ROOT = Path("/home/antigravity/street-racers")
IMG_DIR = ROOT / "public/assets/images"
AUDIO_DIR = ROOT / "public/assets/audio"
VIDEO_DIR = ROOT / "public/assets/video"

SR = 44100


def clamp(v: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return lo if v < lo else hi if v > hi else v


def write_stereo_wav(path: Path, left: list[float], right: list[float]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        frames = bytearray()
        for l_val, r_val in zip(left, right):
            li = int(clamp(l_val, -0.98, 0.98) * 32767)
            ri = int(clamp(r_val, -0.98, 0.98) * 32767)
            frames += struct.pack("<hh", li, ri)
        wf.writeframes(bytes(frames))


def build_intro_theme(out_path: Path) -> None:
    dur = 12.0
    n = int(SR * dur)
    left = [0.0] * n
    right = [0.0] * n
    rng = random.Random(42)

    bpm = 128.0
    beat_sec = 60.0 / bpm
    bass_notes = [55.0, 55.0, 65.41, 73.42, 49.0, 49.0, 61.74, 65.41]  # A1-C2-D2 / G1-B1-C2
    arp_notes = [220.0, 261.63, 329.63, 440.0, 392.0, 329.63, 293.66, 329.63]

    eng_phase = 0.0
    for i in range(n):
        t = i / SR
        beat = t / beat_sec
        step = int(beat * 2.0)  # eighth notes
        step_t = (beat * 2.0 - step) * (beat_sec * 0.5)
        bar_idx = int(beat / 4.0) % len(bass_notes)

        # Fade in/out envelope
        env = 1.0
        if t < 0.35:
            env = t / 0.35
        elif t > dur - 0.8:
            env = max(0.0, (dur - t) / 0.8)

        # Driving synthwave kick on every beat
        beat_phase = beat % 1.0
        kick_t = beat_phase * beat_sec
        kick = 0.0
        if kick_t < 0.22:
            kf = 145.0 * math.exp(-kick_t * 24.0) + 46.0
            kick = math.sin(2.0 * math.pi * kf * kick_t) * math.exp(-kick_t * 14.0) * 0.55

        # Crisp snare on beats 2 and 4
        snare = 0.0
        bar_beat = int(beat) % 4
        if bar_beat in (1, 3) and kick_t < 0.16:
            noise = rng.uniform(-1.0, 1.0)
            snare = (noise * 0.4 + math.sin(2.0 * math.pi * 190.0 * kick_t) * 0.25) * math.exp(-kick_t * 22.0)

        # Hi-hat on eighth notes
        hat = 0.0
        if step_t < 0.055:
            hat = rng.uniform(-1.0, 1.0) * math.exp(-step_t * 68.0) * 0.12

        # Saw-ish pulsing bassline
        bf = bass_notes[(bar_idx * 2 + (step // 4)) % len(bass_notes)]
        bass_saw = 2.0 * ((bf * t) % 1.0) - 1.0
        bass_sub = math.sin(2.0 * math.pi * bf * 0.5 * t)
        bass_env = 0.55 + 0.45 * math.exp(-step_t * 12.0)
        sidechain = 0.32 + 0.68 * min(1.0, kick_t / 0.14)
        bass = (bass_saw * 0.32 + bass_sub * 0.48) * bass_env * sidechain * 0.34

        # Stereo shimmer arpeggio
        af = arp_notes[step % len(arp_notes)] * (2.0 if (int(beat) >= 16) else 1.0)
        arp_env = math.exp(-step_t * 11.0)
        arp_l = math.sin(2.0 * math.pi * af * t + math.sin(2.0 * math.pi * af * 2.0 * t) * 0.2) * arp_env * 0.14
        arp_r = math.sin(2.0 * math.pi * af * 1.003 * t + 0.4) * arp_env * 0.14

        # Rising V8/turbo engine sweep during intro (0.4s -> 3.6s) and mid-swell (7.5s -> 10.2s)
        eng = 0.0
        if 0.3 <= t <= 3.8:
            p = (t - 0.3) / 3.5
            rpm_f = 58.0 + 185.0 * (p ** 1.35)
            eng_phase += rpm_f / SR
            env_e = math.sin(p * math.pi) * 0.22
            eng = (math.sin(2.0 * math.pi * eng_phase) + 0.55 * math.sin(4.0 * math.pi * eng_phase) + 0.25 * math.sin(6.0 * math.pi * eng_phase)) * env_e
        elif 7.4 <= t <= 10.3:
            p = (t - 7.4) / 2.9
            rpm_f = 95.0 + 195.0 * p
            eng_phase += rpm_f / SR
            env_e = math.sin(p * math.pi) * 0.19
            eng = (math.sin(2.0 * math.pi * eng_phase) + 0.6 * math.sin(4.0 * math.pi * eng_phase)) * env_e

        # Wide warm pad chord
        pad_freqs = [220.0, 261.63, 329.63] if (int(beat) % 16 < 8) else [196.0, 246.94, 293.66]
        pad_l = sum(math.sin(2.0 * math.pi * f * t) for f in pad_freqs) * 0.032
        pad_r = sum(math.sin(2.0 * math.pi * (f * 1.004) * t) for f in pad_freqs) * 0.032

        mono = kick + snare * 0.72 + hat + bass + eng
        left[i] = (mono + arp_l + pad_l) * env
        right[i] = (mono + arp_r + pad_r) * env

    write_stereo_wav(out_path, left, right)
    print(f"OK {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)")


def build_victory_fanfare(out_path: Path) -> None:
    dur = 4.0
    n = int(SR * dur)
    left = [0.0] * n
    right = [0.0] * n

    chords = [
        (0.0, 0.45, [261.63, 329.63, 392.00, 523.25]),  # C major hit
        (0.45, 0.45, [293.66, 369.99, 440.00, 587.33]),  # D major lift
        (0.90, 3.10, [329.63, 415.30, 493.88, 659.25]),  # E major triumphant resolve
    ]

    for i in range(n):
        t = i / SR
        val_l = 0.0
        val_r = 0.0
        for start, length, freqs in chords:
            if start <= t < start + length:
                lt = t - start
                att = min(1.0, lt / 0.04)
                rel = math.exp(-max(0.0, lt - 0.12) * (2.6 if length < 1.0 else 0.95))
                env = att * rel
                for idx, f in enumerate(freqs):
                    det = 1.0 + (idx - 1.5) * 0.002
                    s1 = math.sin(2.0 * math.pi * f * t) + 0.35 * math.sin(4.0 * math.pi * f * t)
                    s2 = math.sin(2.0 * math.pi * f * det * t) + 0.35 * math.sin(4.0 * math.pi * f * det * 2.0 * t)
                    val_l += s1 * env * 0.12
                    val_r += s2 * env * 0.12

        # Sparkle high chime sweep
        if 0.9 <= t <= 2.6:
            nt = t - 0.9
            arp_idx = min(4, int(nt / 0.14))
            nf = [659.25, 830.61, 987.77, 1318.51, 1661.22][arp_idx]
            lt = nt - arp_idx * 0.14
            chime = math.sin(2.0 * math.pi * nf * t) * math.exp(-lt * 6.0) * 0.12
            val_l += chime * 0.9
            val_r += chime * 1.1

        left[i] = val_l
        right[i] = val_r

    write_stereo_wav(out_path, left, right)
    print(f"OK {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)")


def compile_intro_trailer(audio_path: Path, out_mp4: Path) -> None:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    clips = [
        ("hero_cover.webp", 1.0, 1.08),
        ("div_muscle.webp", 1.06, 1.0),
        ("div_jdm.webp", 1.0, 1.09),
        ("div_italian.webp", 1.08, 1.0),
        ("track_singapore.webp", 1.0, 1.10),
        ("track_monaco.webp", 1.08, 1.01),
    ]
    # Each clip lasts 2.35s with 0.42s xfade -> total duration ~ 6*2.35 - 5*0.42 = 12.0s
    clip_dur = 2.35
    xfade_dur = 0.42
    fps = 30
    frames_per_clip = int(round(clip_dur * fps))

    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    for name, _, _ in clips:
        cmd += ["-loop", "1", "-t", str(clip_dur), "-i", str(IMG_DIR / name)]
    cmd += ["-i", str(audio_path)]

    filter_parts = []
    for idx, (_, z0, z1) in enumerate(clips):
        z_expr = f"{z0:.3f}+({z1 - z0:.3f})*on/{frames_per_clip}"
        filter_parts.append(
            f"[{idx}:v]scale=1600:900:force_original_aspect_ratio=increase,"
            f"crop=1600:900,"
            f"zoompan=z='{z_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d={frames_per_clip}:s=1280x720:fps={fps},"
            f"setsar=1,format=yuv420p[v{idx}]"
        )

    prev = "v0"
    offset = clip_dur - xfade_dur
    transitions = ["fadeblack", "wipeleft", "fade", "smoothleft", "fade"]
    for idx in range(1, len(clips)):
        out_label = f"xf{idx}" if idx < len(clips) - 1 else "vraw"
        tr = transitions[(idx - 1) % len(transitions)]
        filter_parts.append(
            f"[{prev}][v{idx}]xfade=transition={tr}:duration={xfade_dur:.2f}:offset={offset:.2f}[{out_label}]"
        )
        prev = out_label
        offset += clip_dur - xfade_dur

    # Subtle fade in/out to black at start and end
    filter_parts.append(
        "[vraw]fade=t=in:st=0:d=0.45,fade=t=out:st=11.2:d=0.80,format=yuv420p[vout]"
    )

    cmd += [
        "-filter_complex",
        ";".join(filter_parts),
        "-map",
        "[vout]",
        "-map",
        f"{len(clips)}:a",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "26",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        "-shortest",
        str(out_mp4),
    ]

    subprocess.run(cmd, check=True)
    size_mb = out_mp4.stat().st_size / (1024 * 1024)
    print(f"OK {out_mp4.name} ({size_mb:.2f} MB)")


def main() -> None:
    intro_wav = AUDIO_DIR / "intro_theme.wav"
    victory_wav = AUDIO_DIR / "victory_fanfare.wav"
    trailer_mp4 = VIDEO_DIR / "intro_trailer.mp4"
    build_intro_theme(intro_wav)
    build_victory_fanfare(victory_wav)
    compile_intro_trailer(intro_wav, trailer_mp4)


if __name__ == "__main__":
    main()
