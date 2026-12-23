# Website Release

Push to `main` in [the-gauntlet](https://github.com/KrishMehta/the-gauntlet) to publish [The Gauntlet](https://krishvmehta.com/the-gauntlet). [Vercel](https://vercel.com/krishs-projects-cacf4ecf/krishvmehta-the-gauntlet/deployments) runs the game and asset tests, then builds the production files. The [website repository](https://github.com/KrishMehta/krishvmehta.com) routes game requests to the current production deployment. No other checkout or upload is required.

## Build Locally

Use Node.js 24 and npm.

```sh
npm ci
npm test
npm run test:assets
npm run build:production
```

The [production build](../tools/production.mjs) packages the website release in `dist/`. It checks the page, filenames, content hashes and exact public output. The game runs without external asset downloads or a service worker.

| Output | Public path |
| --- | --- |
| `the-gauntlet.html` | `/the-gauntlet` |
| `assets/the-gauntlet/build/` | Versioned scripts, styles, fonts and images |
| `assets/the-gauntlet/packs/` | Lossless art packs |
| `assets/the-gauntlet/sounds/`, `mark.svg` and `credits.txt` | Soundtrack, icon and credits under the game asset path |

`npm run build:website` generates the intermediate files in `.work/release/`. `npm run build` replaces `dist/` with the separate development preview. Rebuild with `npm run build:production` before checking a public release.

## Compatibility

The [website routes](https://github.com/KrishMehta/krishvmehta.com/blob/main/vercel.json) keep old bookmarks and asset links working. The public domain and local storage keys stay the same. The game page requests exclusion from indexing. Anyone who has the URL can play.

The [compatibility directory](compatibility/) preserves versioned dependencies from the [earlier website releases](https://github.com/KrishMehta/the-gauntlet/tree/archive/website-releases). An older tab may still need a rider, texture or script. Never edit a file at an immutable URL. The build rejects conflicting bytes at an existing URL.

To retain another generation for tabs left open during an update, run `node tools/carry-forward.mjs path/to/previous/dist` against the previous verified build. Review any new files under `deploy/compatibility/` and include them with the game change. Routine pushes build automatically.

## Browser Checks

Use the browsers listed in [Player Input Tests](../QA-INPUT.md). These commands use the game's own `dist/` by default.

```sh
node tests/playability/revisit.mjs
node tests/playability/interruptions.mjs
node tests/playability/delivery.mjs
npm run test:inputs
npm run test:course
npm run test:roster
REPLAY=1 npm run test:dragons
node --import tsx tests/playability/session.mjs
```

To check an upgrade, preserve the previous production `dist/` separately before rebuilding. Run `node --import tsx tests/playability/upgrade.mjs path/to/previous/dist` to switch versions during a run.

## Verify the Live Game

Wait for Vercel to finish the deployment of the same revision you built locally.

```sh
node tools/release-check.mjs --live
URL=https://krishvmehta.com/the-gauntlet node tests/playability/revisit.mjs
URL=https://krishvmehta.com/the-gauntlet node --import tsx tests/playability/session.mjs
```

The release check compares the live bytes and verifies redirects, indexing directives and cache rules. See the [website checks](https://github.com/KrishMehta/krishvmehta.com#check-all-three-projects) for homepage and portfolio comparisons.

To undo a game change, revert its commit on `main` and push the revert. A failed build keeps the previous game live.
