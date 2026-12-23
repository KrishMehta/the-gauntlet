# Player Input Tests

These tests drive a local production build of `/the-gauntlet` through player controls. They read the HUD, rendered view, score and run records. They never inject positions, set checkpoints or write saves.

## Run Locally

Install the project dependencies with `npm ci`. Use Google Chrome and the Firefox and WebKit binaries that match Playwright. Set `PLAYWRIGHT_BROWSERS_PATH` for a custom browser cache.

```sh
npm run build
node tests/playability/inputs.mjs
QA_PART=penalties node tests/playability/inputs.mjs chrome-keys chrome-pad chrome-touch
node --import tsx tests/playability/summit.mjs
```

- **Input tests.** Pass profile names such as `webkit-keys`, `firefox-pad` or `chrome-touch` to the [runner](tests/playability/inputs.mjs). Set `QA_PART=menu` for [device checks](tests/playability/edges.mjs) and menus, or `QA_PART=course` for movement and modes.
- **Summit tests.** Pass `pad`, `touch`, `pad-side` or `touch-side` to the summit runner. Set `QA_PHOTOS=0` to skip intermediate screenshots. Set `QA_STRIDE` (1 to 12) to limit the number of simulation ticks per frame.

Each input profile writes screenshots and a JSON report to `tests/playability/output/`. Git ignores this directory. The summit runner writes HUD samples, screenshots and reports to the `summit/` subdirectory. Failures return a nonzero status.

## Five Ascents in Chrome

On 21 December 2026, the [summit suite](tests/playability/summit.mjs) completed four full runs in Chrome 159. Each run started in the main menu with a fresh browser context. Each reached the dragon sequence and set a personal best without a fall or restart. No page errors, console errors, failed responses or requests outside the game path were observed.

| Controls | Mode | Chimney and ramp | Running time | Penalty | Recorded total |
| --- | --- | --- | ---: | ---: | ---: |
| Controller samples | Presentation Day | Brace and jump | 00:50.81 | 0 s | 00:50.81 |
| Chrome multitouch | Presentation Day | Brace and jump | 00:50.83 | 0 s | 00:50.83 |
| Controller samples | Time Trial | Side rope and dagger | 00:52.22 | 30 s | 01:22.22 |
| Chrome multitouch | Time Trial | Side rope and dagger | 00:52.24 | 30 s | 01:22.24 |

The suite checks all five ascent titles, all nine obstacle names, the balance indicator on the log, iron pillars and rotating posts, and the grip indicator on six spheres and four bars. It checks the prompts for the selected climbing techniques, verifies all five Time Trial splits, compares the score against the visible run records and checks all nine practice starts are unlocked. Each alternate route recorded exactly one rope catch.

The first test on an 844 × 390 landscape screen exposed a layout issue in the Time Trial results. The compact layout now fits the clock, all five splits and all three choices in view. The screen still scrolls if the available space is smaller.

The [route planner](tools/route.ts) supplies input times offline. The [frame scheduler](tools/run-course.mjs) advances animation callbacks in steps of up to four simulation ticks at 120 Hz, stopping at input changes and observations.

Controller runs provide standard gamepad samples through `navigator.getGamepads()` at 1152 × 720. Chrome touch runs send browser-level contacts through `Input.dispatchTouchEvent`. The left finger steers while the right taps sprint, grip, jump or dagger. The game clock starts with the first movement, two ticks after mode selection on controller. The times describe the scripted routes. Human performance and native frame rates were outside the scope of this test.

## Real-Time Controls and Menus

The [live input suite](tests/playability/inputs.mjs) exercises the first ascent, all three modes, menus and persistence using the browser's ordinary animation clock.

All nine browser and input profiles passed on 21 December 2026. The local production bundle passed 172 checks including input switching, followed by nine checks in the separate penalty runs. These totals include repeated checks across profiles. The harness found no page errors, console errors, failed HTTP responses or requests outside the game path in these runs.

| Browser | Keyboard and mouse | Standard gamepad samples | Emulated touch |
| --- | --- | --- | --- |
| Chrome 159 | Movement and menus | Movement and menus | Movement, menus and multi-touch |
| Firefox 153 | Movement and menus | Movement and menus | Taps and menus |
| Playwright WebKit 26.5 | Movement and menus | Movement and menus | Taps and menus |

Firefox emitted nonfatal WebGL warnings for the optional parallel shader compiler, cube map initialization, depth filtering and an unused vertex output. The earlier audio filter warnings disappeared after the mixer channels were fixed.

The [input adapters](tests/playability/devices.mjs) substitute only `navigator.getGamepads()` for controller tests. Chrome uses browser-level touch contacts for joystick movement, swipes, jumping and pausing with another finger held. All touch profiles check 640 × 360, 844 × 390 and 390 × 844 layouts. WebKit and Firefox touch profiles omit joystick runs and falls.

[Course checks](tests/playability/course.mjs) cover sprinting across the rotating log, unlocking Granite Pillars, catching and climbing the quarry rope, pulling up from a ledge, dropping, automatic recovery and restarting. Presentation Day rejects checkpoint retries and ends on an uncaught fall. Time Trial adds ten seconds per retry or fall. The suite reloads the page to verify statistics and unlocked starts.

[Menu checks](tests/playability/menu.mjs) cover the eleven rider slots, the locked bonus, portrait and 3D controls, five graphics choices, sensitivity, inversion, reduced motion, guidance, the ghost preference, four volume controls, mute and persistence. Muted startup makes no audio requests. Keyboard and touch tests open the actual credits file.

The [bonus rider test](tests/playability/roster.mjs) uses fresh browser storage to compare a final-checkpoint Practice finish with a complete Time Trial. It selects Liam after reloading, then plays a Presentation Day run with him. Run it with `npm run test:roster` after building.

The [harness](tests/playability/harness.mjs) compares screenshots before and after rotating and recentering the camera, and checks for console errors, failed responses and requests outside the game path.

### Regression Checks

- Chrome pointer lock no longer conflicts with pointer capture.
- Space on Begin or Resume no longer jumps. Resuming with B keeps the rider on the rope. A later deliberate drop still works.
- Page Up, Page Down and the controller's right stick scroll the lower part of Run records.
- An input check in Firefox caught a double step from Medium to Ultra while changing graphics quality. D-pad and stick directions now repeat only where useful. On Chrome, Firefox and WebKit, holding a direction for 950 ms advanced one graphics level and flipped one toggle. All 20 Firefox gamepad checks passed on the retest.
- The touch timer now clears the camera button by 12 pixels in both landscape sizes and 8 pixels in portrait.
- A follow-up Chrome test verified that an interrupted touch clears the joystick. Switching to keyboard clears both active touch toggles. Mobile help now directs players to Pause to retry.

### Timed Rope Recovery

In a separate Chrome run, each input profile caught the starting rope and then dropped. The Presentation Day summary charged exactly 30 seconds. Time Trial charged 40 seconds including the fall.

| Controls | Presentation running time | Presentation total | Time Trial total |
| --- | ---: | ---: | ---: |
| Keyboard | 00:02.55 | 00:32.55 | 00:42.58 |
| Controller samples | 00:02.60 | 00:32.60 | 00:42.64 |
| Emulated touch | 00:02.65 | 00:32.65 | 00:42.68 |

## Timing and Recovery

[Guidance tests](tests/guidance.test.ts) cover 315 wheel exits at different starting angles, reaction times and offsets between pressing Jump and moving forward. A rider at rest can supply direction for the first 90 milliseconds of a vertical jump. The horizontal push is applied once. Height is unaffected. Another 192 approaches check the corresponding stationary launches from granite and moving iron. The chimney now gives a direction when the rider stops against the face of a wall.

[Clearance tests](tests/clearance.test.ts) replay a sprint around the outside of the wheel at 66 different phases. The rider cannot grab through its spokes. The test also reaches the outside rescue rope, climbs to the exit and verifies the 30-second cost.

[Interrupted transfer tests](tests/playability/interruptions.mjs) return short responses to a disposable browser on loopback. These checks exercise the automatic retry, missing leather textures, early scene failure, reloading, the selection of a new rider before an old response arrives, cancellation and reloading a failed portrait. The deliberate failures log their expected load errors. Normal runs check for zero errors.

## Limits

Ghost replay after a finish, frame-rate benchmarks and production verification belong to separate tests. These profiles do not measure real phone or hardware controller performance. The separate keyboard test also completed Presentation Day in Microsoft Edge.
