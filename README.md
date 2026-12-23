# The Gauntlet

[Play The Gauntlet](https://krishvmehta.com/the-gauntlet)

A third-person climbing game set on the walls of an alpine academy. Follow the cliff up five ascents, from a rotating log over the valley to a near-vertical timber wall at the summit. Alpine terrain adapted from swissALTI3D, ©swisstopo.

## Local Setup

Install Node 24 and npm. Run these commands from the project root.

```sh
npm ci
npm run dev
```

Open [the development route](http://127.0.0.1:5173/the-gauntlet/) in a browser with WebGL 2 and hardware acceleration. The browser enables audio after your first permitted interaction.

The game saves progress, settings and scores in local storage under `gauntlet.v1` and `gauntlet.v1.echo`. Each origin has its own saves. If the browser blocks storage, the game keeps progress in memory. You do not need an account, application server or service worker.

## How to Play

Choose **Begin** for practice without a time limit. You can look around from the first platform before moving. The clock starts on your first movement. Open **How to Play** for the controls and course guide.

### Controls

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

### Game Modes

- **Practice** saves a checkpoint at each of nine obstacle starts. Return to an unlocked start from the Practice menu. There is no time limit. Only a start from the beginning qualifies for a full-course best.
- **Presentation Day** gives you one attempt. Catching a rescue rope saves the run and adds 30 seconds. An uncaught fall ends the attempt.
- **Time Trial** displays cumulative splits, differences from your best and an optional ghost. A retry or uncaught fall adds ten seconds. The same rope penalty applies.

### Course Tips

- **Rotating log.** Sprint and correct a roll with a short tap. Slow to a normal run on the far side. Jump a stride before the edge and tap Jump as you land, or release forward on contact to steady yourself.
- **Wheel.** Stop on the gold line. Jump forward as the gap comes down. Hold Grab to try to catch the far ledge.
- **Spheres and bars.** Hold Grab, push forward, release into the upswing and keep Grab active for the next handhold.
- **Posts and chimney.** Sprint across the seven posts. Brace between the chimney walls and alternate left and right while holding forward, or tap Jump to climb. The side rope offers a second route.
- **Final wall.** Take a run-up. Jump near the gold band and catch the lip, or plant a blade to recover height.

### Riders and Dragons

1. Choose **Change rider** on the title screen. Swipe a portrait, tap a thumbnail or use the left and right arrows to browse the ten starting riders.
2. Open **View in 3D** with **V**. Drag or press **A** and **D** to turn. Click, tap or press **Z** to cycle through the close-up, full figure and original chest-up view. Pinch or use the mouse wheel to adjust the distance. On a controller, use the right stick.
3. Choose **Select rider** to save your choice.

Finish the full course from the start in any mode to unlock Liam Mairi in the eleventh slot. Existing full-course bests count, including records from before the roster update. Starting Practice at a later checkpoint doesn't qualify.

All twelve dragons fly above the academy. When you reach the summit, your [rider's own dragon](DRAGONS.md) lands on the field. Tairn and Andarna both land for Violet.

Select the dragon name on the results screen or press **V** to take a closer look. Drag, press **A** and **D**, or move the right stick to turn. Use the wheel, a pinch or **Z** to zoom. With Violet, use **V** or the second name to switch dragons. **Replay arrival** repeats the landing without affecting the run.

## Build and Test

Run the simulation and asset checks, then build and preview the game.

```sh
npm test
npm run test:assets
npm run build
npm run preview
```

`npm run build` writes the preview build to `dist/` with the base path `/the-gauntlet/`.

Run `npm run build:production` to check the [website release](deploy/README.md) locally. A successful push to `main` deploys the game to [krishvmehta.com/the-gauntlet](https://krishvmehta.com/the-gauntlet). Vercel serves the assets under `/assets/the-gauntlet/`. The portfolio loads none of the game files.

The repository includes all game assets. Production runs without a development server or third-party asset host.

### Formatting

Check the TypeScript and JavaScript files with [Prettier](.prettierrc.json).

```sh
npx prettier@3.9.9 --check .
```

Use `--write` in place of `--check` to apply the formatting. The [ignore file](.prettierignore) excludes generated files, including the [portrait frames](src/rider/portrait.ts) and [sound timings](src/sound/clips.ts).

## Project Structure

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

The runtime uses TypeScript, Three.js and WebGL 2. The same mathematical surfaces drive movement and foot placement. Each swing runs continuously. Character animation consumes the resulting positions. The production build excludes the route planner and development inspection tools.

## Art and Research

This is an unofficial interpretation inspired by Rebecca Yarros's *Fourth Wing*. Summaries of chapters 10 and 11 from [SparkNotes](https://www.sparknotes.com/lit/fourth-wing/section3/) and [Reading Seconds](https://readingseconds.com/fourth-wing-chapter-summary/) informed the practice and presentation structure. The [Empyrean Series Fan Club course description](https://empyreanseriesfanclub.com/the-gauntlet/) helped cross-check the switchbacks, obstacles and rescue rule.

The playable layout follows the specified mechanics and dimensions. The 3D models use eleven rider portraits and twelve dragon illustrations as references. The academy, heraldry, animation and music were made for the game.

[`ASSETS.md`](ASSETS.md) records external inputs. The complete distribution notices are in [`public/credits.txt`](public/credits.txt). Retain attribution when publishing captures of the landscape.

The optional asset workshops are documented in the rider, world and sound notes. [Stone and wood](tools/stone.mjs), [scan packing](tools/pack-scans.mjs), [dragon materials](tools/drake-hide.mjs) and [compact texture generation](tools/compact.mjs) are also included. No workshop downloads run during play.
