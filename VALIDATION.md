# The Gauntlet | Release checks

21 December 2026 · [Public game](https://krishvmehta.com/fourth-wing) · Website commit [46afc3a](https://github.com/KrishMehta/krishvmehta.com/commit/46afc3a21e5345248599781b952e2cc87b59b861) in the private site repository.

## What was tested

The course tests operate the rider using movement, jump, grip, sprint and other controls. They never set the character's position, write a checkpoint, fill stamina or skip an obstacle. Two different timing methods were used.

* [Real-time runs](tests/playability/realtime.mjs) use the browser's own clock, ordinary Playwright key presses and the visible HUD timer. The route planner supplies an input schedule. The browser decides what happens to the character. The captures use frames from Chrome's compositor and a copy of the game's stereo output.
* [Scheduled runs](tools/run-course.mjs) control animation frame intervals and send browser inputs at known offsets. This makes small timing changes reproducible and allows screenshots at specific points. [Controller and touch runs](tests/playability/summit.mjs) send standard gamepad samples and multitouch contacts. These runs establish playability and correctness. Their wall time does not measure rendering speed.

| Check | Result |
| --- | --- |
| TypeScript and production build | Passed. Both the standalone and website builds were checked. |
| Simulation and integration | 38 tests passed, including collision, momentum, falls, recoveries, the moving wheel, reaction delays, both pillar sequences, alternative routes, landing dragon, rigging clearance, saves and ghost interpolation |
| Art and asset tests | 9 checks passed including 49 rider files and 287,675 weighted vertices. The additional pose suite passed on all six full models and six lighter variants. |
| Desktop playthroughs | Chrome 159, Edge 159, Firefox 153 and Playwright WebKit 26.5 reached the end through keyboard controls. The cross-browser runs used scheduled inputs. |
| Inputs and mode rules | 172 checks passed across nine browser and input profiles, then nine penalty checks. The final mobile CSS received another 49 touch checks, plus complete standard and alternative touch runs. |
| Viewports | Chrome, WebKit and Firefox passed nine combinations each, from 568 × 233 to 1024 × 530 in landscape, plus portrait checks at 360 × 640 and 393 × 749. These checks include title choices, settings, riders, HUD and pause touch targets. |
| Full Time Trial | Five splits, a 763-sample best-run ghost, cinematic skip, settings and unlocked obstacles survived refresh. The same public URL session then started at the last Practice checkpoint and finished with the dagger. That partial practice run could not replace a full-course best. |
| Camera | Swept four angles at six checkpoints. Inspected the rider, grips and foot placement, wall clearance, hanging camera, switchbacks, wheel opening and final ramp. |
| Audio | Checked the six regular, compact and touch mixer profiles. The audio graph stayed silent until a permitted gesture, muted startup made no audio requests and the stereo mix was captured from the game. |
| Failure handling | Chrome, Firefox and WebKit showed a retry without downloading 3D content when WebGL 2 was withheld. Movement worked without floating-point color targets, audio or local storage. Retrying a deliberately interrupted academy download succeeded, as did restoring a lost WebGL context and reloading settings. |
| Existing site | All eight existing site tests passed both on the integrated build and from a separate clean checkout. |

[Input verification](QA-INPUT.md) includes the detailed run times and expected penalties. The two chimney routes and the two ways up the ramp were also crossed in all four combinations using the fixed-step simulation. The rescue adds 30 seconds. Time Trial charges another ten on a subsequent retry or fall.

## Measured performance

Chrome 159 ran on an Apple M5 Pro using ANGLE Metal. On the local website build at 1920 × 1080, Ultra averaged **59.96 FPS** over the entire timed run. Median frame interval was 16.7 ms, 95th and 99th percentiles were 16.8 ms, and the longest was 33.4 ms. The dragon sequence averaged 60.00 FPS. The run completed in 53.01 seconds with zero rescues or falls.

[GPU timer queries](tests/playability/frame-cost.mjs) sampled 32 positions along each route with the graphics quality explicitly selected. These are draw times on that Mac, excluding display refresh, device compositing and input handling.

| Quality | Resolution | Median GPU | 95th percentile | Peak sample |
| --- | ---: | ---: | ---: | ---: |
| Low | 844 × 390 | 0.71 ms | 1.03 ms | 3.23 ms |
| Medium | 1280 × 720 | 1.24 ms | 1.70 ms | 3.93 ms |
| High | 1600 × 900 | 3.29 ms | 3.77 ms | 6.88 ms |
| Ultra | 1920 × 1080 | 5.19 ms | 6.13 ms | 8.57 ms |

The release holds 32,429,743 bytes across the page and 140 isolated assets. A local cold-load measurement before first interaction transferred about 20.75 MB with the desktop profile and about 12.95 MB with the compact profile. The game fetches different texture sets for the two profiles. Music and sound are loaded in stages. These sizes describe the game files and test profiles. Network speed and device caches affect actual load times.

## iPhone checks

[Native Safari tests](tests/playability/ios/README.md) used the iOS 26.5 simulator with an iPhone 17 Pro profile. In a separate, disposable device, XCTest opened the public URL, rotated into landscape, checked the title buttons, tapped Begin and Sprint, and moved the joystick across the log. The pause screen reported Granite Pillars. The test opened Settings, returned, retried the checkpoint and jumped.

Safari with multiple tabs leaves only 292 points of landscape height. This revealed a cropped title. The revised menu uses the dynamic viewport height. The public test passed with Safari's address and tab bars visible. Additional screenshots were checked in portrait and with the single-tab landscape toolbar.

For a separate real-time test, XCTest selected Presentation Day in the simulator's Safari. A local-only driver supplied 68 changes in keyboard input and read the displayed clock. At 874 × 292 on Auto, the rider passed all nine obstacles and all four switchbacks in 53.00 seconds. The browser logged no errors. It averaged **59.92 FPS** over 3,174 measured play frames and 60.00 FPS during the ending. This figure measures the simulator on the M5 Pro. It cannot establish thermal performance, memory limits or frame rates on a physical phone.

## Release isolation

The original website was captured before any publish. A separate checkout added the game page, its assets, scoped robot headers and four additional file types restricted to the game directory. The actual Vercel build stays on its existing main-branch integration. The release did not touch DNS, the sitemap, navigation, project listings or footers. No service worker was installed.

* The original production deployment was `ff990a2`. The initial release at `14c6da8` passed the direct-URL checks. Its trailing-slash variant served the game without the equivalent robots header. Follow-up `46afc3a` explicitly covers that form and fixes the short Safari landscape layout.
* The final deployment `dpl_E2hqncnvzJ8the8dJ1WMVTvMPLWu` serves the direct address with HTTP 200, no redirect, no sign-in, both robot meta tags and `X-Robots-Tag: noindex, nofollow, noarchive`. The query-string and trailing-slash variants returned the same page and directives. The HTML file alias redirects to the extensionless address.
* All 141 public game responses matched their verified build hashes, including the entry point, CSS, JavaScript modules, compressed models, textures, fonts, data, audio and notices. Every game response carried the same robots header. Nothing in the existing site links to the game or fetches its assets.
* [Site checks](tools/site-check.mjs) compared 45 routes. All 39 original response bodies matched SHA-256 exactly. The other existing redirects, query case, 404, MIME types and indexing directives also matched. The home page hash remained `4b4649970bf13519fa43dc74218fb55185f01469652551e65039ab347204c84d`. The sitemap still lists only the homepage and SIBBORK.
* [Appearance checks](tools/check-appearance.mjs) compared 38 links and full-page screenshots in desktop and phone layouts. The original and published pages differed only in the time displayed on the homepage in the first viewport. Full-page captures under normal hardware acceleration showed slight differences in the resampling of two WebP thumbnails. Their bytes, CSS, layout and links matched. Re-rendering the original verified files and the live site with identical Chrome image decoding and a fixed clock gave pixel-identical full-page screenshots at both sizes.
* The live Presentation Day recording ran at 60.00 FPS in 1080p Ultra and captured 4,265 compositor frames. There were zero falls, rescues or penalties. The recording includes the in-game sound and summit scene. The shorter edit uses straight cuts and 96 ms audio crossfades. No gameplay frames were interpolated.

## Environment and limits

A physical handset and hardware gamepad were unavailable. The controller tests use the browser's standard mapping. The iOS results are simulated, and the Safari desktop driver required a browser setting that was left unchanged. Browser timing and visual checks cannot substitute for a panel of human players. The cross-browser keyboard, touch and controller routes are automated through game controls.

Cold-load times were network-dependent. The live Time Trial was ready after 4.68 seconds. Other live capture sessions took 16.41 and 43.07 seconds. One earlier session exceeded the original 30-second test timeout. Switching the test wait to 90 seconds exposed slow texture transfers on that connection.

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
```

The screenshot and recording tools are local test code and have no production entry points.
