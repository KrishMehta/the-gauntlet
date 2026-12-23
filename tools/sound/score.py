"""Two interlocking 6/8 orchestral parts and a through-composed summit fanfare.

Pit and outer names in VOICES refer to the same players in soft and loud sessions.
The 48 bars of the main theme use a dotted-quarter pulse of 60. Numbers after
each note in a phrase give its length in eighth notes. A dot indicates a rest.
"""

import argparse
from functools import lru_cache

import numpy as np
from scipy.ndimage import uniform_filter1d

from sources import INSTRUMENTS, CACHE
from studio import (RATE, PI, clock, rms, normal, scale, mono, seat, read, bp, filt, fade, place, pitch, frames,
                    room, render)

# Orchestra seating, average attack, release, low cut and pitch register offset.
VOICES = {
    'bass': (0.17, 0.25, 0.30, 30, 12),
    'cello': (0.26, 0.23, 0.28, 60, 12),
    'celli': (0.39, 0.18, 0.24, 58, 12),
    'viola': (0.12, 0.28, 0.25, 85, 12),
    'violas': (-0.05, 0.18, 0.20, 85, 12),
    'violin': (-0.47, 0.35, 0.36, 115, 12),
    'violins': (-0.31, 0.23, 0.25, 115, 12),
    'solo': (-0.16, 0.15, 0.23, 115, 0),
    'trem': (-0.56, 0.38, 0.39, 125, 12),
    'cspic1': (0.38, 0.002, 0.09, 60, 12),
    'cspic2': (0.38, 0.002, 0.09, 60, 12),
    'vspic1': (-0.32, 0.002, 0.08, 85, 12),
    'vspic2': (-0.32, 0.002, 0.08, 85, 12),
    'harp': (-0.39, 0.001, 0.19, 77, 0),
    'flute': (0.23, 0.17, 0.23, 220, 12),
    'horn': (-0.16, 0.21, 0.22, 80, 12),
    'horns': (0.20, 0.19, 0.21, 78, 12),
    'brass': (-0.29, 0.12, 0.17, 72, 12),
    'bone': (0.39, 0.14, 0.22, 41, 12),
    'glock': (0.32, 0.001, 0.23, 450, 12)
}


def midi(s):
    return (
        12 * (int(s[-1]) + 1)
        + {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[s[0]]
        + s.count('#')
        - s.count('b')
    )


@lru_cache(maxsize=74)
def source(name, key):
    hp = VOICES[name][3]
    a = bp(read(f'{name}-{key}.wav')[: frames(6.8)], hp, 15600)
    return a


class Session:
    def __init__(self, seconds, seed=14):
        self.length = seconds
        self.rng = np.random.default_rng(seed)
        self.dry = np.zeros((frames(seconds + 12), 2), dtype='f')
        self.wet = np.zeros_like(self.dry)

    def mix(self, seconds, sample, level, pan, depth, width=0.75):
        sample = seat(sample, pan, width) * level
        place(self.dry, sample, seconds + 3)
        place(self.wet, sample, seconds + 3, depth)

    def note(self, name, note, seconds, duration, level, pan=None, swell=0.0, accent=0, depth=1.0):
        # Adapt pitches using the closest captured performance, preserving its vibrato.
        if note == '.' or level == 0:
            return
        key = midi(note) if isinstance(note, str) else note
        pos, attack, release, hp, octave = VOICES[name]
        sample = min(INSTRUMENTS[name][1].split(), key=lambda n: abs(key - midi(n) - octave))
        original = source(name, sample)
        semitones = key - midi(sample) - octave
        if name == 'harp':
            semitones += 0.065
        if name == 'glock':
            semitones -= 0.09
        ratio = 2 ** ((semitones + self.rng.normal(0, 0.022)) / 12)
        transient = attack < 0.01
        if not transient:
            # Draw legato notes from settled bow/breath positions rather than a
            # fresh attack for every written note. Keep the first tongue on accents.
            offset = self.rng.uniform(0.52, 1.36)
            if name == 'solo':
                offset += 0.55
            if accent > 0.65 and (name in ['brass', 'horns', 'bone', 'celli', 'violas', 'violins']):
                offset = 0.023
            offset = max(0.0, min(offset, len(original) / RATE - duration * ratio - 0.6))
            original = original[frames(offset) :]
        attack = min(duration * 0.42, attack * self.rng.uniform(0.85, 1.16) * (1 - 0.54 * accent))
        release = min(0.08 + duration * 0.26, release)
        early = attack * 0.47 if not transient else 0.0
        data = pitch(original, ratio, duration + early + release * 0.55)
        if transient:
            window = data[: frames(0.25 if name.startswith(('cspic', 'vspic')) else 0.47)]
            data *= 1.0 / rms(window)
        else:
            data = scale(data)
            t = np.linspace(0.0, 1.0, len(data), dtype='f')
            # Micro-dynamics give the long bow, air and horn lines a direction.
            shape = 0.88 + 0.16 * np.sin(t * PI) + swell * (t - 0.42) + 0.16 * accent * np.exp(-t * 6)
            data *= shape[:, None]
        data = fade(data, attack, release)
        width = 0.54 if name in ('bass', 'horn', 'horns', 'brass', 'bone') else 0.86
        self.mix(seconds - early + self.rng.normal(0, 0.009 if transient else 0.016), data,
                 level * self.rng.uniform(0.95, 1.04), pan if pan is not None else pos, depth, width)

    def line(self, name, bar, phrase, level, transpose=0, pan=None, depth=1.0, join=0.022, dynamic=0.0):
        t = bar * 2.0
        for token in phrase.split():
            note, length, *vol = token.split('/')
            d = float(length) / 3.0
            if note != '.':
                expression = float(vol[0]) if vol else 1.0
                self.note(name, midi(note) + transpose, t, d + join, level * expression, pan, depth=depth,
                          swell=dynamic, accent=min(0.9, 0.4 * (expression + max(0, 1 - d))))
            t += d
        return t / 2

    def drum(self, name, seconds, level, rate=1.0, pan=0.02, length=4.0, depth=1.0):
        a = read(name + '.wav')
        data = pitch(a, rate, length)
        if name != 'cym':
            data = bp(data, 27, 14000)
        data = fade(data, 0.002, min(0.4, length * 0.3))
        self.mix(seconds, normal(data), level, pan, depth)
        # Reinforce the head resonance. The membrane goes sharp under the stick,
        # settling back down as it loses energy.
        if name in ('tenor', 'bassdrum', 'muted'):
            t = clock(0.63)
            hz = {'tenor': 103, 'bassdrum': 66, 'muted': 84}[name] * rate
            cycles = hz * t + 1.85 * (1.0 - np.exp(-31 * t))
            tone = (0.70 * np.sin(2 * PI * cycles) + 0.32 * np.sin(2 * PI * cycles * 1.7)) * np.exp(-10 * t)
            self.mix(seconds, fade(tone, 0.003), level * 0.73, pan * 0.5, 0.67)

    def finish(self, name, title, bitrate, loudness, loop=True):
        hall = np.column_stack((room(self.wet, 199, 5.2, 0.68, 0.028), room(self.wet, 271, 5.4, 0.33, 0.033)))
        mix = self.dry + hall * 0.44
        # Softly widen the upper hall reflections. Keep the very low strings central.
        center = mono(mix)
        stereo = (mix[:, 0] - mix[:, 1]) / 2
        stereo = filt(stereo, 105, 'high') * 1.09
        mix = np.column_stack((center + stereo, center - stereo))
        mix = bp(mix, 31, 14200)
        # Suppress harsh upper midrange in close-miked strings.
        mix -= bp(mix, 2200, 4800, 1) * 0.13
        # Preserve the tails over the seam by folding the extra bars.
        data = mix[frames(3) : frames(3 + self.length)].copy()
        if loop:
            data[: frames(9)] += mix[frames(3 + self.length) :]
            data[-frames(3) :] += mix[: frames(3)]
        # Slow stereo-linked programme compression, followed by a soft peak knee.
        env = uniform_filter1d((data * data).mean(axis=1), frames(0.34), mode='wrap' if loop else 'nearest')
        norm = rms(data)
        data /= norm * (1 + 0.47 * np.maximum(0.0, np.sqrt(np.maximum(env, 0)) / norm - 0.76))[:, None]
        # Session rides leave space for the closer mechanical sounds.
        curves = {
            'high-court': [
                (0, 0), (5, 0), (13, -0.4), (15, -3.2), (18, -0.4), (27, 0.3), (31, -4.7), (35, -1.4), (39, -1.9),
                (43, -0.2), (47, -3.8), (49, 0.6), (58, 1.0), (63, -1.4), (64, 1.5), (73, 2.1), (77, 1.1),
                (81, -0.8), (86, -1.5), (91, -3.5), (95, -6.0), (96, 0)
            ],
            'iron': [
                (0, 0), (11, 0), (15, -2.6), (17, 0.2), (27, 0.4), (31, -3.6), (36, -2.4), (47, 0), (59, 0.4),
                (62, -0.4), (66, 1.0), (78, 1.4), (84, -1.0), (93, -2.5), (96, 0)
            ],
            'wings': [
                (0, -6.0), (1.4, -2.1), (2.0, -0.65), (3.7, -1.5), (4.0, 0.4), (5.8, 1.0), (6.0, 2.3), (6.8, 0.3),
                (7.4, -3.7), (8.8, -4.4), (9.65, -2.5), (10.5, 1.6), (11.5, 0.34), (13.0, 1.44), (14.8, 0),
                (16, -3.0), (21.5, -6.0)
            ]
        }
        times, values = zip(*curves[name])
        ride = np.interp(clock(self.length), times, values).astype('f')
        data *= (loudness / rms(data)) * np.power(10.0, ride / 20.0)[:, None]
        data = 0.902 * np.tanh(data / 0.902)
        data = fade(data, 0.008 if loop else 0.06, 0.012 if loop else 3.0)
        np.save(CACHE / (name + '.npy'), data)
        render(name, data, bitrate, title=title)


# Voicings are printed low to high, in concert pitch. The third and fifth columns
# also give the response notes of the divided spiccato desk.
CHORDS = [
    'D2 A2 D3 A3 E4',
    'C2 A2 D3 F3 A4',
    'Bb1 F2 D3 A3 F4',
    'G1 D2 Bb2 G3 D4',
    'F1 D2 A2 F3 E4',
    'C2 G2 E3 G3 D4',
    'G1 D2 Bb2 G3 D4',
    'A1 E2 A2 G3 E4',
    'D2 A2 D3 F3 A4',
    'C2 A2 C3 F3 D4',
    'Bb1 F2 D3 A3 F4',
    'E2 G2 C3 G3 E4',
    'D2 A2 F3 A3 E4',
    'B1 D2 G3 B3 D4',
    'C2 G2 C3 F3 D4',
    'C2 G2 E3 G3 C4',
    'Bb1 F2 D3 A3 F4',
    'A1 F2 D3 Bb3 A4',
    'G1 D2 G3 Bb3 F4',
    'F1 A2 D3 F3 A4',
    'E2 G2 D3 Bb3 G4',
    'F2 A2 C3 A3 E4',
    'G1 D2 Bb2 G3 F4',
    'A1 E2 A2 D3 E4',
    'D2 A2 F3 A3 E4',
    'C2 G2 E3 G3 D4',
    'B1 D2 G3 B3 D4',
    'Bb1 F2 D3 Bb3 A4',
    'A1 D2 F3 A3 E4',
    'G1 D2 D3 Bb3 G4',
    'Bb1 F2 D3 A3 C4',
    'A1 E2 A2 C#4 E4',
    'D2 A2 D3 F3 A4',
    'E2 G2 C3 G3 D4',
    'F2 A2 C3 F3 A4',
    'G2 D3 G3 B3 D4',
    'Bb1 F2 D3 Bb3 F4',
    'C2 G2 E3 G3 D4',
    'D2 A2 D3 F3 A4',
    'C2 A2 D3 F3 A4',
    'Bb1 F2 D3 A3 F4',
    'A1 F2 C3 A3 E4',
    'G1 D2 Bb2 G3 D4',
    'F1 A2 D3 F3 E4',
    'C2 G2 C3 E3 G4',
    'D2 G2 D3 Bb3 F4',
    'D2 A2 D3 G3 E4',
    'D2 A2 D3 A3 D4'
]
VOICINGS = [[midi(n) for n in s.split()] for s in CHORDS]
DYNAMICS = [
    0.78, 0.62, 0.78, 0.74, 0.82, 0.72, 0.82, 0.47, 0.91, 0.74, 0.92, 0.72, 0.79, 0.78, 0.74, 0.37, 0.53, 0.43,
    0.60, 0.57, 0.65, 0.75, 0.84, 0.62, 0.96, 0.92, 0.94, 0.94, 1.0, 0.97, 1.05, 0.68, 1.09, 0.99, 1.1, 1.18, 1.17,
    1.2, 1.15, 0.91, 0.81, 0.76, 0.68, 0.62, 0.46, 0.52, 0.46, 0.29
]


def strings(s):
    for i, (notes, dyn) in enumerate(zip(VOICINGS, DYNAMICS)):
        t = i * 2.0
        root, low, mid, upper, ninth = notes
        fort = 24 <= i < 40
        # The basses take a breath before the middle eight. The upper desk enters
        # in pairs, leaving room for the flute, then opening out into full strings.
        if i not in [15, 16, 17, 18, 19, 46, 47]:
            s.note('bass', root, t, 1.97, 0.80 * dyn, swell=0.13 if i % 2 else -0.14)
        if i not in [1, 7, 15, 17, 19, 23, 31, 41, 45, 47]:
            s.note('celli' if fort else 'cello', low, t + 0.03, 1.96, 0.57 * dyn, swell=0.18)
        if i not in [2, 15, 16, 17, 23, 47]:
            s.note('cello', mid, t + (0.32 if i % 4 == 2 else 0.05), 1.96 - (0.27 if i % 4 == 2 else 0), 0.47 * dyn,
                   pan=0.07, swell=0.35, depth=1.14)
        if i not in [0, 3, 7, 9, 14, 16, 20, 28, 38, 44]:
            s.note('violas' if fort else 'viola', upper, t + 0.05, 1.91, 0.46 * dyn, swell=0.26, depth=1.22)
        if i not in [1, 6, 7, 9, 13, 15, 17, 19, 23, 25, 31, 37, 41, 44, 45, 47]:
            s.note('violin', ninth, t + 0.23, 1.81, 0.30 * dyn, swell=0.55, depth=1.37)
        # Vary the spacing with a second violin line climbing above the horns.
        if i in [3, 4, 5, 10, 11, 12, 13, 14, 21, 22, 26, 27, 28, 29, 30, 32, 33, 34, 35, 36, 37, 38, 39, 40, 42]:
            s.note('trem' if i < 24 else 'violins', mid + 24, t + 0.12, 1.94, (0.16 if i < 24 else 0.23) * dyn,
                   pan=-0.55, swell=0.38, depth=1.32)
    s.line('violin', 5.5, 'G4/3 A4/5 Bb4/1 A4/4', 0.18, depth=1.35)
    s.line('violin', 13.5, 'B4/3 C5/6 G4/3 E4/2', 0.19, depth=1.3)
    s.line('viola', 15.5, 'E3/3 F3/9 D3/3 G3/6 A3/5', 0.27, depth=1.23)
    s.line('violin', 21.5, 'C5/3 D5/5 C5/1 A4/6', 0.23)
    s.line('violin', 30.5, 'Bb4/3 A4/6', 0.34, dynamic=0.44)
    s.line('violin', 43.5, 'A4/3 G4/6 F4/6 E4/8', 0.2, depth=1.37)


def wind_call(s):
    # A distant rider call. The leap of a fourth is answered by a falling third.
    s.line(
        'horn',
        0,
        './2 A3/3/.88 C4/1/.8 D4/4/1.12 F4/2 E4/2 D4/3/.93 A3/1/.74 '
        'Bb3/4/.89 G3/2/.66 A3/3/.96 D4/3 G4/2/1.04 E4/3/.91 C4/1/.67 '
        'D4/3 C4/1/.91 Bb3/2/.78 A3/5/.71',
        0.74,
        depth=1.23
    )
    s.line('flute', 2.5, 'A4/3 G4/6 F4/5 A4/1 G4/3 E4/3 D4/5', 0.19, depth=1.72)
    # The flute takes the motif up an octave and changes its answer.
    s.line(
        'flute',
        7.5,
        'A4/2/.69 C#5/1/.74 D5/4/1.16 A4/2 C5/3 E5/2/.89 D5/1/.84 '
        'F5/4/1.04 E5/1 D5/1 C5/4/.90 G4/1/.61 C5/1/.74 '
        'D5/4/1.11 F5/2 E5/3 D5/2/.90 B4/1/.87 C5/5/.91 G4/1/.62 E4/4/.72',
        0.61,
        depth=1.52,
        join=0.029
    )
    s.line('horn', 8, 'D3/6 A3/4 G3/2 F3/6 G3/5 ./1 A3/4 G3/2 D3/6 G3/6 C3/4', 0.42, depth=1.17)
    s.line('solo', 10.5, 'A4/3 G4/6 A4/3 C5/3 B4/4 G4/2 C5/4 G4/2 E4/4', 0.25, depth=1.4)
    # Exposed solo, with space between phrases.
    s.line(
        'solo',
        16,
        './1 F4/3/.75 A4/2 D5/4/1.08 C5/2 Bb4/3 D5/3 A4/4/.91 F4/1/.6 '
        './2 G4/2/.75 A4/1/.63 Bb4/2/.87 C5/4/1.08 E5/1 F5/1 D5/3 C5/1 Bb4/2/.88 A4/5/.77',
        0.48,
        depth=1.28
    )
    s.line('flute', 17, './2 D5/4 G5/4 F5/2 E5/2 D5/3', 0.22, depth=1.54)
    s.line('horns', 20, 'E3/6 F3/5 A3/1 Bb3/4 G3/2 A3/6', 0.34, depth=1.36)
    # The rising answer, divided into a full string desk and solo line.
    rising = (
        'D4/3/.91 A4/2/1.15 F4/1/.92 G4/4 E4/2/.93 D4/3/.87 G4/2 B4/1/.9 '
        'Bb4/4/1.11 A4/2/.87 D5/4/1.12 C5/2 Bb4/3 A4/2 G4/1 F4/3/.94 D4/2/.73 F4/1 E4/4/.91 C#4/2'
    )
    s.line('violins', 24, rising, 0.51, pan=-0.24, depth=1.22)
    s.line('horns', 24, rising, 0.57, transpose=-12, depth=1.27)
    s.line('solo', 26, 'D5/6 F5/4 D5/2 A4/5 D5/1 G4/4 D4/2 F4/3 C5/3 A4/6', 0.23, pan=0.15, depth=1.32)
    # Crest. The original call in octaves above the marching bass.
    crest = (
        'D4/4/1.09 A3/1/.82 C4/1/.9 E4/4/1.06 G4/2 F4/3 E4/1 D4/2 G4/3/1.19 D4/2 B3/1/.89 '
        'Bb3/2/.94 D4/3 F4/1/.98 G4/3/1.15 E4/3 D4/8/1.15 A3/3/.71'
    )
    s.line('horns', 32, crest, 0.75, pan=0.13, depth=1.24)
    s.line('violins', 32, crest, 0.50, transpose=12, pan=-0.31, depth=1.18)
    s.line('bone', 32, 'D3/4 A2/2 C3/5 G2/1 F2/6 G2/5 D3/1 Bb2/6 C3/6 D3/6 A2/4', 0.45, depth=1.38)
    s.line('flute', 34, 'A5/4 F5/2 B5/4 G5/2 F5/3 D5/3 E5/4 C5/2 D5/7', 0.27, depth=1.46)
    s.line('horn', 40,
           './2 F3/3/.89 A3/1 C4/4/.93 A3/2 Bb3/3 A3/2 G3/1 F3/5/.87 ./1 G3/6/.78 D3/6/.74 A3/4/.61 D3/7/.48', 0.56,
           depth=1.35)
    s.line('solo', 39.5, 'A4/3 F4/4 D4/2 E4/6 G4/4 F4/2 D4/6 C4/6 Bb3/6 A3/7', 0.24, depth=1.28)


def ornaments(s):
    for i, chord in enumerate(VOICINGS):
        n = i % 8
        # Let the preceding note ring across the hand change.
        shape = [
            ((0, 0), (0.5, 1), (1, 2), (2, 3), (3, 4)),
            ((1, 3), (2, 2), (3.5, 4)),
            ((0, 1), (1, 3), (3, 2), (4.5, 4)),
            ((0, 0), (1, 2), (3, 3)),
            ((0, 1), (0.5, 2), (1, 3), (1.5, 4), (3, 3), (5, 2)),
            ((0, 1), (1, 4), (2, 3)),
            ((0, 1), (1, 2), (2, 3), (3, 4)),
            ((0, 2), (3, 1))
        ][n]
        gain = [0.23, 0.21, 0.41, 0.22, 0.19, 0.24][i // 8]
        if i in (1, 3, 7, 11, 15, 25, 29, 34, 36, 41, 47):
            continue
        for off, v in shape:
            note = chord[v] + (12 if v < 2 else 12 if i in [16, 18, 19, 20, 21, 22] else 0)
            s.note('harp', note, i * 2 + off / 3, 1.8, gain * (1.23 if off == 0 else 0.77), depth=1.52)
        if i in [0, 8, 16, 21, 26, 32, 38, 44]:
            s.note('glock', chord[4] + 12, i * 2 + 0.024, 2.5, 0.065, depth=1.57)
    for i, amount in [
        (0, 1.0), (4, 0.52), (8, 0.74), (12, 0.64), (20, 0.47), (24, 0.76), (28, 0.58), (32, 0.94), (36, 0.71),
        (38, 0.91), (44, 0.55)
    ]:
        s.drum('drum', i * 2, 1.52 * amount, 0.74, depth=1.16)
        s.drum('tuba', i * 2, 0.47 * amount, 0.71, pan=-0.12, depth=1.4)
    for i, amount in [(8, 0.35), (16, 0.24), (24, 0.48), (32, 0.61), (38, 0.49)]:
        s.drum('swell', i * 2 - 1.88, amount, 0.75, 0.31, 6.0, 1.35)
    for i in [0, 16, 32, 38]:
        s.drum('bell', i * 2, 0.33, 0.56123, -0.28, 7.0, 1.44)


def main_theme():
    session = Session(96)
    strings(session)
    wind_call(session)
    ornaments(session)
    session.finish('high-court', 'I. The High Court', 128, 0.138)


def marching_strings(s):
    # Re-bow on the back half of the measure. None of the figures is automated
    # at runtime. The pressure stem can be brought up at any point in the piece.
    figures = [
        [(0, 0, 1.20), (1, 1, 0.70), (2, 2, 0.84), (2.5, 1, 0.63), (3, 0, 1.04), (4, 1, 0.66), (5, 2, 0.82)],
        [(0, 0, 1.21), (0.5, 0, 0.59), (1.5, 1, 0.86), (2, 0, 0.75), (3, 2, 1.02), (4, 1, 0.83), (5, 0, 0.62)],
        [(0, 0, 1.08), (1, 0, 0.81), (1.5, 1, 0.7), (2, 2, 0.97), (3, 0, 1.08), (4.5, 1, 0.76), (5, 2, 0.81)],
        [(0, 0, 1.16), (1, 1, 0.78), (2, 2, 0.89), (3, 1, 0.98), (4, 2, 0.80), (5, 1, 0.92), (5.5, 1, 0.64)],
        [(0, 0, 1.10), (1.5, 1, 0.92), (2, 2, 0.70), (3, 0, 1.02), (4.5, 1, 0.74)],
        [(0, 0, 1.25), (0.5, 0, 0.65), (1, 2, 0.87), (2, 1, 0.74), (3, 0, 1.08), (4, 1, 0.83), (5, 2, 0.81)],
        [(0, 0, 1.03), (1, 1, 0.85), (2, 2, 0.72), (3, 0, 1.08), (3.5, 1, 0.65), (4, 2, 0.91), (5, 1, 0.74)],
        [
            (0, 0, 1.12), (1.5, 1, 0.89), (2, 2, 0.79), (3, 1, 1.17), (4, 1, 0.86), (4.5, 1, 0.69), (5, 2, 0.9),
            (5.5, 1, 0.79)
        ]
    ]
    bow = 0
    for i, (root, lower, mid, upper, ninth) in enumerate(VOICINGS):
        t = i * 2.0
        notes = [root + 12 if root < 36 else root, lower, mid]
        strength = [0.96, 1.05, 0.88, 1.13, 1.16, 0.85][i // 8]
        if i in [7, 15, 23, 31, 39, 47]:
            strength *= 0.82
        shape = (i + (i // 8) * 3) % 8
        if 16 <= i < 20 or i in [7, 15, 23, 47]:
            shape = 4
        if i in [30, 31, 35, 37]:
            shape = 7
        for k, (off, v, gain) in enumerate(figures[shape]):
            next_offset = figures[shape][k + 1][0] if k + 1 < len(figures[shape]) else 6.0
            length = min(0.44, (next_offset - off) / 3 + 0.07)
            s.note('cspic' + str(bow % 2 + 1), notes[v], t + off / 3, length, 0.65 * gain * strength, depth=0.89)
            if off in (0, 3) or (
                i in [2, 5, 6, 12, 14, 21, 22, 24, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38] and off % 1 == 0
            ):
                high = [mid + 12, upper, ninth, upper + 12, ninth, mid + 12][int(off)]
                if high > 70:
                    high -= 12
                s.note('vspic' + str(2 - bow % 2), high, t + off / 3 + 0.008, length, 0.39 * gain * strength,
                       pan=-0.41, depth=0.90)
            bow += 1
        if i in [
            0, 2, 6, 7, 10, 12, 13, 15, 18, 20, 21, 22, 23, 26, 27, 29, 30, 31, 34, 35, 36, 37, 40, 41, 44, 45, 46
        ]:
            s.note('trem', ninth + 12, t + 0.08, 1.92, 0.27 * strength, swell=0.6, depth=1.3)
        if i in [
            0, 2, 4, 6, 8, 9, 12, 13, 16, 20, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 40,
            41, 42, 44, 46
        ]:
            s.note('bone', root + 12 if root < 37 else root, t, 1.21 if i % 2 == 0 else 0.76, 0.41 * strength,
                   swell=-0.24, accent=1.0, depth=1.34)
        if i in [4, 6, 10, 12, 14, 16, 21, 22, 24, 26, 27, 28, 29, 30, 32, 33, 34, 35, 36, 37, 38, 42, 44]:
            s.note('brass', mid, t, 0.79, 0.39 * strength, accent=1.0, depth=1.38)
            s.note('brass', upper, t + 1.0, 0.66, 0.27 * strength, accent=0.77, depth=1.35)
    s.line('horns', 6.5, 'Bb3/3 A3/4 E3/1 A3/1 D4/4', 0.46, depth=1.24)
    s.line('horn', 21.5, 'A3/3 Bb3/2 G3/3/.82 D3/1/.71 A3/4 A2/2', 0.53, depth=1.3)
    s.line('brass', 30, 'D4/3 Bb3/3 A3/4 E3/2 D3/5', 0.58, depth=1.3)
    s.line('horn', 36, 'F3/3 D3/3 E3/4 C3/2 D3/7/.83', 0.56, depth=1.2)


def percussion(s):
    # Toms flank the bass drum. A partially muted marching snare answers from
    # farther up the mountain, joining the string figure at the crest.
    drums = [
        [(0, 1), (2, 0.53), (3, 0.85), (5, 0.48)],
        [(0, 0.88), (1.5, 0.64), (3, 0.79), (4.5, 0.55), (5, 0.42)],
        [(0, 0.98), (0.5, 0.44), (1.5, 0.61), (3, 0.82), (4, 0.48), (5, 0.69)],
        [(0, 0.81), (2, 0.59), (3, 0.81), (4, 0.53), (4.5, 0.43), (5, 0.62), (5.5, 0.47)]
    ]
    for i in range(48):
        t = i * 2.0
        strength = [0.97, 1.12, 0.8, 1.17, 1.23, 0.86][i // 8]
        if i in (7, 15, 23, 39, 46, 47):
            strength *= 0.72
        if i % 2 == 0 or (23 < i < 40):
            s.drum('bassdrum', t, 4.0 * strength, 0.78 + 0.03 * (i % 3), 0.03, 2.2)
        if i in [1, 3, 5, 7, 11, 15, 19, 21, 27, 30, 31, 34, 35, 36, 37, 38, 42, 46]:
            s.drum('drum', t + 1.0, 2.5 * strength, 0.91, -0.07, 1.87)
        shape = (i + i // 8) % 4
        for j, (off, gain) in enumerate(drums[shape]):
            if 15 <= i <= 18 and j % 2:
                continue
            time = t + off / 3 + s.rng.normal(0, 0.009)
            left = (i + j) % 2 == 0
            s.drum('tenor' if left else 'muted', time, 5.1 * gain * strength,
                   (0.84 if left else 1.24) * s.rng.uniform(0.96, 1.04), -0.23 if left else 0.25, 1.18, 0.86)
            if off in (1.5, 3, 4.5) and (8 <= i < 15 or 20 <= i < 39 or i in [4, 5, 6, 42, 43]):
                s.drum('snare' if left else 'snare2', time + 0.016, 2.75 * gain * strength,
                       s.rng.uniform(0.72, 0.80), 0.33, 0.68, 1.44)
        if i in (7, 14, 22, 26, 28, 31, 34, 37, 45):
            for j in range(5):
                s.drum('snare2' if j % 2 else 'snare', t + 1.5 + j * 0.093, 1.02 * strength * (1 + 0.33 * j),
                       0.76 + j * 0.026, 0.31, 0.86, 1.4)
    for i in (0, 8, 16, 24, 28, 32, 36, 38, 44):
        s.drum('cym', i * 2.0, 0.79, 0.88, -0.27, 4.8, 1.38)
        s.drum('roll', i * 2 - 1.32, 1.93, 0.85, 0.11, 3.7, 1.1)


def pressure():
    session = Session(96, 28)
    marching_strings(session)
    percussion(session)
    session.finish('iron', 'II. The Iron Choir', 96, 0.131)


def summit():
    s = Session(21.5, 49)
    # Our first glimpse of the field. Start in the open fifth of the court
    # theme. A low swell marks the dragon entering frame at 1.5 seconds.
    s.note('violin', 'A4', 0, 2.25, 0.48, swell=0.54)
    s.note('trem', 'D5', 0.14, 2.8, 0.44, swell=0.82)
    s.note('cello', 'D3', 0, 3.0, 0.80, swell=0.62)
    s.note('bass', 'D2', 0, 3.0, 0.86, swell=0.6)
    s.drum('swell', 0.04, 0.82, 0.92, 0.28, 6.4, 1.3)
    s.drum('drum', 1.48, 3.4, 0.68, -0.10, 3.7)
    s.drum('tuba', 1.46, 1.14, 0.81, -0.18, 4.6)
    s.drum('bell', 1.49, 0.78, 0.56123, -0.28, 5.8, 1.28)
    s.line('horns', 0.24, 'A3/3/.82 D4/4.5/1.19', 0.96)
    s.line('brass', 0.75, 'D3/4.5 D3/1.5 F3/1.5 G3/3 A3/2 E3/1', 0.78, depth=1.23)
    # Climbing answers and sweeping harp.
    for when, pitches in [
        (1.55, 'D3 A3 D4 F4 A4 D5 F5 A5'),
        (3.22, 'Bb2 F3 Bb3 D4 F4 A4 D5 F5'),
        (4.37, 'C3 G3 C4 E4 G4 C5 E5 G5'),
        (5.33, 'A2 E3 A3 C#4 E4 A4 C#5 E5')
    ]:
        for k, n in enumerate(pitches.split()):
            s.note('harp', n, when + k * 0.082, 1.91, 0.44 + k * 0.018, depth=1.23)
    s.line('violins', 0.75, 'A4/3 D5/1.5 F5/3 E5/2 G5/1 A5/2 C#5/1', 0.68)
    s.line('horn', 1.5, 'F4/3 E4/2 G4/1 A4/2 E4/1', 0.82, depth=1.32)
    for when, chord in [(3.0, 'Bb1 F2 D3 Bb3 D4'), (4.0, 'C2 G2 E3 G3 C4'), (5.0, 'A1 E2 C#3 A3 E4')]:
        for instrument, n in zip(['bass', 'celli', 'violas', 'violin', 'flute'], chord.split()):
            s.note(instrument, n, when, 1.05, 0.90 if instrument == 'bass' else 0.53, swell=0.45)
        for j in range(4):
            s.drum('muted' if j % 2 else 'tenor', when + j * 0.25, 1.84 + j * 0.22, 0.75 + 0.12 * j,
                   -0.25 if j % 2 else 0.32, 0.86)
    s.drum('cym', 3.99, 1.05, 0.75, -0.34, 3.7)
    s.drum('bassdrum', 4.0, 3.85, 0.79)
    s.drum('roll', 4.44, 3.41, 0.74)
    s.drum('swell', 4.13, 1.35, 0.76, 0.32)
    # Arrival. Picardy third at 6.0s. The wings fold and the brass falls away,
    # leaving space for the call at 7.65s and its valley echo.
    for name, n, level in [
        ('bass', 'D2', 1.18),
        ('celli', 'D3', 0.91),
        ('bone', 'A2', 0.91),
        ('horns', 'A3', 0.75),
        ('brass', 'D4', 0.96),
        ('violas', 'F#4', 0.77),
        ('violins', 'A4', 0.77),
        ('violin', 'D5', 0.8),
        ('flute', 'F#5', 0.53)
    ]:
        s.note(name, n, 6.0, 1.44, level, swell=-0.72, accent=0.90)
    s.note('violin', 'A4', 7.18, 2.1, 0.26, swell=0.25)
    s.note('bass', 'D2', 7.23, 2.11, 0.46, swell=0.29)
    s.drum('cym', 6.0, 1.44, 0.94, -0.35, 3.9)
    s.drum('bassdrum', 6.0, 4.85, 0.82)
    s.drum('bell', 6.0, 0.94, 1.12246, 0.22, 4.6, 1.31)
    # Victory UI. The call returns, now in the major mode and in a wider space.
    fanfare = 'A3/1.5/.9 D4/3/1.12 F#4/1.5 E4/1.5 D4/3 B3/1.5 A3/1.5 D4/9'
    for name, offset, level in [('horns', 0, 0.80), ('violins', 12, 0.69), ('bone', -12, 0.56)]:
        s.line(name, 4.25, fanfare, level, transpose=offset, depth=1.29)
    for when, chord, d in [
        (8.6, 'D2 A2 D3 F#4 A4', 1.9),
        (10.5, 'G1 D2 G3 B3 D4', 1.5),
        (12.0, 'A1 E2 C#3 A3 E4', 1.0),
        (13.0, 'D2 A2 D3 F#4 A4', 3.6)
    ]:
        for name, n, level in zip(['bass', 'celli', 'viola', 'violin', 'flute'], chord.split(),
                                  [0.94, 0.70, 0.58, 0.45, 0.39]):
            s.note(name, n, when, d, level, swell=0.48 if when == 8.6 else -0.52)
        for k, n in enumerate(chord.split()):
            s.note('harp', midi(n) + 12, when + 0.057 * k, 2.1, 0.42, depth=1.42)
        if when >= 10:
            s.drum('drum', when, 2.46, 0.82)
    s.drum('swell', 9.01, 0.72, 0.90, 0.33, 4.0)
    s.drum('bell', 10.5, 0.85, 0.74915, -0.28, 6.4)
    s.drum('cym', 13.0, 0.84, 0.85, -0.32, 6.2)
    s.drum('bell', 13.0, 0.93, 0.56123, -0.26, 7.4)
    for k, n in enumerate(['A4', 'D5', 'F#5', 'A5']):
        s.note('harp', n, 14.15 + k * 0.24, 3.0, 0.35 - k * 0.024, depth=1.68)
    s.note('glock', 'D6', 15.43, 4.2, 0.092, depth=1.7)
    s.finish('wings', 'III. As the Wings Unfurl', 128, 0.162, loop=False)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('takes', nargs='*', default=['theme', 'pressure', 'summit'])
    for take in parser.parse_args().takes:
        {'theme': main_theme, 'pressure': pressure, 'summit': summit}[take]()
