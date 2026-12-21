# The Gauntlet | Release checks

21 December 2026 · [Public game](https://krishvmehta.com/fourth-wing) · Website commit [cd80568](https://github.com/KrishMehta/krishvmehta.com/commit/cd805683af77bdcc6acb58267a763479808682af) in the private site repository.

## What was tested

The course tests operate the rider using movement, jump, grip, sprint and other controls. They never set the character's position, write a checkpoint, fill stamina or skip an obstacle. Two different timing methods were used.

* [Real-time runs](tests/playability/realtime.mjs) use the browser's own clock, ordinary Playwright key presses and the visible HUD timer. Practice displays whole seconds, so its test measures the time between rendered frames beginning with the first forward key. The route planner supplies an input schedule. The browser decides what happens to the character. The captures use frames from Chrome's compositor and a copy of the game's stereo output.
* [Scheduled runs](tools/run-course.mjs) control animation frame intervals and send browser inputs at known offsets. This makes small timing changes reproducible and allows screenshots at specific points. [Controller and touch runs](tests/playability/summit.mjs) send standard gamepad samples and multitouch contacts. These runs establish playability and correctness. Their wall time does not measure rendering speed.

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

## Measured performance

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

## Loading and repeat visits

The final release contains 29,405,401 bytes across 38 files. The first screen needs only part of that payload. Desktop and compact devices fetch different texture sizes. The game streams model and texture bundles into memory, checks their contents and retries a failed transfer once. Music, other sounds and additional riders load separately.

The [return visit test](tests/playability/revisit.mjs) opened the public URL in a clean Chrome session. The first menu was interactive in 4.90 seconds after 22 subresource requests and 18.43 MB transferred. The 21 versioned files, including 14 art packages, transferred zero bytes on a repeat visit and a refresh. These visits took 2.69 seconds each. In each case the only remaining subresource transfer was 300 bytes for the favicon. The page itself remains revalidatable. Device speed, caches and network conditions affect load time.

A [controlled comparison](tests/playability/delivery.mjs) used the two local website builds on the same emulated 20 Mbps link with 120 ms latency. The table counts HTTP subresources after the network settled. Sizes here are the local response bodies, before any transport compression from Vercel.

| Initial menu | Requests | Size | Time to menu | Longest pause between progress updates |
| --- | ---: | ---: | ---: | ---: |
| Earlier desktop | 115 | 20.78 MB | 10.54 s | 3.23 s |
| Released desktop | 22 | 19.11 MB | 9.97 s | 1.09 s |
| Earlier compact | 112 | 12.98 MB | 7.07 s | 1.22 s |
| Released compact | 19 | 11.30 MB | 6.72 s | 0.57 s |

## iPhone checks

[Native Safari tests](tests/playability/ios/README.md) used the iOS 26.5 simulator with an iPhone 17 Pro profile. On a temporary device, XCTest opened the public URL, rotated into landscape, checked the title buttons, tapped Begin and Sprint, and moved the joystick across the log. The pause screen reported Granite Pillars. The test opened Settings, returned, retried the checkpoint and jumped.

Safari with multiple tabs leaves only 292 points of landscape height. This revealed a cropped title. The revised menu uses the dynamic viewport height. The public test passed with Safari's address and tab bars visible. Additional screenshots were checked in portrait and with the single-tab landscape toolbar.

For a separate real-time test, XCTest selected Presentation Day in the simulator's Safari. A local-only driver supplied 68 changes in keyboard input and read the displayed clock. At 874 × 292 on Auto, the rider passed all nine obstacles and all four switchbacks in 53.00 seconds. The browser logged no errors. It averaged **59.90 FPS** over 3,173 measured play frames and 60.00 FPS during the ending. This figure measures the simulator on the M5 Pro. It cannot establish thermal performance, memory limits or frame rates on a physical phone.

## Release isolation

The original website was captured before the first deployment. A separate checkout added the game page, its assets, scoped robot headers and four additional file types restricted to the game directory. The actual Vercel build stays on its existing main-branch integration. The release did not touch DNS, the sitemap, navigation, project listings or footers. No service worker was installed.

* The original production deployment was `ff990a2`. The initial release at `14c6da8` passed the direct-URL checks. Its trailing-slash variant served the game without the equivalent robots header. Follow-up `46afc3a` explicitly covers that form and fixes the short Safari landscape layout. The release at `cd80568` adds packaged artwork, download recovery, versioned caching and refinements to jump control and gamepad navigation.
* The final deployment `dpl_J11xZmsTXR4B1fT8HM82ysaY8Twa` serves the direct address with HTTP 200, no redirect, no sign-in, both robot meta tags and `X-Robots-Tag: noindex, nofollow, noarchive`. The query-string and trailing-slash variants returned the same page and directives. The HTML file alias redirects to the extensionless address.
* All 38 public game responses matched their verified build hashes, including the entry point, CSS, JavaScript modules, compressed models, textures, fonts, data, audio and notices. Every game response carried the same robots header. The immutable browser cache rule applies only to the 30 versioned build and art files. Nothing in the existing site links to the game or fetches its assets.
* [Site checks](tools/site-check.mjs) compared 45 routes. All 39 original response bodies matched SHA-256 exactly. The other existing redirects, query case, 404, MIME types and indexing directives also matched. The home page hash remained `4b4649970bf13519fa43dc74218fb55185f01469652551e65039ab347204c84d`. The sitemap still lists only the homepage and SIBBORK.
* [Appearance checks](tools/check-appearance.mjs) compared 38 links and full-page screenshots in desktop and phone layouts. The original and published pages differed only in the time displayed on the homepage in the first viewport. Full-page captures under normal hardware acceleration showed slight differences in the resampling of two WebP thumbnails. Their bytes, CSS, layout and links matched. Re-rendering the original verified files and the live site with identical Chrome image decoding and a fixed clock gave pixel-identical full-page screenshots at both sizes.
* The live Presentation Day recording ran at 60.00 FPS in 1080p Ultra and captured 4,267 compositor frames. There were zero falls, rescues or penalties. The recording includes the in-game sound and summit scene. The shorter edit uses straight cuts and 96 ms audio crossfades. The full 71.05-second MP4 uses 4,263 frames from that capture with no duplicates or interpolation. The 34.08-second highlight uses 2,045. The optional playback guide in the local gallery follows the recorded input schedule and HUD. A Space tap flashes for 180 milliseconds for readability. The downloaded films contain only the game.

## Environment and limits

A physical handset and hardware gamepad were unavailable. The controller tests use the browser's standard mapping. The iOS results are simulated. A full native Safari run on macOS was unavailable. Its automation driver required a browser setting that was left unchanged, and the desktop was locked during the native UI check. Xcode completed its first-launch component setup when the simulator tools started. Both temporary iPhone simulators were removed after testing. Browser timing and visual checks cannot substitute for a panel of human players. The cross-browser keyboard, touch and controller routes are automated through game controls.

The live Time Trial sessions opened in 5.18 and 5.07 seconds. Earlier releases with many individual image requests had much more variable loading times. One of those earlier runs exceeded 30 seconds, which prompted the packaging work.

## Repeat the checks

See [the project README](README.md), [release steps](deploy/README.md) and [native iOS checks](tests/playability/ios/README.md). The advanced measurements require Playwright, Chrome, the built release, and access to local browser processes. FFmpeg is needed to export MP4s.

```sh
npm test
npm run test:assets
npm run build
node tests/rider/verify.mjs
node tests/sound/play.mjs chrome webkit firefox chrome-touch webkit-touch chrome-compact
node tests/sound/live.mjs dist
node tests/playability/resilience.mjs
node tests/playability/viewports.mjs
node --import tsx tests/playability/frame-cost.mjs 0 1 2 3
WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
MODE=practice NAME=practice WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
MODE=trial NAME=trial BLADE=1 WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
```

The interrupted download, cache and bandwidth tests need the integrated layout. After building a local website checkout as described in [the production procedure](deploy/README.md), run these against the built directory.

```sh
SITE=.work/site/dist node tests/playability/interruptions.mjs
SITE=.work/site/dist node tests/playability/revisit.mjs
node tests/playability/delivery.mjs .work/site/dist
```

The screenshot and recording tools are local test code and have no production entry points. To export a new video, reserve about 3 GB for the temporary frame sequence, then use the commands below. This records the game’s Web Audio graph and the browser tab only.

```sh
NAME=summit VIDEO=1 AUDIO=1 WIDTH=1920 HEIGHT=1080 QUALITY=3 node --import tsx tests/playability/realtime.mjs
node tools/film.mjs summit short .work/film
node tools/film.mjs summit full .work/film
```
