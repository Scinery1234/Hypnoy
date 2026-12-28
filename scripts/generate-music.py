#!/usr/bin/env python3
"""Generate Hypnoy's original background loops into public/music/.

Everything here is synthesised from scratch (no samples), so the tracks carry
no third-party licence. Needs numpy and ffmpeg:

    python3 scripts/generate-music.py

Every sound is built to be exactly periodic over LOOP_SECONDS: noise is shaped
in the frequency domain, slow movement uses whole cycles per loop, and reverb is
a circular convolution. The file holds one loop plus PAD_SECONDS of the same
signal on each side, so the player can loop anywhere inside it without a click,
whatever padding an MP3 decoder adds. Keep the constants in step with
src/lib/backgroundMusic.js.
"""
import pathlib
import re
import subprocess

import numpy as np

SR = 44100
LOOP_SECONDS = 96
PAD_SECONDS = 1
TARGET_LUFS = -24.0
N = SR * LOOP_SECONDS
T = np.arange(N) / SR
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "music"


def shaped_noise(rng, shape):
    """Periodic noise whose spectrum follows shape(frequency)."""
    freqs = np.fft.rfftfreq(N, 1 / SR)
    spectrum = shape(np.maximum(freqs, 1.0)) * np.exp(2j * np.pi * rng.random(freqs.size))
    spectrum[freqs < 20] = 0
    signal = np.fft.irfft(spectrum, N)
    return signal / signal.std()


def lfo(cycles, phase=0.0):
    """A 0..1 sine with a whole number of cycles per loop."""
    return 0.5 - 0.5 * np.cos(2 * np.pi * (cycles * np.arange(N) / N + phase))


def reverb(signal, rng, seconds, brightness):
    """Circular convolution with a decaying, darkened noise tail."""
    length = int(SR * seconds)
    t = np.arange(length) / SR
    tail = rng.standard_normal(length) * np.exp(-6.0 * t / seconds)
    tail[: int(0.02 * SR)] *= np.linspace(0, 1, int(0.02 * SR))
    spectrum = np.fft.rfft(tail, N)
    freqs = np.fft.rfftfreq(N, 1 / SR)
    spectrum *= 1 / (1 + (freqs / brightness) ** 2)
    wet = np.fft.irfft(np.fft.rfft(signal) * spectrum, N)
    return wet * (signal.std() / (wet.std() + 1e-12))


def add_wrapped(target, start, note):
    """Mix a note in, wrapping its tail around to the start of the loop."""
    index = (int(start * SR) + np.arange(note.size)) % N
    np.add.at(target, index, note)


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def ocean(rng):
    """Slow overlapping swells: a dark rumble with foam on each crest."""
    out = []
    for side in (0.0, 0.02):
        rumble = shaped_noise(rng, lambda f: f**-0.9 / (1 + (f / 350) ** 2))
        wash = shaped_noise(rng, lambda f: f**-0.5 / (1 + (f / 1400) ** 2))
        foam = shaped_noise(rng, lambda f: 1 / (1 + (900 / f) ** 4) / (1 + (f / 5000) ** 2))
        swell = 0.6 * lfo(9, side) ** 2 + 0.4 * lfo(7, 0.37 + side) ** 2
        out.append(
            (0.35 + 0.4 * swell) * rumble
            + (0.12 + 0.75 * swell) * wash
            + 0.16 * swell**2.5 * foam
        )
    return np.stack(out)


def rain(rng):
    """Steady soft rain with a few close droplets."""
    out = []
    for side in (0.0, 0.25):
        bed = shaped_noise(rng, lambda f: f**-0.35 / (1 + (250 / f) ** 2) / (1 + (f / 4500) ** 2))
        low = shaped_noise(rng, lambda f: f**-0.8 / (1 + (f / 300) ** 2))
        out.append((0.8 + 0.2 * lfo(2, side)) * bed + 0.4 * low)
    out = np.stack(out)
    drops = np.zeros((2, N))
    t = np.arange(int(0.06 * SR)) / SR
    for start in rng.random(LOOP_SECONDS * 7) * LOOP_SECONDS:
        pitch = rng.uniform(900, 2600)
        drop = np.sin(2 * np.pi * pitch * t * (1 + 1.2 * t)) * np.exp(-t * rng.uniform(70, 160))
        drop *= np.minimum(1, t / 0.002) * rng.uniform(0.05, 0.35)
        pan = rng.random()
        add_wrapped(drops[0], start, drop * np.sqrt(1 - pan))
        add_wrapped(drops[1], start, drop * np.sqrt(pan))
    wet = np.stack([reverb(ch, rng, 1.2, 3000) for ch in drops])
    return out + 1.2 * drops + 0.9 * wet


def pad(rng, chords, partials):
    """Slow chords of detuned sines, each melting into the next."""
    out = np.zeros((2, N))
    span = LOOP_SECONDS / len(chords)
    length = int(span * 1.9 * SR)
    t = np.arange(length) / SR
    envelope = np.sin(np.pi * np.arange(length) / length) ** 1.5
    for i, chord in enumerate(chords):
        for midi in chord:
            for channel in out:
                voice = np.zeros(length)
                for detune in (-0.05, 0.0, 0.05):
                    f = hz(midi + detune + rng.uniform(-0.015, 0.015))
                    for k, level in enumerate(partials, start=1):
                        voice += level * np.sin(2 * np.pi * (f * k * t + rng.random()))
                shimmer = 1 + 0.18 * np.sin(2 * np.pi * (rng.uniform(0.06, 0.16) * t + rng.random()))
                gain = (hz(48) / hz(midi)) ** 0.45
                add_wrapped(channel, i * span, voice * shimmer * envelope * gain)
    return out


def drift(rng):
    """Warm, slow chords with sparse soft bells."""
    chords = [
        [38, 45, 54, 57, 64],  # Dmaj9
        [35, 42, 54, 57, 62],  # Bm7
        [31, 43, 50, 59, 66],  # Gmaj7
        [33, 45, 52, 59, 64],  # Asus2
    ]
    dry = pad(rng, chords, partials=(1.0, 0.28, 0.09, 0.03))
    bells = np.zeros((2, N))
    t = np.arange(6 * SR) / SR
    scale = [66, 69, 71, 74, 76, 78]
    start = 5.0
    while start < LOOP_SECONDS - 4:
        f = hz(rng.choice(scale))
        note = np.sin(2 * np.pi * f * t) * np.exp(-0.9 * t)
        note += 0.18 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-1.8 * t)
        note *= np.minimum(1, t / 0.03) * np.minimum(1, (6 - t) / 0.5) * rng.uniform(0.5, 0.9)
        pan = rng.uniform(0.25, 0.75)
        add_wrapped(bells[0], start, note * np.sqrt(1 - pan))
        add_wrapped(bells[1], start, note * np.sqrt(pan))
        start += rng.uniform(4.5, 8.5)
    mix = dry / dry.std() + 0.32 * bells / bells.std()
    wet = np.stack([reverb(ch, rng, 5.0, 1800) for ch in mix])
    return 0.6 * mix + 0.7 * wet


def stillness(rng):
    """A low drone with singing bowls, one long strike at a time."""
    drone = pad(rng, [[33, 40, 45, 52]] * 3, partials=(1.0, 0.35, 0.12, 0.05))
    bowls = np.zeros((2, N))
    t = np.arange(18 * SR) / SR
    for i, midi in enumerate((57, 64, 52, 59, 57, 64)):
        f = hz(midi)
        for channel, offset in zip(bowls, (0.0, 0.35)):
            strike = np.zeros(t.size)
            # Bowl partials are inharmonic, and each beats slowly with its twin.
            for ratio, level, decay in ((1, 1.0, 0.22), (2.71, 0.4, 0.4), (5.15, 0.12, 0.8)):
                for beat in (0.0, 0.55 * ratio):
                    strike += level * np.exp(-decay * t) * np.sin(2 * np.pi * (f * ratio + beat) * t + offset)
            strike *= np.minimum(1, t / 0.04) * np.minimum(1, (18 - t) / 2)
            add_wrapped(channel, 3 + i * LOOP_SECONDS / 6, strike)
    mix = 0.8 * drone / drone.std() + 0.7 * bowls / bowls.std()
    wet = np.stack([reverb(ch, rng, 6.0, 1500) for ch in mix])
    return 0.65 * mix + 0.6 * wet


def encode(name, stereo):
    stereo = stereo / np.abs(stereo).max() * 0.5
    pad_n = PAD_SECONDS * SR
    padded = np.concatenate([stereo[:, -pad_n:], stereo, stereo[:, :pad_n]], axis=1)
    raw = padded.T.astype("<f4").tobytes()
    source = ["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0"]
    report = subprocess.run(
        ["ffmpeg", "-hide_banner", *source, "-af", "ebur128", "-f", "null", "-"],
        input=raw, capture_output=True, check=True,
    ).stderr.decode()
    loudness = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", report)[-1])
    path = OUT / f"{name}.mp3"
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *source,
         "-af", f"volume={TARGET_LUFS - loudness}dB",
         "-c:a", "libmp3lame", "-b:a", "112k", str(path)],
        input=raw, check=True,
    )
    print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for seed, track in enumerate((drift, stillness, ocean, rain), start=1):
        encode(track.__name__, track(np.random.default_rng(seed)))
