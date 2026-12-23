"""Offline orchestra and sound stage sources. All recordings CC0 or public domain."""

import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
CACHE = HERE / 'cache'
PUBLIC = HERE.parents[1] / 'public' / 'sounds'
ORCHESTRA = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/'
KENNEY = 'https://raw.githubusercontent.com/Mcamento8/open-game-sfx-index/34bbe8b525b5ceff3804915ea745532af11f6055/audio/'
YELLOWSTONE = 'https://www.nps.gov/nps-audiovideo/legacy/mp3/imr/avElement/'
FIELD = {
    'bison': 'YELL-BisonRut-JenniferJerrett.mp3',
    'elk': 'yell-ElkBugle2.mp3',
    'bear': 'yell-YELLgrizzlyC20160626SM303143.mp3',
    'thunder': 'yell-Thunderandbirds140704.mp3'
}
# Keys are the original file names. Every pitch is verified against the performance
# before being mapped into the score. Different sections use different conventions.
INSTRUMENTS = {
    'bass': ('Strings/Solo Contrabass/SusNV/BKCtbss_SusNV_{}_v1_rr1', 'E0 G0 A#0 C1 D1'),
    'cello': ('Strings/Cello Section/susvib/susvib_{}_v1_1', 'C1 E1 G1 B1 D2 F2 A2 C3'),
    'celli': ('Strings/Cello Section/susvib/susvib_{}_v3_1', 'C1 E1 G1 B1 D2 F2 A2 C3'),
    'viola': ('Strings/Viola Section/susvib/ViolaEns_susvib_{}_v1_1', 'C2 E2 G2 B2 D3 F3 A3'),
    'violas': ('Strings/Viola Section/susvib/ViolaEns_susvib_{}_v2_1', 'D2 G2 B2 D3 F3 A3 C4'),
    'violin': ('Strings/Violin Section/susVib/VlnEns_susVib_{}_v1', 'G2 B2 D3 F#3 A3 C4 E4 G4'),
    'violins': ('Strings/Violin Section/susVib/VlnEns_susVib_{}_v2', 'G2 B2 D3 F#3 A3 C4 E4 G4'),
    'solo': ('Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_{}_p', 'A3 C4 E4 G4 A4 C5 E5'),
    'trem': ('Strings/Violin Section/Trem/VlnEns_Trem_{}_v1', 'D3 A3 C4 E4 G4'),
    'cspic1': ('Strings/Cello Section/spic/spic_{}_v2_RR1', 'C1 E1 G1 B1 D2 F2 A2 C3'),
    'cspic2': ('Strings/Cello Section/spic/spic_{}_v2_RR2', 'C1 E1 G1 B1 D2 F2 A2 C3'),
    'vspic1': ('Strings/Viola Section/spic/Violas_spic_{}_v2_rr1', 'C2 E2 G2 B2 D3 F3 A3'),
    'vspic2': ('Strings/Viola Section/spic/Violas_spic_{}_v2_rr2', 'C2 E2 G2 B2 D3 F3 A3'),
    'harp': ('Strings/Harp/KSHarp_{}_mf', 'D2 F2 A2 C3 E3 G3 B3 D4 F4 A4 C5 E5'),
    'flute': ('Woodwinds/Flute/susvib/LDFlute_susvib_{}_v1_1', 'C3 E3 A3 C4 E4 A4'),
    'horn': ('Brass/F Horn/sus/MOHorn_sus_{}_v1_1', 'G1 A#1 D2 F2 A2 C3 D4 F4'),
    'horns': ('Brass/F Horn/sus/MOHorn_sus_{}_v2_1', 'G1 A#1 D2 F2 A2 C3'),
    'brass': ('Brass/F Horn/sus/MOHorn_sus_{}_v3_1', 'G1 A#1 D2 F2 A2 C3'),
    'bone': ('Brass/Tenor Trombone/sus/tenortbn_sus_{}_v2_1', 'A#0 D#1 F1 A#1 D2 F2 C3'),
    'glock': ('Percussion/Glock/glock_medium_{}', 'G4 C5 G5')
}
PERCUSSION = {
    'bassdrum': 'Percussion/BDrumNewhit_v6_rr1_Sum',
    'drum': 'Percussion/BDrumNewhit_v4_rr2_Sum',
    'tenor': 'VSCO 1 Percussion/drums/other/ethnic/giant/sticks/EthnicLargeSticks_hit_f_1',
    'muted': 'VSCO 1 Percussion/drums/bass/bdrum_muted_mf_1',
    'snare': 'Percussion/Snare2-HitNS_v5_rr1_Sum',
    'snare2': 'Percussion/Snare2-HitNS_v3_rr2_Sum',
    'cym': 'Percussion/susCymb1-hit_mp_rr1',
    'swell': 'Percussion/susCymb1-cresc-Short_v1',
    'tuba': 'Percussion/gongHit_mf',
    'roll': 'VSCO 1 Percussion/drums/bass/bdrum_roll_short_2',
    'metal': 'Percussion/gongscrape_pp',
    'scrape': 'Percussion/susCymb1-scrape1_v1',
    'drone': 'Percussion/bassdrum_rub1_v1',
    'rumble': 'Percussion/bassdrum_rub3_v1',
    'anvil': 'Percussion/Anvil_Hit1_v1_Sum',
    'ratchet': 'Percussion/Ratchet1-Crank_v1_rr1_Sum',
    'rack': 'Percussion/Ratchet1-Slow_v1_rr1_Sum',
    'bell': 'Percussion/TB_hit_C4_v4_rr1'
}
IMPACT = {
    'footstep_concrete': 5,
    'footstep_wood': 5,
    'footstep_grass': 5,
    'impactMetal_light': 4,
    'impactMetal_medium': 4,
    'impactMetal_heavy': 3,
    'impactPlank_medium': 3,
    'impactSoft_heavy': 3,
    'impactWood_light': 4,
    'impactWood_heavy': 3,
    'impactPlate_medium': 3,
    'impactMining': 3
}
RPG = (
    'beltHandle1 beltHandle2 cloth1 cloth2 cloth3 cloth4 clothBelt clothBelt2 '
    'creak1 creak2 creak3 drawKnife1 drawKnife2 dropLeather footstep00 '
    'footstep04 footstep08 handleSmallLeather handleSmallLeather2 metalClick '
    'metalLatch metalPot1 metalPot2 chop'
)


def samples():
    for key, (pattern, notes) in INSTRUMENTS.items():
        for note in notes.split():
            yield f'{key}-{note}.wav', ORCHESTRA + quote(pattern.format(note) + '.wav')
    for key, path in PERCUSSION.items():
        yield f'{key}.wav', ORCHESTRA + quote(path + '.wav')
    for kind, count in IMPACT.items():
        for i in range(count):
            key = f'{kind}_{i:03}.ogg'
            yield key, KENNEY + 'impact-sounds/' + key
    for name in RPG.split():
        yield name + '.ogg', KENNEY + f'rpg-audio/{name}.ogg'
    for name in FIELD.values():
        yield name, YELLOWSTONE + name


def fetch(pair):
    name, url = pair
    path = CACHE / name
    if path.exists():
        return
    temp = path.with_suffix('.tmp')
    subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '90', url, '-o', str(temp)], check=True)
    with temp.open('rb') as data:
        head = data.read(4)
        if head not in [b'RIFF', b'OggS'] and not head.startswith((b'ID3', b'\xff')):
            raise ValueError(f'Unexpected audio format in {name}')
    temp.rename(path)


if __name__ == '__main__':
    CACHE.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, _ in enumerate(pool.map(fetch, samples())):
            if not i % 10:
                print('Retrieved', i, flush=True)
