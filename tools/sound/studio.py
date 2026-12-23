"""Offline DSP shared by the orchestral session and foley. Never loaded at runtime."""

import subprocess
import warnings
from functools import lru_cache

import numpy as np
from scipy import signal
from scipy.io import wavfile

from sources import CACHE, PUBLIC

RATE = 44100
PI = np.pi


def frames(seconds):
    return round(seconds * RATE)


def clock(seconds):
    return np.arange(frames(seconds), dtype=np.float32) / RATE


def db(amplitude):
    return 20 * np.log10(max(1e-9, amplitude))


def rms(a):
    return np.sqrt(np.mean(np.square(a)) + 1e-15)


def peak(a):
    return np.abs(a).max() + 1e-12


def normal(a):
    return a / peak(a)


def filt(a, hz, kind='low', order=2):
    sos = signal.butter(order, hz, btype=kind, fs=RATE, output='sos')
    return signal.sosfilt(sos, a, axis=0).astype('f')


def bp(a, lo, hi, order=2):
    return filt(a, [lo, hi], 'bandpass', order)


def scale(a, volume=1, above_floor=0.06):
    """Normalize to the body's RMS while retaining transients and bows."""
    power = a ** 2
    if a.ndim == 2:
        power = power.mean(axis=1)
    window = min(len(a), frames(0.015))
    chunk = np.sqrt(power[: len(power) // window * window].reshape(-1, window).mean(axis=1))
    return a * (volume / (rms(chunk[chunk > peak(chunk) * above_floor]) + 1e-12))


def fade(a, attack=0.003, release=0.025):
    gain = np.ones(len(a), dtype=np.float32)
    for seconds, buf in [(attack, gain), (release, gain[::-1])]:
        n = min(frames(seconds), len(a))
        if n:
            buf[:n] *= np.sin(np.linspace(0, PI / 2, n, dtype='f')) ** 2
    return a * (gain if a.ndim == 1 else gain[:, None])


def fit(a, time):
    """Pad or cut at a fixed clip boundary."""
    result = np.zeros((frames(time),) + a.shape[1:], dtype='f')
    n = min(len(a), len(result))
    result[:n] = a[:n]
    return result


def pitch(a, speed=1, duration=None):
    """Flux-free varispeed at a fractional rate, antialiased on upward shifts."""
    if speed > 1.09:
        a = filt(a, 0.465 * RATE / speed, 'low', 5)
    n = round((len(a) - 1) / speed)
    if duration is not None:
        n = min(n, frames(duration))
    x = np.arange(n, dtype=float) * speed
    i = np.int32(x)
    t = (x - i).astype('f')
    if a.ndim == 2:
        t = t[:, None]
    return a[i] + (a[i + 1] - a[i]) * t


def trim(a, threshold=0.025, preroll=0.005):
    rmswin = frames(0.003)
    energy = np.mean(a * a, axis=1) if a.ndim == 2 else a * a
    windows = energy[: len(a) // rmswin * rmswin].reshape(-1, rmswin).mean(axis=1)
    onset = np.argmax(windows > windows.max() * threshold ** 2)
    return a[max(0, onset * rmswin - frames(preroll)) :]


@lru_cache(maxsize=50)
def read(name):
    file = CACHE / name
    if file.suffix == '.wav':
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", wavfile.WavFileWarning)
            sr, x = wavfile.read(file)
        divisor = 2 ** (8 * x.dtype.itemsize - 1) if x.dtype.kind == 'i' else 1.0
        x = x.astype('f') / float(divisor)
        if sr != RATE:
            x = signal.resample_poly(x, RATE, sr, axis=0)
        if x.ndim == 1:
            x = np.stack((x, x), axis=1)
    else:
        raw = subprocess.check_output(
            [
                'ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(file), '-ar', str(RATE), '-ac', '2', '-f',
                'f32le', '-'
            ]
        )
        x = np.frombuffer(raw, dtype='<f4').reshape(-1, 2)
    return x if file.suffix == '.mp3' else trim(x)


def mono(a):
    return a.mean(axis=1) if a.ndim == 2 else a


def seat(a, pan, width=0.75):
    a = np.asarray(a, dtype='f')
    if a.ndim == 1:
        return a[:, None] * np.sqrt([1 - pan, 1 + pan]).astype('f')
    mid = a.mean(axis=1)
    side = (a[:, 0] - a[:, 1]) * (width / 2)
    return np.stack((mid + side, mid - side), axis=1) * np.sqrt([1 - pan, 1 + pan]).astype('f')


def place(bus, sound, seconds, level=1.0):
    start = frames(seconds)
    lo, hi = max(0, start), min(len(bus), start + len(sound))
    if hi > lo:
        bus[lo:hi] += sound[lo - start : hi - start] * level


def noise(seed, duration, lo, hi, order=2):
    rng = np.random.default_rng(seed)
    return scale(bp(rng.standard_normal(frames(duration)).astype('f'), lo, hi, order))


def room(a, seed=151, seconds=4.8, split=0.65, predelay=0.03, depth=1):
    """A coloured, decorrelated hall response with a short cluster of early returns."""
    rng = np.random.default_rng(seed)
    t = clock(seconds)
    # Build a response with faster absorption at high frequencies.
    x = rng.normal(size=len(t)).astype('f')
    bright = bp(x, 1250, 7200) * np.exp(-t * 14.2 / seconds)
    body = bp(x, 350, 1250) * np.exp(-t * 9.3 / seconds)
    bass = bp(x, 85, 350) * np.exp(-t * 7.3 / seconds)
    rise = np.minimum(1.0, np.maximum(0.0, (t - predelay) / 0.048))
    diffuse = (bright * 0.82 + body + bass * 0.66) * rise
    n = np.sqrt(np.sum(diffuse ** 2))
    h = diffuse / n
    for when, value in [(0.003, 0.4), (0.018, -0.31), (0.026, 0.23), (0.045, 0.22), (0.064, 0.18), (0.098, -0.14)]:
        h[frames(predelay + when + rng.uniform(-0.002, 0.002))] += value
    h = filt(h, 7800)
    dry = a if a.ndim == 1 else (a[:, 0] * split + a[:, 1] * (1 - split))
    wet = signal.oaconvolve(dry, h, mode='full')[: len(dry)]
    return wet * (depth * rms(dry) / rms(wet))


def render(name, data, bitrate, hz=32000, title=None):
    PUBLIC.mkdir(exist_ok=True, parents=True)
    target = PUBLIC / (name + '.mp3')
    args = [
        'ffmpeg',
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'f32le',
        '-ar',
        str(RATE),
        '-ac',
        str(1 if data.ndim == 1 else data.shape[1]),
        '-i',
        '-',
        '-ar',
        str(hz),
        '-c:a',
        'libmp3lame',
        '-b:a',
        f'{bitrate}k',
        '-write_xing',
        '1'
    ]
    if title:
        args += ['-metadata', f'title={title}', '-metadata', 'album=The Gauntlet']
    subprocess.run(args + [str(target)], input=np.asarray(data, dtype='<f4').tobytes(), check=True)
    print(
        f'{name}: {len(data) / RATE:.2f}s, {db(peak(data)):.1f} dBFS peak, '
        f'{db(rms(data)):.1f} dBFS RMS, {target.stat().st_size / 1000:.1f} kB'
    )
