# The Gauntlet Validation

The checks below cover each release separately. Test counts, asset sizes and timings refer to the listed game releases. See [Player Input Tests](QA-INPUT.md) for the local test commands and [Website Release](deploy/README.md) for production checks.

## Website Move

23 December 2026 · [Play The Gauntlet](https://krishvmehta.com/the-gauntlet) · [Game release ce957d8](https://github.com/KrishMehta/the-gauntlet/commit/ce957d80b5aeb6f21019e8998f563ec898ec442c)

The new address returned HTTP 200. The previous address returned a permanent 308 redirect. The slash and HTML variants preserved the test query string. All 146 game files matched the clean release. The 39 other website files and the desktop and mobile homepage captures matched the baseline. The game remains unlisted.

In Chrome, a tab opened on the previous build loaded another rider after the switch. Its score and unlocked rider survived a refresh. On the live site, a Time Trial finish, settings, checkpoints and ghost playback survived a reload. See the [release checks](deploy/README.md) for the commands.

## Rider Models and Selection

21 December 2026 · [Play the game](https://krishvmehta.com/the-gauntlet) · [Game release d47937d](https://github.com/KrishMehta/the-gauntlet/commit/d47937d555c3eb33dda02b815c058d2c61c1dbbd) · [Rider models and controls](RIDER.md)

In **Change rider**, select **Xaden Riorson** and **View in 3D**. The first view includes his hair, open collar, left forearm and crossed arms. Click, tap or press **Z** to cycle through face, full figure and upper body. Drag to turn. The eleven appearances use the same movement rules.

### Visual Review

- Compared the new meshes at front, side and back angles, including a 1493 × 839 desktop at device pixel ratio 2. The upper-body view is intentionally closer than the previous starting position. It stays inside the 3D renderer with the same skeletal animation and materials as the course.
- Checked the scar across Xaden’s left brow, eye direction, stubble, curl silhouette, neck markings and contact of the hands and sleeves. Recalibrated the warm brown skin materials across his face, neck, chest, forearms and hands. The lighting of the selection scene is fitted to each portrait. Course lighting varies with the view.
- Each rider has a single supplied view. The side and back of the head, hidden uniform surfaces and lower body are modeled interpretations. The static portraits are available separately in the picker.
- The [rig tests](tools/rider) exercised the eleven playable and eleven reduced meshes on both skeletons. They cover expressions, movement, hand and foot placement, changing the level of detail, replay ghosts, rotating and pinching the model, gesture cancellation and the locked view. A second asset build reproduced all 74 binary assets.

### Production and Regression Checks

- Vercel served deployment `dpl_E6z1yPY6YYBx6qZJ3i1vrTWzJnoE` through the existing Git integration. The only website changes were two references in the game’s HTML page and 26 additional files in its asset directory. The game page and all 142 isolated assets matched the clean release by SHA-256. Earlier versioned files remain available to open tabs.
- [Direct visits and refresh](tests/playability/revisit.mjs) succeeded at the requested URL. The HTML and HTTP response both specify `noindex, nofollow, noarchive`. Among [45 public paths](https://github.com/KrishMehta/krishvmehta.com/blob/main/scripts/site-check.mjs), only the game changed. All 39 unrelated static files were identical. Desktop and phone [homepage comparisons](https://github.com/KrishMehta/krishvmehta.com/blob/main/scripts/check-appearance.mjs) matched pixel for pixel with the same site clock and decoder. Both sets of 38 links were unchanged. The game is absent from the sitemap and the portfolio.
- Tested selection, cancellation and wraparound in Chrome, Microsoft Edge, Firefox and WebKit at nine viewport sizes. Verified that a tab open at the prior release could fetch a previously unseen rider and retained scores and an earned Liam unlock on reload.
- Ran all three modes in the browser. Simulated controller and touch input completed the normal route and an alternate route with a rope recovery and the dagger. Tested all nine practice starts, falling, restarting, ledge catches, the 30-second recovery penalty, Time Trial penalties, settings and four audio controls. Also tested absent WebGL, unavailable local storage or audio, GL context loss and interrupted asset transfers. The smaller portrait remained selectable when a full-size image failed.
- One automated touch tap timed out during the return to the title. A clean rerun of that entire profile passed. Seven direct taps at the Settings button centre between 50 and 1100 ms after choosing Xaden or Garrick all succeeded, including during the entrance animation.
- On the live site, a [recorded Presentation Day run](tests/playability/realtime.mjs) with Xaden finished in 53.01 seconds with zero falls, rope catches or penalties. Playwright sent keyboard and mouse input in Chrome 159 using the normal browser clock. The 1920 × 1080 Ultra capture on the Apple M5 Pro measured 60.00 frames per second over 3,180 frames, with a 95th percentile frame interval of 16.8 ms. Sgaeyl arrived, Liam unlocked and a reload retained progress.
- Separate [live runs for every rider](tests/playability/dragons.mjs) used a controlled frame clock and the same player controls. Verified each arrival and replay against the dragon meshes drawn by WebGL, including Tairn and Andarna for Violet. The twelve designs also appeared in the sky. The previous summit and flight models were unchanged.
- The [iPhone 17 Pro simulator](tests/playability/ios) running Safari 26.5 passed public-site selection, zoom, rotation and gameplay tap checks, including a fresh start with no prior website data. The separate local simulator benchmark at 874 × 338 measured 59.82 frames per second over the course and 60.01 during the arrival. No physical device or controller measurements were taken. Desktop Safari automation was unavailable. Its settings were left intact.

### Rendering and Loading

The [GPU measurements](tests/playability/frame-cost.mjs) below sampled rendering work across the course on an Apple M5 Pro. The timer measures GPU work, which is only one part of frame delivery.

| Setting | Viewport | Median GPU time | 95th percentile |
| --- | --- | ---: | ---: |
| Low | 844 × 390 | 2.03 ms | 3.41 ms |
| Medium | 1280 × 720 | 3.11 ms | 12.92 ms |
| High | 1600 × 900 | 7.45 ms | 15.01 ms |
| Ultra | 1920 × 1080 | 14.41 ms | 24.26 ms |

The [cold-load comparison](tests/playability/delivery.mjs) used a local server at 20 Mbps and 120 ms of simulated latency. The updated title appeared in 10.78 seconds on the desktop profile and 7.45 seconds on the mobile profile. The earlier build measured 10.75 and 7.29 seconds in the same test. A return visit to production transferred zero bytes of versioned game assets from the server.

### Repeat the Rider Checks

Follow the [game build instructions](README.md) and [model checks](RIDER.md#verification). Use the included assets for play. See [`RIDER.md`](RIDER.md#rebuilding-the-assets) for source photographs and other inputs to the optional rebuild.

Check portraits, gestures, prior saves and Liam's locked and unlocked states. The second command checks every rider and dragon pairing.

```sh
node --import tsx tests/playability/roster.mjs
node --import tsx tests/playability/dragons.mjs
```

To repeat Xaden's recorded run and produce the short edit in `showcase/`, install FFmpeg and run the following commands.

```sh
FILM_RIDERS=1 FILM_XADEN=1 WIDTH=1920 HEIGHT=1080 QUALITY=3 VIDEO=1 AUDIO=1 NAME=flight node --import tsx tests/playability/realtime.mjs
node tools/film.mjs flight focus showcase
```

See [mobile checks](tests/playability/ios/README.md) for the separate simulator tests.

## The Twelve Dragons

21 December 2026 · [Play the game](https://krishvmehta.com/the-gauntlet) · [Game release ee6de39](https://github.com/KrishMehta/the-gauntlet/commit/ee6de39d43fc1bdb62ddbe60dfcfbc4c1caf745f)

Choose a rider, finish the course and select the dragon name on the result. **V** also opens the 3D view. On Violet's run it switches dragons. [Dragon guide](DRAGONS.md) covers the twelve designs and their controls.

### Production Checks

- The clean game URL returned 200 without a redirect. The robots tag and X-Robots-Tag both read `noindex, nofollow, noarchive`. A direct visit, a second visit and a refresh each reached the title. The page and all 116 files in the isolated asset directory matched the expected SHA-256 hashes.
- Vercel deployment `dpl_8D5gjSJU9j6ssMrVT4wBZUyhW596` was built on the existing production branch. Seven files changed, all within the game. Of 45 checked routes only the game response changed. The same 39 original site files matched the baseline. The sitemap and homepage still have no link to the game. Homepage screenshots matched byte for byte at the two test sizes under the same font, time and decoding conditions. The same 38 links remained on each.
- Eleven [full runs](tests/playability/dragons.mjs) on the public URL used Chrome, 1920 × 1080, Ultra and one initially empty profile. Production was tested with player controls and a controlled animation clock. The test compared the actual rendered models to a separate table using the shape and colour data uploaded to WebGL. It sampled eight moments per arrival, compared the visible names and replayed every finish. The result and local records were unchanged after inspection and replay.
- The first full run earned Liam. In a separate live session, finishing from the final Practice checkpoint left Liam locked with the expected tribute. Completing a full Time Trial unlocked him. The next run completed Presentation Day with Liam using a rescue rope and the dagger. Deigh appeared on Liam's run. Only Violet's run displayed two dragons on the field. The live title was observed separately for 102 seconds of game time. All twelve smaller models were seen in the title view and during play.

| Rider | Dragon on the field | Live test mode |
| --- | --- | --- |
| Violet | Tairn and Andarna | Presentation Day |
| Rhiannon | Feirge | Time Trial |
| Ridoc | Aotrom | Practice |
| Sawyer | Sliseag | Presentation Day |
| Jack | Baide | Time Trial |
| Dain | Cath | Practice |
| Imogen | Glane | Presentation Day |
| Bodhi | Cuir | Time Trial |
| Xaden | Sgaeyl | Practice |
| Garrick | Chradh | Presentation Day |
| Liam | Deigh | Time Trial |

### Local Verification

- 54 simulation and integration tests, nine asset checks and eight existing website tests passed. Additional live tests used an emulated controller to open and rotate the inspection camera, change the view, switch between Tairn and Andarna, and return to the score. Local full-course tests used browser touch input and an emulated gamepad on both the main route and the rope and climbing dagger route. Persistence tests covered records, the ghost, all nine practice starts, pre-update saves and a tab left open across an upgrade. Separate tests deliberately interrupted downloads, changed riders mid-load and retried.
- Firefox reached the field with Violet, Xaden, Rhiannon and Liam. Microsoft Edge reached it with Violet, Xaden and Jack. WebKit and Chrome touch runs covered Violet, Xaden and Liam. Layout checks covered 36 sizes per engine in Chrome and WebKit, including phone portrait and short landscape screens. The final results and dragon controls remained reachable.
- In the [art inspector](tools/drake.ts), 113,984 moving camera sight lines and 2,646,000 inspection view samples had no recorded obstruction or framing failures. [Sampling Violet's pair](tests/playability/pair.mjs) at 120 Hz for 24 seconds found no overlaps between the sampled moving models. These checks supplement visual inspection of the rendered scenes.
- On an iPhone 17 Pro simulator running Safari 26.5, a local [real-time input test](tests/playability/ios/benchmark.mjs) completed all five ascents in 53.12 seconds and reached the new result. Safari showed the full tab bar and an 874 × 292 viewport. Taps opened Tairn, switched to Andarna, changed the view and replayed the arrival. The average was 59.90 fps during play and 60.02 fps in the ending. A separate test opened the public URL in Safari, checked the rider menu and Liam lock, changed views, moved, jumped and paused with touch input. Neither a physical iPhone nor a physical controller was available.

### Rendering and Delivery

On the Apple M5 Pro, Chrome 159.0.8154.113 used Metal via ANGLE. Both [real-time keyboard runs](tests/playability/realtime.mjs) on the public URL took 53.01 seconds in Presentation Day, with zero falls, rope catches or penalties. Each run averaged 60.00 fps during gameplay and 60.00 fps during the arrival at Ultra, 1920 × 1080. The 95th percentile frame interval was 16.7 ms in play and at most 16.8 ms on landing. These are browser frame timings on this machine.

The dragon recording captured six minutes of gameplay with game audio. After Violet earned Liam, the other ten riders came through the unlocked final Practice ramp. All ten finished without falling, and no partial course set a Practice best. The 80-second edit uses the captured animations and sound effects with a continuous mix of two tracks from the game's score. The separate Presentation Day recording includes the complete climb and ending in one shot.

[GPU frame measurements](tests/playability/frame-cost.mjs) over the course on the same Mac used the timer query extension. The values exclude other browser and display work.

| Setting | Viewport | Median | 95th percentile | Peak |
| --- | ---: | ---: | ---: | ---: |
| Low | 844 × 390 | 1.43 ms | 1.83 ms | 4.52 ms |
| Medium | 1280 × 720 | 2.02 ms | 2.63 ms | 6.94 ms |
| High | 1600 × 900 | 3.69 ms | 4.77 ms | 8.20 ms |
| Ultra | 1920 × 1080 | 5.17 ms | 6.71 ms | 8.22 ms |

A [cold comparison](tests/playability/delivery.mjs) of the two website builds at an emulated 20 Mbps and 120 ms latency measured an increase of 210,441 bytes on each profile. The desktop menu went from 20.74 MB and 10.60 seconds to 20.95 MB and 10.73 seconds. The compact menu went from 12.69 MB and 6.99 seconds to 12.90 MB and 7.30 seconds. A separate [live run](tests/playability/revisit.mjs) reached the menu in 5.37 seconds, then 2.90 and 2.87 seconds on repeat and refresh with no network transfer for the versioned assets. Load times depend on device and connection.

### Repeat the Dragon Checks

Use Node 24, the dependencies from `npm ci`, local Chrome and, for the other engines, the corresponding Playwright browsers. These commands are for the current game folder.

```sh
npm test
npm run test:assets
npm run build
SITE=dist SKY=1 PAD=1 REPLAY=1 AT=1.98,2.62,3.35,5.35,6.72,7.84,9.78,10.4 npm run test:dragons
SITE=dist MOBILE=1 WIDTH=844 HEIGHT=390 DETAILED=1 npm run test:dragons -- Violet Xaden Liam
SITE=dist npm run test:course
SITE=dist NAME=frames node --import tsx tests/playability/frame-cost.mjs 0 1 2 3
RATE=120 TO=24 node --import tsx tests/playability/pair.mjs
CHECK=30 RATIOS=.462,.75,1,1.06,1.333,1.778,2.165,2.89 node tools/drake.mjs
```

Use `URL=https://krishvmehta.com/the-gauntlet` in place of `SITE=dist` for the matching public release of the dragon checks. [Deployment](deploy/README.md) explains the production build, previous version assets and site checks.

## Earlier Releases

<details>
<summary>Portrait Refinement</summary>

21 December 2026 · [Public game](https://krishvmehta.com/the-gauntlet) · [Game release d08816d](https://github.com/KrishMehta/the-gauntlet/commit/d08816d4cb0bc4e9277861bdd0daefee6cef6fd7)

Choose **Change rider**, open **View in 3D** and click or tap the model to zoom. Drag to turn. The opening close-up uses each reference's perspective. The course and viewer use the same heads. See [Riders](RIDER.md) for the modelling steps, limitations, assets and rebuild instructions.

### Visual Checks

We compared all eleven in-game close-ups to the supplied portraits. A second set of checks covered side views, profiles, the back of each collar, cropped and folded sleeves, wrist poses and the fit of the belt and boots. At both detail levels, the 46-joint rigs passed the [browser tests](tests/rider/verify.mjs) for motion, equipment changes, eye direction, limb contact, costume transitions and resource reuse. All 74 assets, with 1,030,333 weighted vertices in total, and the camera table rebuilt byte for byte.

As a diagnostic, the [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) ran locally on all eleven references and browser frames. After aligning each pair with a 2D translation, uniform scale and rotation, we averaged the distance between 468 corresponding points, in units of the reference distance between the outer eye corners. Each rider had equal weight.

| Frame set | Mean distance as a fraction of eye span |
| --- | ---: |
| Previous release | 5.68% |
| Previous heads with the camera and pose refit | 2.44% |
| New release on the live game | 1.45% |

This measures the match in projected feature placement. The same images guided the fitting. These numbers cannot measure photorealism or the accuracy of unseen profiles. The previous mesh viewed from the revised camera accounts for part of the improvement. The [technical notes](RIDER.md) describe how the visible and inferred surfaces differ.

### Functional Checks

- Both builds and the 49 simulation and integration tests, nine asset checks and eight unrelated website tests passed. The [course checks](tests/playability/summit.mjs) drove the standard and alternate routes with virtual controller and touch input, including rope rescue, the dagger, ascent splits, the 30-second penalty and nine Practice starts.
- [Roster checks](tests/playability/roster.mjs) passed on Chrome, Firefox, WebKit and Microsoft Edge. The live game also passed on Chrome with a new local save. The tests selected the ten starting riders, checked Liam's locked line and inactive selection, verified that using only the final checkpoint did not unlock him, finished a Time Trial, then selected Liam and completed Presentation Day. [Upgrade checks](tests/playability/upgrade.mjs) from each of the three prior packed versions preserved the saved results and unlock.
- [Input checks](tests/playability/inputs.mjs) with `QA_PART=menu` passed in all nine combinations of keyboard, emulated controller and touch with Chrome, Firefox and WebKit. [Session](tests/playability/session.mjs), [network interruption](tests/playability/interruptions.mjs) and repeat-visit checks passed. The interruption suite deliberately produces errors and checks recovery. Firefox logged nonfatal shader, depth-filter and texture allocation warnings.
- On a new iPhone 17 Pro simulator running iOS 26.5, Safari's first-use tip initially covered Change rider. The updated [XCTest](tests/playability/ios/Checks/Test.swift) confirms dismissal before continuing. Native Safari on the public URL then passed the roster, locked tribute, 3D selection, initial climb, pause, settings, checkpoint restart and jump checks. Saved screenshots show the zoom and side turn on Imogen.
- The full-speed keyboard run below used the real browser clock and real key events. The repeatable roster and route suites used scheduled inputs on a controlled clock. All movement came from the game simulation. No test needed a position override to reach the summit.

### Performance

[Real-time Presentation Day](tests/playability/realtime.mjs) on the production URL finished in **53.008 s** with zero falls, rescues or penalties. Chrome 159 used Metal on an Apple M5 Pro at 1920 × 1080 on Ultra. The browser reported 60.00 fps across 3,180 climbing frames and 631 frames of the summit sequence. The 95th percentile play frame interval was 16.8 ms. The recorded game and audio were captured together.

The [graphics profiler](tests/playability/frame-cost.mjs) sampled 32 positions during each local production run on the same machine. These GPU times measure rendering work. Display refresh limits the observed frame rate.

| Quality | Resolution | Median GPU | 95th percentile | Peak sample |
| --- | ---: | ---: | ---: | ---: |
| Low | 844 × 390 | 1.50 ms | 2.22 ms | 5.90 ms |
| Medium | 1280 × 720 | 1.76 ms | 2.49 ms | 7.60 ms |
| High | 1600 × 900 | 3.86 ms | 5.36 ms | 6.32 ms |
| Ultra | 1920 × 1080 | 5.55 ms | 7.05 ms | 8.55 ms |

In the [local iOS frame test](tests/playability/ios/benchmark.mjs), Safari on the same simulated iPhone completed Presentation Day in 53.00 s. During play it recorded 3,170 frames at 59.83 fps (95th percentile interval 17 ms) and during the final sequence it recorded 631 at 60.00 fps. A first attempt stopped short of the wheel exit. The revised test followed the visible prompt to advance to the gold strip before jumping. No physics or course changes were made. These simulator results reflect the Mac's GPU. Physical phones and hardware game controllers were not tested in this pass.

The [loading comparison](tests/playability/delivery.mjs) used empty Chrome profiles with 20 Mbps download and 120 ms latency against both website builds. The first baseline measurement was discarded when Chrome reported a network change. The rerun passed. Times below are individual measurements and will vary.

| Cold menu | Prior build | Updated | Prior time | Updated time |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 19.60 MB | 20.74 MB | 10.10 s | 10.55 s |
| Compact | 11.80 MB | 12.69 MB | 6.85 s | 6.97 s |

The [live cache check](tests/playability/revisit.mjs) reached the title in 8.04 s, then 2.75 s on a repeat visit and 2.82 s after refresh. Both repeats reused all versioned assets. Other first-load samples varied from 5.69 s to 19.17 s. Large first downloads remain a constraint on slow connections.

### Production Isolation

Vercel assigned `krishvmehta.com` to deployment `dpl_FcZvnX4Qh4pJP8y9huop3Makf99L` for the game-only update. Of 45 public route records, only the game page changed compared with `ce4ee70`. It served HTTP 200 directly with `noindex, nofollow, noarchive` in HTML and the response header. The game is absent from the sitemap and homepage. Both sets of 38 homepage links and the desktop and phone screenshots matched byte for byte. The [live manifest check](tools/release-check.mjs) verified all 112 game files, including dependencies kept available for previous tabs. The existing Vercel configuration and unrelated site files were unchanged.

### Repeat the Portrait Checks

See [the project README](README.md), [release steps](deploy/README.md) and [native iOS checks](tests/playability/ios/README.md). The advanced measurements require Playwright, Chrome, the built release, and access to local browser processes. FFmpeg is needed to export MP4s.

```sh
npm test
npm run test:assets
npm run build
node tests/rider/verify.mjs
npm run test:roster
QA_PART=menu npm run test:inputs
npm run test:course
node tests/sound/play.mjs chrome webkit firefox chrome-touch webkit-touch chrome-compact
node tests/sound/live.mjs dist
node tests/playability/resilience.mjs
node tests/playability/viewports.mjs
node --import tsx tests/playability/frame-cost.mjs 0 1 2 3
WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
MODE=practice NAME=practice WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
MODE=trial NAME=trial BLADE=1 WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
```

Run the interrupted download, cache and bandwidth tests against the [production build](deploy/README.md).

```sh
SITE=dist node tests/playability/interruptions.mjs
SITE=dist node tests/playability/revisit.mjs
node tests/playability/delivery.mjs dist
```

The screenshot and recording tools are local test code and have no production entry points. To export a new video, reserve about 4 GB for the temporary frame sequence, then use the commands below. This records the game’s Web Audio graph and the browser tab only.

```sh
NAME=summit VIDEO=1 AUDIO=1 FILM_RIDERS=1 WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
node tools/film.mjs summit riders .work/film
node tools/film.mjs summit short .work/film
node tools/film.mjs summit share .work/film
node tools/film.mjs summit full .work/film
```

</details>

<details>
<summary>Eleven-Rider Release</summary>

21 December 2026 · [Play on the public site](https://krishvmehta.com/the-gauntlet) · Game releases [1555e57](https://github.com/KrishMehta/the-gauntlet/commit/1555e571730c50cc109564bf8290ce772ea9d8ad) and [ce4ee70](https://github.com/KrishMehta/the-gauntlet/commit/ce4ee70861cf1fa810d6b433f2fcbb5c83a1bd0b).

### Rider Selection and Unlock

The ten available riders keep their order from the supplied references, with Liam moved to slot 11. All eleven portraits come from the supplied images. The 3D models are interpretations made for the shared climbing rig. See [the workshop](RIDER.md) for the head, hair, gear and texture sources.

- [Browser tests](tests/playability/roster.mjs) started on an empty profile, selected the ten starting models and checked the locked portrait, caption and unavailable selection. Finishing from the last practice checkpoint left Liam locked after a reload. Finishing a full Time Trial in 50.83 s awarded Liam. The results shortcut opened his preview, allowed a return to the score, and saved him when selected. Reloading kept the choice. A subsequent Presentation Day run with Liam reached the top by the side rope and dagger in 82.24 s, including a 30 s rescue penalty.
- [Save tests](tests/progress.test.ts) cover all three modes, corrupt records, storage failure and earlier valid scores. The [upgrade check](tests/playability/upgrade.mjs) switched builds while a six-rider game was running. The tab could load a previously unseen model, finish a full Practice run, reload into the new game and use Liam. The five splits and saved selection index survived.
- [Menu checks](tests/playability/menu.mjs) covered keys, mouse, virtual controller and touch across Chrome, WebKit and Firefox. The roster flow also passed in Microsoft Edge. The [layout checks](tests/playability/viewports.mjs) covered 27 browser and viewport combinations. [Network failure tests](tests/playability/interruptions.mjs) exercised a delayed choice, failed portrait and model downloads, cancellation, retry and thumbnail fallback.
- [Native Safari](tests/playability/ios/README.md) ran on an iPhone 17 Pro simulator with iOS 26.5 against the public rider release. XCTest confirmed the eleven slots, Liam's locked tribute, Imogen's 3D view and selection, touch controls, sprint, jump, pause and retry. No physical phone or gamepad was available. The simulator establishes behavior and layout. Its timing cannot establish device performance.

### Models and Gameplay

| Check | Result |
| --- | --- |
| Builds | Standalone and website builds passed TypeScript checks. All 49 simulation and integration tests, 9 art checks and 8 website tests passed. |
| Art | 74 rider files and 593,849 weighted vertices checked. The offline model and texture pipeline reproduced the baked rider files byte for byte. |
| Rig and animation | [Model checks](tests/rider/verify.mjs) passed for eleven full and eleven reduced models. Checked gestures, changes of expression, idle clearance, costume swaps, ghost rendering and contact across both rigs. Cycling through models returned to 42 geometries and 26 active textures. |
| First spinning post | Different incoming strides exposed a trailing boot snapping onto the first roller. The rider now prepares the step on the approach. 320 repeated sprints passed with two body rigs, 80 entries each at 30 and 60 fps. |
| Routes | [Controller and touch trials](QA-INPUT.md) completed five ascents on the standard route and the side rope and dagger route. Verified nine practice starts, five split times, scores, penalties and recovery. |

The scheduled tests send player controls at fixed frame intervals. The simulation determines the outcome. No test teleports the player along the course. The real-time test uses the browser's own clock, keyboard events and the visible timer. Test harnesses stay outside the website.

### Timing on the Mac

The real-time runs on both public rider builds used Chrome 159, Metal and an Apple M5 Pro at 1920 × 1080 on Ultra. Violet finished Presentation Day in 53.008 s with no falls or penalties. Play averaged 60.00 fps over 3,180 frames, with a median interval of 16.7 ms and a 99th percentile of 16.8 ms. The recording from the final release captured 6,668 compositor frames at 59.94 fps, with stereo sound from the game. The measured clock drift over the 111.2 s recording was 10.2 ms. The video exporter used the frame timestamps to align the images to the captured audio.

The [graphics profiler](tests/playability/frame-cost.mjs) measured the revised stride build across 32 points in each run on the same Mac. These are GPU timer query durations for the sampled rendering work. They exclude the rest of the browser frame.

| Quality | Resolution | Median GPU | 95th percentile | Peak sample |
| --- | ---: | ---: | ---: | ---: |
| Low | 844 × 390 | 0.71 ms | 1.01 ms | 3.55 ms |
| Medium | 1280 × 720 | 1.22 ms | 1.51 ms | 3.61 ms |
| High | 1600 × 900 | 3.34 ms | 3.90 ms | 7.72 ms |
| Ultra | 1920 × 1080 | 4.75 ms | 5.89 ms | 7.81 ms |

### Loading and Website Checks

The eleven WebP portraits and their thumbnails total about 2.34 MB. They load on demand in the rider menu. The [controlled comparison](tests/playability/delivery.mjs) between the prior game and the initial eleven-rider release used the same 20 Mbps link and 120 ms latency.

| Cold menu | Requests | Before | Riders | Earlier time | Rider time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop | 22 | 19.11 MB | 19.60 MB | 10.12 s | 10.17 s |
| Compact | 19 | 11.30 MB | 11.80 MB | 6.79 s | 6.89 s |

The [public cache check](tests/playability/revisit.mjs) on the final build reached the menu in 6.09 s, then in 2.67 s and 2.68 s on repeat and reload. Both repeat visits reused every versioned resource without transferring its contents. Other first visits took up to 21.42 s. A cold visit still depends substantially on the connection and device.

The final Vercel deployment serves the direct address without a redirect. Compared with the pre-update snapshot, only the game changed in 45 route checks. All 39 other public files matched their SHA-256 digests. Home page captures with a fixed clock and the 38 links matched on desktop and phone. No game reference appeared on those pages or in the sitemap. The page has robots and Googlebot meta directives and the game responses carry `X-Robots-Tag: noindex, nofollow, noarchive`. The 85 verified responses include 15 versioned files for open tabs from the preceding builds. The scoped release procedure is in [`deploy/README.md`](deploy/README.md).

</details>

<details>
<summary>Six-Rider Release</summary>

21 December 2026 · [Public game](https://krishvmehta.com/the-gauntlet) · Game release [e1d9974](https://github.com/KrishMehta/the-gauntlet/commit/e1d9974be7f2eabfc6b65b5d9a6e5a776fb56fbf) in the private game repository.

### Test Coverage

The course tests operate the rider using movement, jump, grip, sprint and other controls. They never set the character's position, write a checkpoint, fill stamina or skip an obstacle. Two different timing methods were used.

- [Real-time runs](tests/playability/realtime.mjs) use the browser's own clock, ordinary Playwright key presses and the visible HUD timer. Practice displays whole seconds, so its test measures the time between rendered frames beginning with the first forward key. The route planner supplies an input schedule. The browser decides what happens to the character. The captures use frames from Chrome's compositor and a copy of the game's stereo output.
- [Scheduled runs](tools/run-course.mjs) control animation frame intervals and send browser inputs at known offsets. This makes small timing changes reproducible and allows screenshots at specific points. [Controller and touch runs](tests/playability/summit.mjs) send standard gamepad samples and multitouch contacts. These runs establish playability and correctness. Their wall time does not measure rendering speed.

| Check | Result |
| --- | --- |
| TypeScript and production build | Passed. Both the standalone and website builds were checked. |
| Simulation and integration | 45 tests passed, including art package integrity, collision, momentum, falls, recoveries, the moving wheel, reaction delays, both pillar sequences, alternative routes, landing dragon, rigging clearance, saves and ghost interpolation |
| Art and asset tests | 9 checks passed including 49 rider files and 287,675 weighted vertices. The additional pose suite passed on all six full models and six lighter variants. |
| Desktop playthroughs | Chrome 159, Edge 159, Firefox 153 and Playwright WebKit 26.5 reached the end through keyboard controls. The cross-browser runs used scheduled inputs. |
| Inputs and mode rules | 172 checks passed across nine browser and input profiles, then nine penalty checks. Retested direction holds in Firefox, WebKit and Chrome after fixing a double step on the gamepad. The release candidate passed both full routes on touch and controller input. |
| Viewports | Chrome, WebKit and Firefox passed nine combinations each, from 568 × 233 to 1024 × 530 in landscape, plus portrait checks at 360 × 640 and 393 × 749. These checks include title choices, settings, riders, HUD and pause touch targets. |
| Full Time Trial | Five splits, a 763-sample best-run ghost, cinematic skip, settings and unlocked obstacles survived refresh. The same public URL session then started at the last Practice checkpoint and finished with the dagger. That partial practice run could not replace a full-course best. |
| Camera | Swept four angles at six checkpoints. Inspected the rider, grips and foot placement, wall clearance, hanging camera, switchbacks, wheel opening and final ramp. |
| Audio | Checked the six regular, compact and touch mixer profiles. The audio graph stayed silent until a permitted gesture, muted startup made no audio requests and the stereo mix was captured from the game. |
| Failure handling | Chrome, Firefox and WebKit showed a retry without downloading 3D content when WebGL 2 was withheld. Movement worked without floating-point color targets, audio or local storage. Verified recovery after interrupted downloads, a lost WebGL context and failed character selection. A delayed model could not override a later choice. |
| Existing site | All eight existing site tests passed both on the integrated build and from a separate clean checkout. |

[Input verification](QA-INPUT.md) includes the detailed run times and expected penalties. The two chimney routes and the two ways up the ramp were also crossed in all four combinations using the fixed-step simulation. The rescue adds 30 seconds. Time Trial charges another ten on a subsequent retry or fall.

### Measured Performance

For the [real-time Presentation Day test](tests/playability/realtime.mjs), Chrome 159 opened the public game on an Apple M5 Pro using ANGLE Metal. At 1920 × 1080, Ultra averaged **60.00 FPS** over 3,180 timed play frames. The median and 95th-percentile frame interval was 16.7 ms. The 99th percentile and longest interval were both 16.8 ms. The dragon sequence averaged 60.00 FPS over 631 frames. The run completed in 53.01 seconds with zero rescues or falls. The game’s stopwatch rounds down to whole centiseconds.

A separate real-time Practice run on the local release selected Begin, crossed all nine obstacles and reached the results screen in one attempt. It used 68 keyboard changes with zero rescues or falls and averaged 59.96 FPS at the same resolution and quality. The first attempt at this test had read the whole-second Practice clock as if it showed hundredths. Measuring elapsed frame time corrected the input timing in the test.

The real-time Time Trial at the public URL used 70 keyboard changes including a dagger plant, a pull and a jump. The blade prompt appeared for 37 frames. The run took 53.54 seconds and averaged 59.98 FPS across 3,211 play frames at 1080p Ultra. It finished with no penalties. Across all three modes, the HUD reported nine obstacles in order with four switchbacks between ascents. All five splits were saved for each complete run.

[GPU timer queries](tests/playability/frame-cost.mjs) sampled 32 positions along each route with the graphics quality explicitly selected. These are draw times on that Mac, excluding display refresh, device compositing and input handling.

| Quality | Resolution | Median GPU | 95th percentile | Peak sample |
| --- | ---: | ---: | ---: | ---: |
| Low | 844 × 390 | 0.72 ms | 1.01 ms | 3.45 ms |
| Medium | 1280 × 720 | 1.26 ms | 1.51 ms | 4.67 ms |
| High | 1600 × 900 | 3.14 ms | 3.89 ms | 6.56 ms |
| Ultra | 1920 × 1080 | 5.14 ms | 6.02 ms | 7.47 ms |

### Loading and Repeat Visits

The final release contains 29,405,401 bytes across 38 files. The first screen needs only part of that payload. Desktop and compact devices fetch different texture sizes. The game streams model and texture bundles into memory, checks their contents and retries a failed transfer once. Music, other sounds and additional riders load separately.

The [return visit test](tests/playability/revisit.mjs) opened the public URL in a clean Chrome session. The first menu was interactive in 4.90 seconds after 22 subresource requests and 18.43 MB transferred. The 21 versioned files, including 14 art packages, transferred zero bytes on a repeat visit and a refresh. These visits took 2.69 seconds each. In each case the only remaining subresource transfer was 300 bytes for the favicon. The page itself remains revalidatable. Device speed, caches and network conditions affect load time.

A [controlled comparison](tests/playability/delivery.mjs) used the two local website builds on the same emulated 20 Mbps link with 120 ms latency. The table counts HTTP subresources after the network settled. Sizes here are the local response bodies, before any transport compression from Vercel.

| Initial menu | Requests | Size | Time to menu | Longest pause between progress updates |
| --- | ---: | ---: | ---: | ---: |
| Earlier desktop | 115 | 20.78 MB | 10.54 s | 3.23 s |
| Released desktop | 22 | 19.11 MB | 9.97 s | 1.09 s |
| Earlier compact | 112 | 12.98 MB | 7.07 s | 1.22 s |
| Released compact | 19 | 11.30 MB | 6.72 s | 0.57 s |

### iPhone Checks

[Native Safari tests](tests/playability/ios/README.md) used the iOS 26.5 simulator with an iPhone 17 Pro profile. On a temporary device, XCTest opened the public URL, rotated into landscape, checked the title buttons, tapped Begin and Sprint, and moved the joystick across the log. The pause screen reported Granite Pillars. The test opened Settings, returned, retried the checkpoint and jumped.

Safari with multiple tabs leaves only 292 points of landscape height. This revealed a cropped title. The revised menu uses the dynamic viewport height. The public test passed with Safari's address and tab bars visible. Additional screenshots were checked in portrait and with the single-tab landscape toolbar.

For a separate real-time test, XCTest selected Presentation Day in the simulator's Safari. A local-only driver supplied 68 changes in keyboard input and read the displayed clock. At 874 × 292 on Auto, the rider passed all nine obstacles and all four switchbacks in 53.00 seconds. The browser logged no errors. It averaged **59.90 FPS** over 3,173 measured play frames and 60.00 FPS during the ending. This figure measures the simulator on the M5 Pro. It cannot establish thermal performance, memory limits or frame rates on a physical phone.

### Release Isolation

The original website was captured before the first deployment. A separate checkout added the game page, its assets, scoped robot headers and four additional file types restricted to the game directory. The actual Vercel build stays on its existing main-branch integration. The release did not touch DNS, the sitemap, navigation, project listings or footers. No service worker was installed.

- The portfolio before the game launch is preserved at [`fb91742`](https://github.com/KrishMehta/personal-portfolio/commit/fb91742c6bdead3c6b91387f10b9983d5fe0541d). The initial release at `86505e1` passed the direct-URL checks. Its trailing-slash variant served the game without the equivalent robots header. The [site header fix](https://github.com/KrishMehta/krishvmehta.com/commit/f08c978b6b3ce42858936601d27b10f00e7c2ec1) covers that form. Game release `32fe078` fixes the short Safari landscape layout. The release at `e1d9974` adds packaged artwork, download recovery, versioned caching and refinements to jump control and gamepad navigation.
- The final deployment `dpl_J11xZmsTXR4B1fT8HM82ysaY8Twa` serves the direct address with HTTP 200, no redirect, no sign-in, both robot meta tags and `X-Robots-Tag: noindex, nofollow, noarchive`. The query-string and trailing-slash variants returned the same page and directives. The HTML file alias redirects to the extensionless address.
- All 38 public game responses matched their verified build hashes, including the entry point, CSS, JavaScript modules, compressed models, textures, fonts, data, audio and notices. Every game response carried the same robots header. The immutable browser cache rule applies only to the 30 versioned build and art files. Nothing in the existing site links to the game or fetches its assets.
- [Site checks](https://github.com/KrishMehta/krishvmehta.com/blob/main/scripts/site-check.mjs) compared 45 routes. All 39 original response bodies matched SHA-256 exactly. The other existing redirects, query case, 404, MIME types and indexing directives also matched. The home page hash remained `4b4649970bf13519fa43dc74218fb55185f01469652551e65039ab347204c84d`. The sitemap still lists only the homepage and SIBBORK.
- [Appearance checks](https://github.com/KrishMehta/krishvmehta.com/blob/main/scripts/check-appearance.mjs) compared 38 links and full-page screenshots in desktop and phone layouts. The original and published pages differed only in the time displayed on the homepage in the first viewport. Full-page captures under normal hardware acceleration showed slight differences in the resampling of two WebP thumbnails. Their bytes, CSS, layout and links matched. Re-rendering the original verified files and the live site with identical Chrome image decoding and a fixed clock gave pixel-identical full-page screenshots at both sizes.
- The live Presentation Day recording ran at 60.00 FPS in 1080p Ultra and captured 4,267 compositor frames. There were zero falls, rescues or penalties. The recording includes the in-game sound and summit scene. The shorter edit uses straight cuts and 96 ms audio crossfades. The full 71.05-second MP4 uses 4,263 frames from that capture with no duplicates or interpolation. The 34.08-second highlight uses 2,045. The optional playback guide in the local gallery follows the recorded input schedule and HUD. A Space tap flashes for 180 milliseconds for readability. The downloaded films contain only the game.

### Environment and Limits

A physical handset and hardware gamepad were unavailable. The controller tests use the browser's standard mapping. The iOS results are simulated. A full native Safari run on macOS was unavailable. Its automation driver required a browser setting that was left unchanged, and the desktop was locked during the native UI check. Xcode completed its first-launch component setup when the simulator tools started. Both temporary iPhone simulators were removed after testing. Browser timing and visual checks cannot substitute for a panel of human players. The cross-browser keyboard, touch and controller routes are automated through game controls.

The live Time Trial sessions opened in 5.18 and 5.07 seconds. Earlier releases with many individual image requests had much more variable loading times. One of those earlier runs exceeded 30 seconds, which prompted the packaging work.

</details>
