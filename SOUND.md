# Music and Sound

The orchestral score was written for this game. Its opening call passes from the strings to the horns, then returns in D major at the summit. The melody and percussion follow the same 48 bars of 6/8. The second part can join on the current beat at any point during a run.

## Audio Files

The website requests these files from `/assets/the-gauntlet/sounds/`. The standalone build uses `/the-gauntlet/sounds/`. Their combined size is 4,000,532 bytes.

| File in `public/sounds/` | Length | First request | Contents |
| --- | ---: | --- | --- |
| `high-court.mp3` | 96 s | First interaction | I. The High Court. Stereo main theme with strings, flute, harp and horns |
| `pass.mp3` | 18.8 s | First interaction | Stereo mountain wind rendered from layers of turbulent noise |
| `foley.mp3` | 69.88 s | First interaction | 55 mono cues packed together for individual playback and spatial placement |
| `iron.mp3` | 96 s | Entering play | II. The Iron Choir. Synchronized short bows, drums and low brass |
| `wings.mp3` | 21.5 s | Third ascent or later | III. As the Wings Unfurl. Summit fanfare and victory reprise |

[Soundscape](src/sound/index.ts) mixes these parts with Web Audio. On Chromium, `prepare()` opens a disconnected, suspended context during loading to cover the time the audio device takes to open. A trusted gesture calls `unlock()`. Muted startup defers sound downloads until unmute. Effects, ambience, music and master volume have independent gain ramps. A hidden tab suspends playback. Decoding or download failures leave gameplay available.

The mixer follows camera orientation and applies distance loss, high frequency damping and two delayed cliff reflections. Boot sounds follow the rider's stride, with four variations per surface. Fatigue, exposure and falling affect breath, heartbeat, wind and the orchestration. Dragon calls layer processed animal recordings with modeled low vocal frequencies. The landing includes the initial strike, airborne grit and a gust.

## Summit Synchronization

Entering `finish` or calling `cue('finish')` starts the same fanfare once. Use `cue(name, dragon, strength)` for each visible action and pass the same world position in `SoundFrame.dragon` for moving audio. Entering `complete` preserves the musical tail. Returning to the menu fades it out.

| Time from summit | Cue | Strength | Action |
| ---: | --- | ---: | --- |
| 1.50 s | `wing` | 0.65 | First approach |
| 3.40 s | `fledgling('wing')` | | Andarna banks toward Violet |
| 4.00 s | `wing` | 1.00 | Wings spread |
| 5.91 s | `fledgling('wing')` | | Andarna flares |
| 6.00 s | `impact` | 1.00 | Touchdown |
| 7.12 s | `fledgling('land')` | | Andarna touches down |
| 7.65 s | `roar` | 1.00 | Call in a break in the score |
| 8.92 s | `fledgling('reply')` | | Andarna answers Tairn |
| 10.50 s | Mode `complete` | | Victory screen |

The adult's cadence affects the wingbeats and voice. Only Violet's arrival uses the second set of cues, spatialized at the smaller dragon's own position. A skip advances the sound cursor past earlier events. Viewing a dragon keeps the music in its completed state. An explicit replay restarts the fanfare and timed cues.

## Recordings and Attribution

[Source index](tools/sound/sources.py) lists individual filenames, source revisions and download URLs. The score, arrangements, synthesis, edits and mixing code are original to this project. Only the five rendered files ship. No browser requests go to the recording archives.

- **Versilian Studios.** [VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) provides instrument and percussion performances under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The renderer uses [this source revision](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e).
- **Kenney.** [Impact Sounds](https://kenney.nl/assets/impact-sounds) and [RPG Audio](https://kenney.nl/assets/rpg-audio) supply raw steps, material impacts, metal, knife, cloth and leather recordings under CC0 1.0. The build reads a [pinned mirror](https://github.com/Mcamento8/open-game-sfx-index/tree/34bbe8b525b5ceff3804915ea745532af11f6055/audio).
- **National Park Service.** The [Yellowstone Sound Library](https://www.nps.gov/yell/learn/photosmultimedia/soundlibrary.htm) identifies its recordings as public domain. The following field recordings contribute to the creature voices and mountain weather.

| Recording | Credit | Recorded |
| --- | --- | --- |
| [Bison Rut](https://www.nps.gov/yell/learn/photosmultimedia/sounds-bison.htm) | National Park Service, Jennifer Jerrett | 2014-08-07 |
| [Elk Bugle Two](https://www.nps.gov/yell/learn/photosmultimedia/sounds-elk.htm) | National Park Service, Neal Herbert | 2013-10-23 |
| [Grizzly Bear's Roar](https://www.nps.gov/yell/learn/photosmultimedia/grizzlysounds.htm) | National Park Service and MSU Acoustic Atlas, Jennifer Jerrett | 2016-06-26 |
| [Thunder (and American robin)](https://www.nps.gov/yell/learn/photosmultimedia/sounds-thunder.htm) | National Park Service, Jennifer Jerrett | 2014-07-04 |

## Rebuild the Audio

The normal game build uses the included MP3 files. To rebuild them, install Python, NumPy, SciPy, `curl` and FFmpeg with `libmp3lame`. Run these commands from the repository root.

```sh
python tools/sound/sources.py
python tools/sound/score.py
python tools/sound/foley.py
```

- `sources.py` downloads the recordings to `tools/sound/cache/`.
- `score.py` renders the score. Pass one or more of `theme`, `pressure` and `summit` to render selected parts.
- `foley.py` regenerates [`clips.ts`](src/sound/clips.ts) with the new offsets. Keep this file and `foley.mp3` together.

[`studio.py`](tools/sound/studio.py) handles resampling, dynamics, room reflections and encoding.

## Verification and Recording

Use Playwright with the matching browser downloads and a local Chrome installation. The isolated [listening stage](tools/sound/index.html), tests and recorder stay outside the production application.

```sh
node tests/sound/play.mjs chrome chromium webkit firefox chrome-touch webkit-touch chrome-compact
node tests/sound/record.mjs
npm run build
node tests/sound/live.mjs
```

The recordings go to `tools/sound/cache/`.

The browser suite checks deferred activation, actual MP3 decoding, both stereo channels, left and right camera pans, gain controls, all surfaces, the changing orchestration, summit transition, silence and cleanup. The compact profile starts muted and simulates a 2 GB device. Full decoded buffers used about 68.4 MB at 32 kHz and 51.3 MB at 24 kHz in the compact test. These values exclude browser overhead.

### Measurements

The recorded Chrome test exercised the mixer for 2,537 frames. The 95th percentile JavaScript update took 0.1 ms and the 99th took 0.2 ms. A 36.94 s test mix measured -17.1 LUFS integrated and -2.2 dB true peak. This sequence exercises the mixer independently of rendering. The live test opens a local production build, enters play, moves, pauses and resumes three times, then jumps. These are local measurements. Touch emulation and Playwright WebKit do not establish results on a physical phone or in shipping Safari.

### Capture Game Audio

[`installSoundCapture`](tools/sound/capture.mjs) taps this game's master output in a local test page and writes 16-bit stereo WAV. It uses neither the microphone nor system audio. Install it before navigation, start after the first gesture and stop before closing or navigating the tab. To align a video frame with the WAV, subtract `startMs` from the frame's `performance.now()` timestamp (ms). `driftMs` compares the wall clock interval with the captured sample duration.

```js
const capture = await installSoundCapture(page);
await page.goto(url);
await page.locator('[data-act="begin"]').first().click();
const { startMs } = await capture.start(wavPath);
// Drive the game and timestamp the video frames here.
const { durationMs, driftMs } = await capture.stop();
```
