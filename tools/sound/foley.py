"""Offline mountain foley session, effects synthesis, assembly and sprite packing."""
import json
import numpy as np
from scipy import signal
from studio import (PI, RATE, clock, bp, fade, fit, frames, mono, noise, normal,
                    peak, pitch, place, read, render, rms, room, scale)
from sources import CACHE, HERE, FIELD

rng = np.random.default_rng(4172)
clips = {}


def env(t, *points):
    x,y = zip(*points)
    return np.interp(t,x,y).astype('f')


def slow(t, step=.14):
    n = 2+int(t[-1]/step)
    x = rng.uniform(-1,1,n)
    phase = t/step
    i = phase.astype('i')
    u = .5-.5*np.cos((phase-i)*PI)
    return (x[i]+u*(x[i+1]-x[i])).astype('f')


def air(n, lo, hi, slope=2):
    return noise(rng.integers(0,2**32),n,lo,hi,slope)


def band(x, hz, bw):
    return scale(bp(x,hz-bw/2,hz+bw/2))


def take(name, rate=1., lo=40, hi=14200, length=4.):
    if isinstance(name, tuple):
        prefix, index = name
        name = f'{prefix}_{index:03}'
    if '.' not in name:
        name += '.ogg'
    data = pitch(mono(read(name)), rate, length)
    return normal(fade(bp(data,lo,hi),.0006,.014))


def field(name, start, end, rate=1., duration=0., lo=50, hi=6950):
    """Align short grains at similar waveform phases for independent pitch and time."""
    a = mono(read(FIELD[name])[frames(start):frames(end)])
    a = pitch(bp(a,lo,hi),rate)
    if duration and abs(len(a)-frames(duration))>10:
        n = frames(duration)
        b = np.zeros(n,'f')
        length = frames(.056)
        overlap = frames(.024)
        step = length-overlap
        reach = frames(.008)
        cross = np.sin(np.linspace(0,PI/2,overlap))**2
        b[:length] = a[:length]
        for i in range(step, n-length, step):
            pos = round(i*(len(a)-length)/(n-length))
            left, right = max(0,pos-reach), min(len(a)-length,pos+reach)
            fit_score = signal.correlate(a[left:right+overlap],b[i:i+overlap],mode='valid')
            loc = left + np.argmax(fit_score)
            buf = a[loc:loc+length]
            b[i:i+overlap] = b[i:i+overlap]*(1-cross) + buf[:overlap]*cross
            b[i+overlap:i+length] = buf[overlap:]
        a=b
    return normal(fade(a,.024,.131))


def trail(x, level=.26, seconds=2., predelay=.05):
    return x+room(x,seed=rng.integers(2**31),seconds=seconds,predelay=predelay,depth=level)


def fold(x, overlap):
    n = frames(overlap)
    y = x[n:].copy()
    u = np.linspace(0, PI/2, n, dtype='f')
    y[-n:] = y[-n:]*np.cos(u) + x[:n]*np.sin(u)
    return y


def save(name,x,body=.145,attack=.002,release=.023,loop=False):
    assert name not in clips and x.ndim==1
    x = bp(x,27,14900)
    gain = min(.984/peak(x),body/rms(x))
    x = .87*np.tanh(x*gain*1.38)
    if not loop:
        x = fade(x,attack,release)
    else:
        x = fade(x,.006,.006)
    clips[name] = x.astype('f')


def wind():
    """Low ridge turbulence and shrill gusts at different correlation lengths."""
    duration = 22.
    t = clock(duration)
    # Several uncorrelated masses of air and a moving cavity resonance.
    swell = 1 + .31*slow(t,2.4) + .21*slow(t,.86) + .12*slow(t,.31)
    low = air(duration,29,185) * .46 + air(duration,85,445)*.25
    stereo = []
    for channel in range(2):
        vortex = .42*air(duration,56,315) + .27*air(duration,186,825)
        high = air(duration,560,1890)*.12 + air(duration,960,5300)*.066
        x = (low + vortex) * swell + high*(.68 + .31*slow(t,.24) + .21*slow(t,.54))*swell**2
        whistle = np.zeros_like(t)
        for h,k in [(422,.17),(780,.11),(223,.22),(1500,.044)]:
            narrow = air(duration+9,h*.92,h*1.1,3)
            rate = 1.+.11*slow(t,1.33)+.041*slow(t,.26)
            swept = np.interp(np.cumsum(rate), np.arange(len(narrow)),narrow)
            whistle += swept * np.maximum(0,.32+slow(t,1.46)) * k
        x += whistle * (.85+.31*slow(t,.82))
        stereo.append(fold(x,3.2))
    out=np.stack(stereo,axis=1)
    out=.87*np.tanh(out * (.145/rms(out)))
    out=fade(out,.006,.008)
    render('pass',out,112,title='Wind at the pass')


def gravel(length, amount, number, loft, size=1.):
    """Stone chips, with loosening clusters, occlusion and increasing impact times."""
    y = np.zeros(frames(length),dtype='f')
    for i in range(number):
        off = length * (rng.random()**loft)
        if off > length-.012:
            continue
        d=rng.uniform(.014,.064)*size
        t=clock(d)
        f0=rng.uniform(510,3200)/size
        f1=f0*rng.uniform(1.31,2.31)
        hardness=rng.uniform(.12,.75)
        a=(np.sin(2*PI*t*f0)+.57*np.sin(2*PI*t*f1))*np.exp(-11*t/d)
        a+=air(d,800,10100)*np.exp(-5*t/d) * hardness
        place(y,fade(a,.00048,.003),off,rng.uniform(.24,1.2)*(.3+.7*(1.-off/length)))
    return normal(y)*amount


def tap(length, freq, decay, rough=.2):
    t=clock(length)
    u=freq*t + .61*(1.-np.exp(-t*61))
    y=(np.sin(u*2*PI)+.41*np.sin(u*3.17*PI)+air(length,140,2400)*rough)*np.exp(-t*decay)
    return normal(fade(y,.001,.016))


def footgear():
    for i in range(4):
        pace = rng.uniform(.84,1.)
        foot = take(['footstep00','footstep04','footstep08','footstep00'][i],pace,64,7400)
        heel = take(('footstep_concrete',i),pace*.93)
        boot = np.zeros(frames(.34),'f')
        place(boot,heel,0,.71)
        place(boot,foot,.021,.69)
        place(boot,tap(.11,113+14*i,40),.031,.21)
        place(boot,take('handleSmallLeather'+('2' if i%2 else ''),1.21,520,7300),.04,.16)
        save(f'stone{i}',boot+gravel(.34,.14,26,2.3),body=.113)
        timber=boot*.42
        place(timber,take(('footstep_wood',i),pace*.91),.003,.83)
        place(timber,take(('impactPlank_medium',i%3),pace*1.66,115,2800),.019,.41)
        place(timber,tap(.24,174+i*14,22,.12),.007,.21)
        save(f'wood{i}',timber,body=.125)
        iron=fit(boot*.69,.56)
        place(iron,take('metalLatch',.59*pace,170,4700),.007,.13)
        place(iron,take(('impactPlate_medium',i%3),pace*.51,110,7100),.017,.46)
        place(iron,take('metalClick',1.61,610,7300),.033,.064)
        place(iron,take('beltHandle2',.62,340,6000,length=.3),.012,.11)
        place(iron,tap(.27,219-i*19,15,.42),.014,.22)
        save(f'iron{i}',iron,body=.102)
        dirt=fit(boot*.78,.4)
        place(dirt,take(('footstep_grass',i),pace*1.33,1100,9600),.06,.38)
        dirt+=gravel(.4,.54,115,2.4)
        save(f'gravel{i}',dirt,body=.114)
        grass=fit(boot*.41,.42)
        place(grass,take(('footstep_grass',i),pace*1.17,95,7200),.015,.95)
        place(grass,take('cloth3',pace*1.76,420,2850),.037,.28)
        save(f'grass{i}',grass,body=.104)
        fabric=take(f'cloth{i+1}',pace*1.17,125,9800)
        gear=fit(fabric,.48)
        place(gear,take('beltHandle'+str(1+i%2),pace*.72,780,10800),.06,.097)
        place(gear,take('handleSmallLeather'+('2' if i%2 else ''),pace,145,5250),.052,.28)
        save(f'leather{i}',gear,body=.12)
    body=fit(take('dropLeather',.84),.61)
    place(body,take(('impactSoft_heavy',2),1.06,80,935),.01,.74)
    place(body,take('clothBelt',1.24,200,8400),.064,.34)
    place(body,tap(.32,76,16),.025,.68)
    save('land',body)
    grip=fit(take('handleSmallLeather',1.09),.37)
    place(grip,take('cloth4',1.53,90,4850),.004,.66)
    place(grip,take('dropLeather',1.41,110,3200),.024,.74)
    place(grip,take('metalLatch',.75,620,10700),.099,.21)
    save('grip',grip)
    start=fit(take('drawKnife2',1.18,1300,12600),.87)
    place(start,take('chop',.74),.115,1.21)
    place(start,take(('impactWood_heavy',1),.85),.106,.99)
    place(start,take(('impactPlate_medium',2),1.27,2400),.133,.41)
    place(start,take('beltHandle2',1.03,700),.181,.32)
    save('dagger',trail(start,.29,1.0))
    rope=fit(take('cloth3',.82),.66)
    place(rope,take('cloth2',.72),.064,.57)
    place(rope,take('handleSmallLeather2',.51,150,1710),.089,.39)
    place(rope,tap(.26,135,16),.056,.51)
    save('rope',rope)


def metalwork():
    for i in range(3):
        chain=np.zeros(frames(.84),'f')
        for j in range(10):
            rate = rng.uniform(.39,.96)
            name = ['beltHandle2','metalClick','metalLatch','metalClick','beltHandle1'][j%5]
            time = rng.uniform(.012,.11)+.0033*j**2
            place(chain,take(name,rate,300,10100),time,.54*rng.uniform(.58,1.13)/(1+.13*j))
        place(chain,take(('impactPlate_medium',i),.78,110,4300),.008,.44)
        place(chain,take('anvil.wav',.44,210,7400),.033,.11)
        save(f'chain{i}',trail(chain,.21,.83))
        # Slow stick-slip and a groan from the post under bending load.
        length=1.67
        t=clock(length)
        shape=env(t,(0,0),(.08,.66),(.295,.41),(.43,.11),(.55,.88),(.69,.97),
                  (.86,.39),(1.03,.16),(1.26,.03),(1.66,0))
        hz=env(t,(0.,17.),(.23,104.),(.45,26.),(.72,145.),(.96,43.),(1.12,28.),(1.55,8.))
        hz*=(.91+.14*i)*(1+.53*slow(t,.11)+.29*slow(t,.028)+.22*slow(t,.006))
        phase=np.cumsum(hz/RATE,dtype=float)
        impulses=np.zeros_like(t)
        idx=np.flatnonzero(np.diff(np.floor(phase)))
        impulses[idx]=rng.uniform(.12,1.1,len(idx))
        stick=np.zeros_like(t)
        for frequency,q,g in [(169,5.,.16),(322,7.,.24),(473,14.,.36),(858,18.,.25),
                              (1210,19.,.25),(1670,15.,.14),(2750,16.,.10)]:
            b,a=signal.iirpeak(frequency*(.86+i*.12),q,fs=RATE)
            stick+=scale(signal.lfilter(b,a,impulses))*g
        strain=(stick+.13*air(length,120,670)+.079*air(length,350,3300))*shape*(1+.48*slow(t,.036))
        place(strain,take('handleSmallLeather',.49,145,2480),.21,.43)
        place(strain,take(('impactPlank_medium',i),.49,75,1600),.1,.87)
        place(strain,take(('impactWood_heavy',i),.53,94,3440),.58,.66)
        save(f'creak{i}',trail(strain,.31,1.45),.141,release=.14)
    grind=fit(take('rack.wav',.37,95,2900,length=8.1),8.1)*.32
    t=clock(8.1)
    grit=air(8.1,110,345)*.12+air(8.1,450,1350)*.043+air(8.1,900,4200)*.019
    grind+=grit*(1+.35*slow(t,.082)+.32*np.sin(t*2.4))
    place(grind,take('metal.wav',.68,120,2100,length=7.8),.33,.64)
    place(grind,take('rumble.wav',1.1,60,425,length=8),.06,.55)
    for i in range(10):
        place(grind,take(('impactPlate_medium',i%3),.47,120,2770),.03+.812*i,.43)
        place(grind,take(('impactPlank_medium',i%3),.56,110,1730),.12+.812*i,.36)
    save('wheel',fold(grind,1.6),loop=True)
    for i in range(2):
        t=clock(.81)
        shape=env(t,(0.,0.),(.03,.77),(.17,1.),(.43,.71),(.55,.87),(.81,0.))
        grain=(air(.81,430,3100)*.21+air(.81,90,790)*.27)*shape*(1+.4*slow(t,.018))
        place(grain,take('scrape.wav',.49+.1*i,385,6250),.009,.35)
        grain+=gravel(.81,.77,170,1.18)
        save(f'scrape{i}',grain,release=.07)
    for i in range(2):
        y=gravel(1.84,.96,98,2.85,1.11)
        place(y,take(('impactMining',i),.87,770,11000),.012,.28)
        for j in range(12):
            time=.031+.012*j**2+rng.uniform(-.012,.012)
            s=take(('impactWood_light',j%4),1.46-.042*j,390,8250)
            place(y,s,time,.67*np.exp(-j*.15))
        save(f'chips{i}',trail(y,.48,2.1,.159),release=.18)


def breath():
    for i in range(3):
        duration = .95
        t = clock(duration)
        source = air(duration,90,8200)
        roughness = slow(t,.025)
        inhaled = env(t,(0.,0.),(.044,.22),(.16,.83),(.24,.75),(.33,.17),(.42,0.))
        exhaled = env(t,(.36,0.),(.445,.48),(.523,.89),(.57,.86),(.73,.43),(.94,0.))
        # The raised soft palate opens up between the in and out breaths.
        inhale=band(source,1180+74*i,760)*.38 + band(source,1860,710)*.32+band(source,3590,1810)*.17
        exhale=band(source,718-34*i,440)*.45+band(source,1350,716)*.42+band(source,2820,1250)*.14
        inhale += band(source,432,160)*.13
        exhale += band(source,315,143)*.21
        airflow = (inhale*inhaled + exhale*exhaled)*(1+.16*roughness+.09*slow(t,.011))
        pitch_hz=(181-12*i)*(1.-.44*t+.05*slow(t,.046))
        cycles=np.cumsum(pitch_hz/RATE,dtype=float)
        voice=signal.sawtooth(2*PI*cycles,.81)
        voice=bp(voice,115,1370)*env(t,(.445,0.),(.501,.63),(.64,.27),(.8,0.))
        y=airflow+voice*.16
        save(f'breath{i}',y,body=.173,release=.051)
    t=clock(.52)
    heart=np.zeros_like(t)
    for off,f,g in [(0.,68.,1.),(.169,85.,.68)]:
        k=clock(.299)
        pitch_hz=f*(.78+.67*np.exp(-k*33))
        phase=2*PI*np.cumsum(pitch_hz/RATE,dtype=float)
        y=(np.sin(phase)+.28*np.sin(phase*2.12)+air(.299,55,165)*.39)*np.exp(-k*21)
        place(heart,fade(y,.017,.05),off,g)
    save('heart',heart,body=.18)


def lightning():
    total=6.5
    t=clock(total)
    envelope=env(t,(0.,0.),(.09,.41),(.18,.24),(.29,.85),(.49,.51),(.72,1.),(1.1,.55),
                 (1.5,.67),(2.2,.29),(2.6,.53),(3.2,.22),(4.2,.31),(5.5,.08),(6.5,0.))
    y=(air(total,25,164)*.59+air(total,60,265)*.32+air(total,120,580)*.12)
    y*=envelope*(1.+.32*slow(t,.066)+.24*slow(t,.21))
    for i in range(12):
        k=clock(.72)
        z=(air(.72,70,1150)+.27*air(.72,325,2350))*np.exp(-k*11)
        place(y,fade(z,.009,.091),rng.uniform(.06,.84),rng.uniform(.08,.39))
    place(y,take('roll.wav',.59,58,440),.51,.38)
    z=fit(field('thunder',11.16,17.66,lo=35,hi=1430),total)
    save('thunder',trail(.68*y+.86*z,.42,3.1,.11),.171,release=.35)


def valley():
    length=7.4
    y=np.zeros(frames(length),'f')
    place(y,take('bell.wav',.56123,140,2300,length=7.3),.06,.62)
    for i in range(15):
        rate=rng.uniform(.62,1.14)
        time=rng.uniform(.18,length-.5)
        name='anvil.wav' if i%3==0 else ('impactPlate_medium',i%3)
        place(y,take(name,rate,190,4300),time,rng.uniform(.12,.41))
    for i in range(6):
        place(y,take('muted.wav',.84,70,450),3.3+i*.49,.37)
    for i in range(35):
        dur=rng.uniform(.40,1.16)
        t=clock(dur)
        hz=rng.uniform(128,263)*(1.+.19*slow(t,.33)+.051*slow(t,.058))
        phase=2*PI*np.cumsum(hz/RATE,dtype=float)
        v=signal.sawtooth(phase,.72)
        shout=band(v,713,271)*.59+band(v,1240,368)*.37+band(v,2360,668)*.14
        place(y,fade(shout,.09,dur*.58),rng.choice([1.17,5.08])+rng.uniform(-.21,.26),rng.uniform(.022,.045))
    save('court',trail(bp(y,84,2400),1.31,3.8,.064),body=.134,release=.67)


def beast():
    # A throat with two imperfectly entrained folds. Pressure and aperture
    # sweep together, with a low growl under the much higher territorial call.
    for i in range(2):
        duration = [3.85,3.23][i]
        t=clock(duration)
        t_norm=t/duration
        pressure=env(t_norm,(0.,0.),(.018,.29),(.063,.68),(.14,.95),(.22,1.),
                     (.31,.88),(.39,.64),(.53,.75),(.60,.42),(.75,.23),(.92,.02),(1.,0.))
        aperture=env(t_norm,(0.,.11),(.04,.42),(.17,1.),(.24,.89),(.44,.45),(.57,.62),(.75,.19),(1.,.06))
        pitch_hz=(32. + 67.*aperture + i*23)*(1.+.11*slow(t,.077)+.018*slow(t,.012))
        phase=2*PI*np.cumsum(pitch_hz/RATE,dtype=float)
        throat=signal.sawtooth(phase,.75)+.81*signal.sawtooth(phase*.537,.63)
        throat+=.26*air(duration,88,2760)+.36*signal.sawtooth(phase*1.432,.84)
        throat*=1.+.47*np.sin(.28*phase)+.29*np.sin(.071*phase)+.24*slow(t,.014)
        resonant=(band(throat,146,129)*.42+band(throat,313,154)*.33+
                  band(throat,740,350)*(.21+.22*aperture)+band(throat,1280,245)*.17)
        hiss=air(duration,450,3650)*.19*aperture
        cry_hz=(357+812*aperture)*(1.+.064*slow(t,.084)+.026*np.sin(37*t))
        shriek=signal.sawtooth(np.cumsum(2*PI*cry_hz/RATE,dtype=float),.81)
        shriek=bp(shriek,370,3800)*np.maximum(0,aperture-.55)**2
        y=(.13*throat+.28*resonant+.34*hiss+shriek*.25)*pressure
        place(y,take('rumble.wav',1.36,35,710),.07,.23)
        place(y,take('metal.wav',.53,190,1470),.11,.15)
        if i==0:
            place(y,field('bear',9.98,12.22,.73,2.18,74,5120),.01,.92)
            place(y,field('bison',2.36,3.71,.82,1.84,90,4230),.02,1.62)
            place(y,field('elk',2.38,5.32,.57,2.22,294,5940),.06,.84)
            place(y,field('elk',2.38,5.32,.34,2.34,294,5940),.19,.61)
            place(y,field('bison',10.55,12.21,1.08,1.45,90,3190),1.58,.36)
        else:
            place(y,field('bear',26.63,29.33,.94,2.08,103,4950),.01,.84)
            place(y,field('bison',7.37,8.77,.94,1.6,106,4830),.05,.83)
            place(y,field('elk',12.3,15.55,.41,2.18,321,6130),.11,.48)
            place(y,field('elk',2.4,5.1,.67,2.21,311,5700),.05,.41)
        y=np.tanh(1.27*y)
        save(f'roar{i}',trail(y,.59,3.3,.092),body=.196,release=.4)
    for i in range(2):
        length=1.31
        t=clock(length)
        pressure=env(t,(0.,0.),(.09,.13),(.21,.56),(.29,.91),(.33,.83),
                     (.438,1.),(.511,.39),(.66,.16),(.95,.05),(1.31,0.))
        y=air(length,44,275)*.53+air(length,130,720)*.27+air(length,510,3750)*.116
        y*=pressure*(1.+.26*slow(t,.022))
        flap=take('cloth'+str(2+i),.49,74,4230)
        place(y,flap,.13,.56)
        place(y,take('cloth4',.39,130,2500),.28,.61)
        place(y,take('drum.wav',.79,30,610),.31,.97)
        place(y,tap(.32,63,13,.14),.358,.77)
        save(f'wing{i}',trail(y,.31,1.64),body=.18,release=.16)
    length=2.63
    t=clock(length)
    y=(air(length,32,180)*.76+air(length,100,395)*.34)*np.exp(-t*3.7)
    for off in [0.,.025,.144,.28]:
        place(y,take('bassdrum.wav',rng.uniform(.51,.91),28,680),off,1.1)
        place(y,tap(.55,71,13),off,1.04)
        place(y,take(('impactPlank_medium',rng.integers(0,3)),.75,100,4300),off+.021,.63)
    y+=gravel(length,.81,430,2.4,1.66)
    save('impact',trail(y,.72,2.61,.066),body=.18,release=.35)


def badges():
    for i,(name,strokes,duration) in enumerate([
            ('hover',[(0.,.84)],.23),('select',[(0.,.63),(.069,1.26)],.64),
            ('back',[(0.,.56)],.43), ('checkpoint',[(0.,.56),(.10,.84),(.23,1.12)],1.37),
            ('split',[(0.,.56),(.078,.84),(.17,1.12),(.33,1.68)],1.84)]):
        y=np.zeros(frames(duration),'f')
        for delay,rate in strokes:
            if i>0:
                place(y,take('harp-D4.wav',rate*.893),delay,.24)
            place(y,take('bell.wav',rate,320,7300),delay,.024 if i==0 else .082)
        place(y,take('metalClick',1.26,810,9300),.002,.51)
        place(y,take('handleSmallLeather2',1.37,240,6240),.0,.51)
        if i > 0:
            place(y,take('cloth3',.89,270,6800),0.,.31)
        if i>2:
            place(y,take('drawKnife1',1.02,540,12000),0.,.16)
            place(y,take('drum.wav',.77,33,520),.009,.55)
        save(name,trail(y,.52,1.9,.018),release=duration*.61)


def pack():
    # Offsets are written into a TS module so the runtime makes a single request
    # for all gesture, physical and distant effects. Padding isolates MP3 frames.
    sections=[np.zeros(frames(.08),'f')]
    where = frames(.08)
    table={}
    for key, values in clips.items():
        table[key]=[round(where/RATE,6),round(len(values)/RATE,6)]
        gap=np.zeros(frames(.067),'f')
        sections.extend([values,gap])
        where+=len(values)+len(gap)
    track = np.concatenate(sections)
    render('foley',track,80,title='The Gauntlet | Foley')
    out = HERE.parents[1]/'src'/'sound'/'clips.ts'
    source = '// Generated by tools/sound/foley.py. Seconds into the local sound sprite.\n'
    source += 'export const clips = {\n'
    source += ''.join(f'  {name}: [{off}, {d}],\n' for name,(off,d) in table.items())
    source += '} as const\n\nexport type Clip = keyof typeof clips\n'
    out.write_text(source)
    (CACHE/'offsets.json').write_text(json.dumps(table))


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
