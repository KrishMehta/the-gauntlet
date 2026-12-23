"""Offline mountain foley session, effects synthesis, assembly and sprite packing."""

import json

import numpy as np
from scipy import signal

from studio import (PI, RATE, clock, bp, fade, fit, frames, mono, noise, normal, peak, pitch, place, read, render,
                    rms, room, scale)
from sources import CACHE, HERE, FIELD

rng = np.random.default_rng(4172)
clips = {}


def env(t, *points):
    x, y = zip(*points)
    return np.interp(t, x, y).astype('f')


def slow(t, step=0.14):
    n = 2 + int(t[-1] / step)
    x = rng.uniform(-1, 1, n)
    phase = t / step
    i = phase.astype('i')
    u = 0.5 - 0.5 * np.cos((phase - i) * PI)
    return (x[i] + u * (x[i + 1] - x[i])).astype('f')


def air(n, lo, hi, slope=2):
    return noise(rng.integers(0, 2 ** 32), n, lo, hi, slope)


def band(x, hz, bw):
    return scale(bp(x, hz - bw / 2, hz + bw / 2))


def take(name, rate=1.0, lo=40, hi=14200, length=4.0):
    if isinstance(name, tuple):
        prefix, index = name
        name = f'{prefix}_{index:03}'
    if '.' not in name:
        name += '.ogg'
    data = pitch(mono(read(name)), rate, length)
    return normal(fade(bp(data, lo, hi), 0.0006, 0.014))


def field(name, start, end, rate=1.0, duration=0.0, lo=50, hi=6950):
    """Align short grains at similar waveform phases for independent pitch and time."""
    a = mono(read(FIELD[name])[frames(start) : frames(end)])
    a = pitch(bp(a, lo, hi), rate)
    if duration and abs(len(a) - frames(duration)) > 10:
        n = frames(duration)
        b = np.zeros(n, 'f')
        length = frames(0.056)
        overlap = frames(0.024)
        step = length - overlap
        reach = frames(0.008)
        cross = np.sin(np.linspace(0, PI / 2, overlap)) ** 2
        b[:length] = a[:length]
        for i in range(step, n - length, step):
            pos = round(i * (len(a) - length) / (n - length))
            left, right = max(0, pos - reach), min(len(a) - length, pos + reach)
            fit_score = signal.correlate(a[left : right + overlap], b[i : i + overlap], mode='valid')
            loc = left + np.argmax(fit_score)
            buf = a[loc : loc + length]
            b[i : i + overlap] = b[i : i + overlap] * (1 - cross) + buf[:overlap] * cross
            b[i + overlap : i + length] = buf[overlap:]
        a = b
    return normal(fade(a, 0.024, 0.131))


def trail(x, level=0.26, seconds=2.0, predelay=0.05):
    return x + room(x, seed=rng.integers(2 ** 31), seconds=seconds, predelay=predelay, depth=level)


def fold(x, overlap):
    n = frames(overlap)
    y = x[n:].copy()
    u = np.linspace(0, PI / 2, n, dtype='f')
    y[-n:] = y[-n:] * np.cos(u) + x[:n] * np.sin(u)
    return y


def save(name, x, body=0.145, attack=0.002, release=0.023, loop=False):
    assert name not in clips and x.ndim == 1
    x = bp(x, 27, 14900)
    gain = min(0.984 / peak(x), body / rms(x))
    x = 0.87 * np.tanh(x * gain * 1.38)
    if not loop:
        x = fade(x, attack, release)
    else:
        x = fade(x, 0.006, 0.006)
    clips[name] = x.astype('f')


def wind():
    """Low ridge turbulence and shrill gusts at different correlation lengths."""
    duration = 22.0
    t = clock(duration)
    # Several uncorrelated masses of air and a moving cavity resonance.
    swell = 1 + 0.31 * slow(t, 2.4) + 0.21 * slow(t, 0.86) + 0.12 * slow(t, 0.31)
    low = air(duration, 29, 185) * 0.46 + air(duration, 85, 445) * 0.25
    stereo = []
    for channel in range(2):
        vortex = 0.42 * air(duration, 56, 315) + 0.27 * air(duration, 186, 825)
        high = air(duration, 560, 1890) * 0.12 + air(duration, 960, 5300) * 0.066
        x = (low + vortex) * swell + high * (0.68 + 0.31 * slow(t, 0.24) + 0.21 * slow(t, 0.54)) * swell ** 2
        whistle = np.zeros_like(t)
        for h, k in [(422, 0.17), (780, 0.11), (223, 0.22), (1500, 0.044)]:
            narrow = air(duration + 9, h * 0.92, h * 1.1, 3)
            rate = 1.0 + 0.11 * slow(t, 1.33) + 0.041 * slow(t, 0.26)
            swept = np.interp(np.cumsum(rate), np.arange(len(narrow)), narrow)
            whistle += swept * np.maximum(0, 0.32 + slow(t, 1.46)) * k
        x += whistle * (0.85 + 0.31 * slow(t, 0.82))
        stereo.append(fold(x, 3.2))
    out = np.stack(stereo, axis=1)
    out = 0.87 * np.tanh(out * (0.145 / rms(out)))
    out = fade(out, 0.006, 0.008)
    render('pass', out, 112, title='Wind at the pass')


def gravel(length, amount, number, loft, size=1.0):
    """Stone chips, with loosening clusters, occlusion and increasing impact times."""
    y = np.zeros(frames(length), dtype='f')
    for i in range(number):
        off = length * (rng.random() ** loft)
        if off > length - 0.012:
            continue
        d = rng.uniform(0.014, 0.064) * size
        t = clock(d)
        f0 = rng.uniform(510, 3200) / size
        f1 = f0 * rng.uniform(1.31, 2.31)
        hardness = rng.uniform(0.12, 0.75)
        a = (np.sin(2 * PI * t * f0) + 0.57 * np.sin(2 * PI * t * f1)) * np.exp(-11 * t / d)
        a += air(d, 800, 10100) * np.exp(-5 * t / d) * hardness
        place(y, fade(a, 0.00048, 0.003), off, rng.uniform(0.24, 1.2) * (0.3 + 0.7 * (1.0 - off / length)))
    return normal(y) * amount


def tap(length, freq, decay, rough=0.2):
    t = clock(length)
    u = freq * t + 0.61 * (1.0 - np.exp(-t * 61))
    y = (np.sin(u * 2 * PI) + 0.41 * np.sin(u * 3.17 * PI) + air(length, 140, 2400) * rough) * np.exp(-t * decay)
    return normal(fade(y, 0.001, 0.016))


def footgear():
    for i in range(4):
        pace = rng.uniform(0.84, 1.0)
        foot = take(['footstep00', 'footstep04', 'footstep08', 'footstep00'][i], pace, 64, 7400)
        heel = take(('footstep_concrete', i), pace * 0.93)
        boot = np.zeros(frames(0.34), 'f')
        place(boot, heel, 0, 0.71)
        place(boot, foot, 0.021, 0.69)
        place(boot, tap(0.11, 113 + 14 * i, 40), 0.031, 0.21)
        place(boot, take('handleSmallLeather' + ('2' if i % 2 else ''), 1.21, 520, 7300), 0.04, 0.16)
        save(f'stone{i}', boot + gravel(0.34, 0.14, 26, 2.3), body=0.113)
        timber = boot * 0.42
        place(timber, take(('footstep_wood', i), pace * 0.91), 0.003, 0.83)
        place(timber, take(('impactPlank_medium', i % 3), pace * 1.66, 115, 2800), 0.019, 0.41)
        place(timber, tap(0.24, 174 + i * 14, 22, 0.12), 0.007, 0.21)
        save(f'wood{i}', timber, body=0.125)
        iron = fit(boot * 0.69, 0.56)
        place(iron, take('metalLatch', 0.59 * pace, 170, 4700), 0.007, 0.13)
        place(iron, take(('impactPlate_medium', i % 3), pace * 0.51, 110, 7100), 0.017, 0.46)
        place(iron, take('metalClick', 1.61, 610, 7300), 0.033, 0.064)
        place(iron, take('beltHandle2', 0.62, 340, 6000, length=0.3), 0.012, 0.11)
        place(iron, tap(0.27, 219 - i * 19, 15, 0.42), 0.014, 0.22)
        save(f'iron{i}', iron, body=0.102)
        dirt = fit(boot * 0.78, 0.4)
        place(dirt, take(('footstep_grass', i), pace * 1.33, 1100, 9600), 0.06, 0.38)
        dirt += gravel(0.4, 0.54, 115, 2.4)
        save(f'gravel{i}', dirt, body=0.114)
        grass = fit(boot * 0.41, 0.42)
        place(grass, take(('footstep_grass', i), pace * 1.17, 95, 7200), 0.015, 0.95)
        place(grass, take('cloth3', pace * 1.76, 420, 2850), 0.037, 0.28)
        save(f'grass{i}', grass, body=0.104)
        fabric = take(f'cloth{i + 1}', pace * 1.17, 125, 9800)
        gear = fit(fabric, 0.48)
        place(gear, take('beltHandle' + str(1 + i % 2), pace * 0.72, 780, 10800), 0.06, 0.097)
        place(gear, take('handleSmallLeather' + ('2' if i % 2 else ''), pace, 145, 5250), 0.052, 0.28)
        save(f'leather{i}', gear, body=0.12)
    body = fit(take('dropLeather', 0.84), 0.61)
    place(body, take(('impactSoft_heavy', 2), 1.06, 80, 935), 0.01, 0.74)
    place(body, take('clothBelt', 1.24, 200, 8400), 0.064, 0.34)
    place(body, tap(0.32, 76, 16), 0.025, 0.68)
    save('land', body)
    grip = fit(take('handleSmallLeather', 1.09), 0.37)
    place(grip, take('cloth4', 1.53, 90, 4850), 0.004, 0.66)
    place(grip, take('dropLeather', 1.41, 110, 3200), 0.024, 0.74)
    place(grip, take('metalLatch', 0.75, 620, 10700), 0.099, 0.21)
    save('grip', grip)
    start = fit(take('drawKnife2', 1.18, 1300, 12600), 0.87)
    place(start, take('chop', 0.74), 0.115, 1.21)
    place(start, take(('impactWood_heavy', 1), 0.85), 0.106, 0.99)
    place(start, take(('impactPlate_medium', 2), 1.27, 2400), 0.133, 0.41)
    place(start, take('beltHandle2', 1.03, 700), 0.181, 0.32)
    save('dagger', trail(start, 0.29, 1.0))
    rope = fit(take('cloth3', 0.82), 0.66)
    place(rope, take('cloth2', 0.72), 0.064, 0.57)
    place(rope, take('handleSmallLeather2', 0.51, 150, 1710), 0.089, 0.39)
    place(rope, tap(0.26, 135, 16), 0.056, 0.51)
    save('rope', rope)


def metalwork():
    for i in range(3):
        chain = np.zeros(frames(0.84), 'f')
        for j in range(10):
            rate = rng.uniform(0.39, 0.96)
            name = ['beltHandle2', 'metalClick', 'metalLatch', 'metalClick', 'beltHandle1'][j % 5]
            time = rng.uniform(0.012, 0.11) + 0.0033 * j ** 2
            place(chain, take(name, rate, 300, 10100), time, 0.54 * rng.uniform(0.58, 1.13) / (1 + 0.13 * j))
        place(chain, take(('impactPlate_medium', i), 0.78, 110, 4300), 0.008, 0.44)
        place(chain, take('anvil.wav', 0.44, 210, 7400), 0.033, 0.11)
        save(f'chain{i}', trail(chain, 0.21, 0.83))
        # Slow stick-slip and a groan from the post under bending load.
        length = 1.67
        t = clock(length)
        shape = env(t, (0, 0), (0.08, 0.66), (0.295, 0.41), (0.43, 0.11), (0.55, 0.88), (0.69, 0.97), (0.86, 0.39),
                    (1.03, 0.16), (1.26, 0.03), (1.66, 0))
        hz = env(t, (0.0, 17.0), (0.23, 104.0), (0.45, 26.0), (0.72, 145.0), (0.96, 43.0), (1.12, 28.0),
                 (1.55, 8.0))
        hz *= (0.91 + 0.14 * i) * (1 + 0.53 * slow(t, 0.11) + 0.29 * slow(t, 0.028) + 0.22 * slow(t, 0.006))
        phase = np.cumsum(hz / RATE, dtype=float)
        impulses = np.zeros_like(t)
        idx = np.flatnonzero(np.diff(np.floor(phase)))
        impulses[idx] = rng.uniform(0.12, 1.1, len(idx))
        stick = np.zeros_like(t)
        for frequency, q, g in [
            (169, 5.0, 0.16), (322, 7.0, 0.24), (473, 14.0, 0.36), (858, 18.0, 0.25), (1210, 19.0, 0.25),
            (1670, 15.0, 0.14), (2750, 16.0, 0.10)
        ]:
            b, a = signal.iirpeak(frequency * (0.86 + i * 0.12), q, fs=RATE)
            stick += scale(signal.lfilter(b, a, impulses)) * g
        strain = (
            (stick + 0.13 * air(length, 120, 670) + 0.079 * air(length, 350, 3300))
            * shape
            * (1 + 0.48 * slow(t, 0.036))
        )
        place(strain, take('handleSmallLeather', 0.49, 145, 2480), 0.21, 0.43)
        place(strain, take(('impactPlank_medium', i), 0.49, 75, 1600), 0.1, 0.87)
        place(strain, take(('impactWood_heavy', i), 0.53, 94, 3440), 0.58, 0.66)
        save(f'creak{i}', trail(strain, 0.31, 1.45), 0.141, release=0.14)
    grind = fit(take('rack.wav', 0.37, 95, 2900, length=8.1), 8.1) * 0.32
    t = clock(8.1)
    grit = air(8.1, 110, 345) * 0.12 + air(8.1, 450, 1350) * 0.043 + air(8.1, 900, 4200) * 0.019
    grind += grit * (1 + 0.35 * slow(t, 0.082) + 0.32 * np.sin(t * 2.4))
    place(grind, take('metal.wav', 0.68, 120, 2100, length=7.8), 0.33, 0.64)
    place(grind, take('rumble.wav', 1.1, 60, 425, length=8), 0.06, 0.55)
    for i in range(10):
        place(grind, take(('impactPlate_medium', i % 3), 0.47, 120, 2770), 0.03 + 0.812 * i, 0.43)
        place(grind, take(('impactPlank_medium', i % 3), 0.56, 110, 1730), 0.12 + 0.812 * i, 0.36)
    save('wheel', fold(grind, 1.6), loop=True)
    for i in range(2):
        t = clock(0.81)
        shape = env(t, (0.0, 0.0), (0.03, 0.77), (0.17, 1.0), (0.43, 0.71), (0.55, 0.87), (0.81, 0.0))
        grain = (air(0.81, 430, 3100) * 0.21 + air(0.81, 90, 790) * 0.27) * shape * (1 + 0.4 * slow(t, 0.018))
        place(grain, take('scrape.wav', 0.49 + 0.1 * i, 385, 6250), 0.009, 0.35)
        grain += gravel(0.81, 0.77, 170, 1.18)
        save(f'scrape{i}', grain, release=0.07)
    for i in range(2):
        y = gravel(1.84, 0.96, 98, 2.85, 1.11)
        place(y, take(('impactMining', i), 0.87, 770, 11000), 0.012, 0.28)
        for j in range(12):
            time = 0.031 + 0.012 * j ** 2 + rng.uniform(-0.012, 0.012)
            s = take(('impactWood_light', j % 4), 1.46 - 0.042 * j, 390, 8250)
            place(y, s, time, 0.67 * np.exp(-j * 0.15))
        save(f'chips{i}', trail(y, 0.48, 2.1, 0.159), release=0.18)


def breath():
    for i in range(3):
        duration = 0.95
        t = clock(duration)
        source = air(duration, 90, 8200)
        roughness = slow(t, 0.025)
        inhaled = env(t, (0.0, 0.0), (0.044, 0.22), (0.16, 0.83), (0.24, 0.75), (0.33, 0.17), (0.42, 0.0))
        exhaled = env(t, (0.36, 0.0), (0.445, 0.48), (0.523, 0.89), (0.57, 0.86), (0.73, 0.43), (0.94, 0.0))
        # The raised soft palate opens up between the in and out breaths.
        inhale = (
            band(source, 1180 + 74 * i, 760) * 0.38
            + band(source, 1860, 710) * 0.32
            + band(source, 3590, 1810) * 0.17
        )
        exhale = (
            band(source, 718 - 34 * i, 440) * 0.45
            + band(source, 1350, 716) * 0.42
            + band(source, 2820, 1250) * 0.14
        )
        inhale += band(source, 432, 160) * 0.13
        exhale += band(source, 315, 143) * 0.21
        airflow = (inhale * inhaled + exhale * exhaled) * (1 + 0.16 * roughness + 0.09 * slow(t, 0.011))
        pitch_hz = (181 - 12 * i) * (1.0 - 0.44 * t + 0.05 * slow(t, 0.046))
        cycles = np.cumsum(pitch_hz / RATE, dtype=float)
        voice = signal.sawtooth(2 * PI * cycles, 0.81)
        voice = bp(voice, 115, 1370) * env(t, (0.445, 0.0), (0.501, 0.63), (0.64, 0.27), (0.8, 0.0))
        y = airflow + voice * 0.16
        save(f'breath{i}', y, body=0.173, release=0.051)
    t = clock(0.52)
    heart = np.zeros_like(t)
    for off, f, g in [(0.0, 68.0, 1.0), (0.169, 85.0, 0.68)]:
        k = clock(0.299)
        pitch_hz = f * (0.78 + 0.67 * np.exp(-k * 33))
        phase = 2 * PI * np.cumsum(pitch_hz / RATE, dtype=float)
        y = (np.sin(phase) + 0.28 * np.sin(phase * 2.12) + air(0.299, 55, 165) * 0.39) * np.exp(-k * 21)
        place(heart, fade(y, 0.017, 0.05), off, g)
    save('heart', heart, body=0.18)


def lightning():
    total = 6.5
    t = clock(total)
    envelope = env(t, (0.0, 0.0), (0.09, 0.41), (0.18, 0.24), (0.29, 0.85), (0.49, 0.51), (0.72, 1.0), (1.1, 0.55),
                   (1.5, 0.67), (2.2, 0.29), (2.6, 0.53), (3.2, 0.22), (4.2, 0.31), (5.5, 0.08), (6.5, 0.0))
    y = air(total, 25, 164) * 0.59 + air(total, 60, 265) * 0.32 + air(total, 120, 580) * 0.12
    y *= envelope * (1.0 + 0.32 * slow(t, 0.066) + 0.24 * slow(t, 0.21))
    for i in range(12):
        k = clock(0.72)
        z = (air(0.72, 70, 1150) + 0.27 * air(0.72, 325, 2350)) * np.exp(-k * 11)
        place(y, fade(z, 0.009, 0.091), rng.uniform(0.06, 0.84), rng.uniform(0.08, 0.39))
    place(y, take('roll.wav', 0.59, 58, 440), 0.51, 0.38)
    z = fit(field('thunder', 11.16, 17.66, lo=35, hi=1430), total)
    save('thunder', trail(0.68 * y + 0.86 * z, 0.42, 3.1, 0.11), 0.171, release=0.35)


def valley():
    length = 7.4
    y = np.zeros(frames(length), 'f')
    place(y, take('bell.wav', 0.56123, 140, 2300, length=7.3), 0.06, 0.62)
    for i in range(15):
        rate = rng.uniform(0.62, 1.14)
        time = rng.uniform(0.18, length - 0.5)
        name = 'anvil.wav' if i % 3 == 0 else ('impactPlate_medium', i % 3)
        place(y, take(name, rate, 190, 4300), time, rng.uniform(0.12, 0.41))
    for i in range(6):
        place(y, take('muted.wav', 0.84, 70, 450), 3.3 + i * 0.49, 0.37)
    for i in range(35):
        dur = rng.uniform(0.40, 1.16)
        t = clock(dur)
        hz = rng.uniform(128, 263) * (1.0 + 0.19 * slow(t, 0.33) + 0.051 * slow(t, 0.058))
        phase = 2 * PI * np.cumsum(hz / RATE, dtype=float)
        v = signal.sawtooth(phase, 0.72)
        shout = band(v, 713, 271) * 0.59 + band(v, 1240, 368) * 0.37 + band(v, 2360, 668) * 0.14
        place(y, fade(shout, 0.09, dur * 0.58), rng.choice([1.17, 5.08]) + rng.uniform(-0.21, 0.26),
              rng.uniform(0.022, 0.045))
    save('court', trail(bp(y, 84, 2400), 1.31, 3.8, 0.064), body=0.134, release=0.67)


def beast():
    # A throat with two imperfectly entrained folds. Pressure and aperture
    # sweep together, with a low growl under the much higher territorial call.
    for i in range(2):
        duration = [3.85, 3.23][i]
        t = clock(duration)
        t_norm = t / duration
        pressure = env(t_norm, (0.0, 0.0), (0.018, 0.29), (0.063, 0.68), (0.14, 0.95), (0.22, 1.0), (0.31, 0.88),
                       (0.39, 0.64), (0.53, 0.75), (0.60, 0.42), (0.75, 0.23), (0.92, 0.02), (1.0, 0.0))
        aperture = env(t_norm, (0.0, 0.11), (0.04, 0.42), (0.17, 1.0), (0.24, 0.89), (0.44, 0.45), (0.57, 0.62),
                       (0.75, 0.19), (1.0, 0.06))
        pitch_hz = (32.0 + 67.0 * aperture + i * 23) * (1.0 + 0.11 * slow(t, 0.077) + 0.018 * slow(t, 0.012))
        phase = 2 * PI * np.cumsum(pitch_hz / RATE, dtype=float)
        throat = signal.sawtooth(phase, 0.75) + 0.81 * signal.sawtooth(phase * 0.537, 0.63)
        throat += 0.26 * air(duration, 88, 2760) + 0.36 * signal.sawtooth(phase * 1.432, 0.84)
        throat *= 1.0 + 0.47 * np.sin(0.28 * phase) + 0.29 * np.sin(0.071 * phase) + 0.24 * slow(t, 0.014)
        resonant = (
            band(throat, 146, 129) * 0.42
            + band(throat, 313, 154) * 0.33
            + band(throat, 740, 350) * (0.21 + 0.22 * aperture)
            + band(throat, 1280, 245) * 0.17
        )
        hiss = air(duration, 450, 3650) * 0.19 * aperture
        cry_hz = (357 + 812 * aperture) * (1.0 + 0.064 * slow(t, 0.084) + 0.026 * np.sin(37 * t))
        shriek = signal.sawtooth(np.cumsum(2 * PI * cry_hz / RATE, dtype=float), 0.81)
        shriek = bp(shriek, 370, 3800) * np.maximum(0, aperture - 0.55) ** 2
        y = (0.13 * throat + 0.28 * resonant + 0.34 * hiss + shriek * 0.25) * pressure
        place(y, take('rumble.wav', 1.36, 35, 710), 0.07, 0.23)
        place(y, take('metal.wav', 0.53, 190, 1470), 0.11, 0.15)
        if i == 0:
            place(y, field('bear', 9.98, 12.22, 0.73, 2.18, 74, 5120), 0.01, 0.92)
            place(y, field('bison', 2.36, 3.71, 0.82, 1.84, 90, 4230), 0.02, 1.62)
            place(y, field('elk', 2.38, 5.32, 0.57, 2.22, 294, 5940), 0.06, 0.84)
            place(y, field('elk', 2.38, 5.32, 0.34, 2.34, 294, 5940), 0.19, 0.61)
            place(y, field('bison', 10.55, 12.21, 1.08, 1.45, 90, 3190), 1.58, 0.36)
        else:
            place(y, field('bear', 26.63, 29.33, 0.94, 2.08, 103, 4950), 0.01, 0.84)
            place(y, field('bison', 7.37, 8.77, 0.94, 1.6, 106, 4830), 0.05, 0.83)
            place(y, field('elk', 12.3, 15.55, 0.41, 2.18, 321, 6130), 0.11, 0.48)
            place(y, field('elk', 2.4, 5.1, 0.67, 2.21, 311, 5700), 0.05, 0.41)
        y = np.tanh(1.27 * y)
        save(f'roar{i}', trail(y, 0.59, 3.3, 0.092), body=0.196, release=0.4)
    for i in range(2):
        length = 1.31
        t = clock(length)
        pressure = env(t, (0.0, 0.0), (0.09, 0.13), (0.21, 0.56), (0.29, 0.91), (0.33, 0.83), (0.438, 1.0),
                       (0.511, 0.39), (0.66, 0.16), (0.95, 0.05), (1.31, 0.0))
        y = air(length, 44, 275) * 0.53 + air(length, 130, 720) * 0.27 + air(length, 510, 3750) * 0.116
        y *= pressure * (1.0 + 0.26 * slow(t, 0.022))
        flap = take('cloth' + str(2 + i), 0.49, 74, 4230)
        place(y, flap, 0.13, 0.56)
        place(y, take('cloth4', 0.39, 130, 2500), 0.28, 0.61)
        place(y, take('drum.wav', 0.79, 30, 610), 0.31, 0.97)
        place(y, tap(0.32, 63, 13, 0.14), 0.358, 0.77)
        save(f'wing{i}', trail(y, 0.31, 1.64), body=0.18, release=0.16)
    length = 2.63
    t = clock(length)
    y = (air(length, 32, 180) * 0.76 + air(length, 100, 395) * 0.34) * np.exp(-t * 3.7)
    for off in [0.0, 0.025, 0.144, 0.28]:
        place(y, take('bassdrum.wav', rng.uniform(0.51, 0.91), 28, 680), off, 1.1)
        place(y, tap(0.55, 71, 13), off, 1.04)
        place(y, take(('impactPlank_medium', rng.integers(0, 3)), 0.75, 100, 4300), off + 0.021, 0.63)
    y += gravel(length, 0.81, 430, 2.4, 1.66)
    save('impact', trail(y, 0.72, 2.61, 0.066), body=0.18, release=0.35)


def badges():
    for i, (name, strokes, duration) in enumerate(
        [
            ('hover', [(0.0, 0.84)], 0.23),
            ('select', [(0.0, 0.63), (0.069, 1.26)], 0.64),
            ('back', [(0.0, 0.56)], 0.43),
            ('checkpoint', [(0.0, 0.56), (0.10, 0.84), (0.23, 1.12)], 1.37),
            ('split', [(0.0, 0.56), (0.078, 0.84), (0.17, 1.12), (0.33, 1.68)], 1.84)
        ]
    ):
        y = np.zeros(frames(duration), 'f')
        for delay, rate in strokes:
            if i > 0:
                place(y, take('harp-D4.wav', rate * 0.893), delay, 0.24)
            place(y, take('bell.wav', rate, 320, 7300), delay, 0.024 if i == 0 else 0.082)
        place(y, take('metalClick', 1.26, 810, 9300), 0.002, 0.51)
        place(y, take('handleSmallLeather2', 1.37, 240, 6240), 0.0, 0.51)
        if i > 0:
            place(y, take('cloth3', 0.89, 270, 6800), 0.0, 0.31)
        if i > 2:
            place(y, take('drawKnife1', 1.02, 540, 12000), 0.0, 0.16)
            place(y, take('drum.wav', 0.77, 33, 520), 0.009, 0.55)
        save(name, trail(y, 0.52, 1.9, 0.018), release=duration * 0.61)


def pack():
    # Offsets are written into a TS module so the runtime makes a single request
    # for all gesture, physical and distant effects. Padding isolates MP3 frames.
    sections = [np.zeros(frames(0.08), 'f')]
    where = frames(0.08)
    table = {}
    for key, values in clips.items():
        table[key] = [round(where / RATE, 6), round(len(values) / RATE, 6)]
        gap = np.zeros(frames(0.067), 'f')
        sections.extend([values, gap])
        where += len(values) + len(gap)
    track = np.concatenate(sections)
    render('foley', track, 80, title='The Gauntlet | Foley')
    out = HERE.parents[1] / 'src' / 'sound' / 'clips.ts'
    source = '// Generated by tools/sound/foley.py. Seconds into the local sound sprite.\n'
    source += 'export const clips = {\n'
    source += ''.join(f'  {name}: [{off}, {d}],\n' for name, (off, d) in table.items())
    source += '} as const\n\nexport type Clip = keyof typeof clips\n'
    out.write_text(source)
    (CACHE / 'offsets.json').write_text(json.dumps(table))


if __name__ == '__main__':
    wind()
    footgear()
    metalwork()
    breath()
    lightning()
    valley()
    beast()
    badges()
    pack()
