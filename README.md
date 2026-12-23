# The Gauntlet

[Play The Gauntlet](https://krishvmehta.com/the-gauntlet)

A third-person climbing game set on the walls of an alpine academy. Follow the cliff up five ascents, from a rotating log over the valley to a near-vertical timber wall at the summit. Alpine terrain adapted from swissALTI3D, ©swisstopo.

## Your first run

Choose **Begin** for untimed practice. The first platform gives you time to look up the wall. The clock starts with your first movement. Open **How to Play** for controls and the course guide.

Use **Change rider** on the title screen to choose one of ten riders. Swipe a portrait, tap a thumbnail or press left and right to browse. **View in 3D** (V) opens a chest-up view of your rider. Drag or press A and D to turn. Click, tap or press Z to cycle through a close-up, the full figure and the original framing. Pinch or use the mouse wheel to adjust the distance. On a controller, use the right stick. **Select rider** saves your choice.

Liam Mairi occupies the eleventh slot. Finish the full course from the start in any mode to unlock him. Existing full-course bests count, including records from before the roster update. Starting Practice at a later checkpoint doesn't qualify.

All twelve dragons fly above the academy. When you reach the summit your [rider's own dragon](DRAGONS.md) lands on the field. Violet is met by both Tairn and Andarna. Select the dragon name on the results screen or press V to take a closer look. Drag, press A and D, or move the right stick to turn. Use the wheel, a pinch or Z to zoom. With Violet, use V or the second name to switch dragons. **Replay arrival** repeats the landing without affecting the run.

| Action | Keyboard or mouse | Standard gamepad | Touch in landscape |
| --- | --- | --- | --- |
| Move | W A S D or arrow keys | Left stick | Drag on the left |
| Look around | Click to capture, or drag | Right stick | Swipe the right side |
| Sprint | Shift | RT | Toggle Sprint |
| Jump or release | Space | A | Jump |
| Grab | Hold E | X or RB | Toggle Hand |
| Plant a dagger | Q | Y | Dagger at the ramp |
| Crouch or let go | Ctrl | B | Down |
| Face the course | C | R3 | Target |
| Retry a checkpoint | R | View | Pause, then Retry |
| Pause | Esc | Menu | Pause |

- **Practice** saves a checkpoint at each of nine obstacle starts. Return to an unlocked start from the Practice menu. There is no time limit. Only a start from the beginning qualifies for a full-course best.
- **Presentation Day** gives you one attempt. Catching a rescue rope saves the run and adds 30 seconds. An uncaught fall ends the attempt.
- **Time Trial** displays cumulative splits, differences from your best and an optional ghost. A retry or uncaught fall adds ten seconds. The same rope penalty applies.

On the first log, sprint and correct a roll with a short tap. Slow to a normal run on the far side. Jump a stride before the edge and tap Jump as you land, or release forward on contact to steady yourself. Inside the wheel, stop on the gold line. Jump forward as the gap comes down. Hold Grab for a chance to catch the far ledge.

On the spheres and bars, hold Grab, push forward, release into the upswing and keep Grab active for the next handhold. Sprint across the seven posts. Brace between the chimney walls and alternate left and right while holding forward, or tap Jump to climb. The side rope offers a second route. Take a run-up for the last wall. Jump near the gold band and catch the lip, or plant a blade to recover height.

## Local build

Use Node 24 and npm. The game assets are in this repository. No development server or third-party asset host is needed in production.

```sh
npm ci
npm run dev
```

Open [the development route](http://127.0.0.1:5173/the-gauntlet/). The game needs WebGL 2 and hardware acceleration. Sound starts after a browser-permitted interaction. Progress, settings and scores use the current origin's local storage under `gauntlet.v1` and `gauntlet.v1.echo`. A blocked store falls back to memory. No account, app server or service worker is used.

```sh
npm test
npm run test:assets
npm run build
npm run preview
```

The preview build in `dist/` expects a base of `/the-gauntlet/`. [The production procedure](deploy/README.md) builds the canonical extensionless page separately with the asset base `/assets/the-gauntlet/`. The original site's pages load none of these files. The direct URL is unlisted and publicly accessible.

## How the game works

| Source | Responsibility |
| --- | --- |
| [Simulation](src/sim/game.ts) and [course](src/sim/course.ts) | Fixed 120 Hz movement, acceleration, traction, jumping, timed obstacles, ledge contact, moving surfaces and rescue lines |
| [Pendulums](src/sim/swing.ts) and [high route](src/sim/high.ts) | Coupled player and swing momentum, weight transfer, chimney bracing, ramp traction and dagger holds |
| [Player and camera](src/app.ts) | Input, simulation, audio, animation, camera, ending and rendering in one browser loop |
| [Riders](RIDER.md) | Eleven riders fitted to their portraits, individual uniform cuts, mesh-optimized glTF models, blended poses, contact solvers and secondary motion |
| [World](WORLD.md) and [scene](src/scene) | Terrain, academy, weather, wind, rock, course mechanisms, lighting and postprocessing |
| [Dragons](DRAGONS.md) | Rider pairings, skinned models, flight paths, landing, inspection and replay |
| [Sound](SOUND.md) | Original score, spatial effects, mixer, browser activation and soundtrack generation |
| [Progress](src/progress.ts) | Settings, run summaries, personal records and sampled Time Trial playback |
| [Verification](VALIDATION.md) and [control checks](QA-INPUT.md) | Browser coverage, recorded routes, measurements and limits |

The website build groups related scene files in [versioned packages](tools/art-pack.mjs). Each package preserves the original model and image data. The [loader](src/art.ts) streams progress into the title screen, retries interrupted transfers once and shares loaded artwork across the menu and the course. A model with missing textures cannot replace a saved rider.

The runtime uses TypeScript, Three.js and WebGL 2. The same mathematical surfaces drive movement and foot placement. Each swing runs continuously. Character animation consumes the resulting positions. The course route planner and inspection screens live outside the production import graph.

## Art and research

This is an unofficial interpretation inspired by Rebecca Yarros's *Fourth Wing*. The chapter research used published summaries of chapters 10 and 11. [SparkNotes](https://www.sparknotes.com/lit/fourth-wing/section3/) and [Reading Seconds](https://readingseconds.com/fourth-wing-chapter-summary/) informed the practice and presentation structure. The [Empyrean Series Fan Club course description](https://empyreanseriesfanclub.com/the-gauntlet/) helped cross-check the switchbacks, obstacles and rescue rule. The requested mechanics and dimensions guided the playable layout. The eleven rider portraits and twelve dragon references supplied for the game guided the 3D models. The academy, heraldry, animation and music were made for the game.

[ASSETS.md](ASSETS.md) records external inputs. The complete distribution notices are in [public/credits.txt](public/credits.txt). Retain attribution when publishing captures of the landscape. The optional asset workshops are documented in the rider, world and sound notes. [Stone and wood](tools/stone.mjs), [scan packing](tools/pack-scans.mjs), [dragon materials](tools/drake-hide.mjs) and [compact texture generation](tools/compact.mjs) are also included. No workshop downloads run during play.
