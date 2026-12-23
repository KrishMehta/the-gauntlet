# Releasing only the game

The production site is an existing static Vercel project, `krishvmehta-com`, linked to the private repository `KrishMehta/krishvmehta.com` on `main`. Its clean URL setting serves `the-gauntlet.html` at [the direct game address](https://krishvmehta.com/the-gauntlet). The domain, DNS, deployment branch settings, sitemap, root robots file and existing HTML stay in place.

The site repository carries only the built game, scoped redirects and headers, and a small change to the static asset allowlist. The separate TypeScript source checkout contains the test harnesses and offline art tools. The game has no public source maps, test entry points, external runtime downloads, or service worker.

## Release layout

| Website location | Source |
| --- | --- |
| `the-gauntlet.html` | `.work/release/index.html`, including robots and Googlebot directives |
| `assets/the-gauntlet/` | All other files from `.work/release/` |
| `scripts/build.mjs` | Preserve existing allowlist, add BIN, GLB, MJS and MP3 only within the game path. Check ES module syntax without executing game logic. |
| `vercel.json` | Apply `X-Robots-Tag: noindex, nofollow, noarchive` to the direct page, its trailing-slash form, the HTML alias and game assets only. Set one-year immutable browser caching only on versioned files in the game’s `build/` and `packs/` subdirectories. |

The [shared path definitions](../tools/game-paths.mjs) derive the current route and asset directory from the npm package name. The website permanently redirects the previous page, its slash and HTML variants, and requests under the old asset path. The domain and storage keys stay the same, so players keep their progress. The stage script checks these redirects against the website configuration.

The [integration diff](site.patch) records the website configuration changes against `ff990a2`. It is already part of the game release. Do not apply it a second time.

## Reproducing a release

Use a dedicated clean clone of the site under `.work/site` in this project. Capture the live baseline before changing the clone. Keep the original baseline separately for historical comparisons. The checks count the original 39 files so that a change to the existing site prompts a review of the reference set.

```sh
npm ci
npm test
npm run test:assets
npm run build:website
git clone --single-branch --branch main git@github.com:KrishMehta/krishvmehta.com.git .work/site
(cd .work/site && node scripts/build.mjs)
node tools/site-check.mjs baseline .work/site/dist
node tools/check-appearance.mjs before
# For an update, use the verified production checkout before staging.
node tools/carry-forward.mjs .work/site/dist
node tools/stage.mjs
node tools/release-check.mjs
node tests/playability/delivery.mjs .work/site/dist
node tests/playability/revisit.mjs
node tests/playability/interruptions.mjs
(cd .work/site && node --test scripts/healy.test.mjs)
SITE=.work/site/dist npm run test:inputs
SITE=.work/site/dist npm run test:course
SITE=.work/site/dist npm run test:roster
SITE=.work/site/dist REPLAY=1 npm run test:dragons
SITE=.work/site/dist node --import tsx tests/playability/session.mjs
```

The stage script checks the repository, validates the asset subtree, saves the previous game under `.work/previous-bundles/`, builds the site and hashes the public files. It performs no push. The standard browser suites require Chrome, Firefox and WebKit as described in [QA-INPUT.md](../QA-INPUT.md).

The [carry-forward script](../tools/carry-forward.mjs) keeps the immutable dependencies of the previous live page available to open tabs. For example, a player can still request a new rider during deployment. Files at an existing immutable URL must be byte-identical. Omit this step on an initial release.

For the [URL change](https://github.com/KrishMehta/krishvmehta.com/commit/defae126aac7e15dc32fad1b1b41eeac74302bfa), the script keeps all previously supported build and pack files from the last site at the old address. To reproduce that release, pass the built site at `644cc35` to the script after `npm run build:website` and before staging. Keep that build unchanged until the upgrade test finishes.

```sh
SITE=.work/site/dist node --import tsx tests/playability/upgrade.mjs path/to/previous/dist
```

Before publishing, check the live project and branch again. Inspect the diff and make a fresh local clone of the candidate commit. Run the site build and tests there and use `node tools/release-check.mjs path/to/clean/dist`. A real checkout respects the website's existing CRLF rule for its DM Sans license. Publish through the existing main-branch integration only after verifying that the site has not changed in the meantime. Keep the website source checkout separate from the game release clone.

After Vercel marks the new deployment ready and assigns the domain, compare the public site to the pre-release baseline.

```sh
node tools/site-check.mjs post .work/site/dist
node tools/release-check.mjs --live
node tools/check-appearance.mjs verify .work/site/dist
URL=https://krishvmehta.com/the-gauntlet node tests/playability/revisit.mjs
URL=https://krishvmehta.com/the-gauntlet node --import tsx tests/playability/session.mjs
```

The site check compares the 39 original assets with the baseline. The appearance check renders the verified original homepage and its live counterpart under identical browser conditions. The release checker verifies the robots headers and confirms that the long cache lifetime applies only to content-addressed game files. The game entry point stays revalidatable. The website build emits no raw level editor, simulation test or recording tools.

The checks examine HTTP status, redirects, headers, file contents, runtime requests, browser rendering, refresh behavior and saved progress. Unlisted pages remain accessible to anyone who knows the URL. Robots directives request exclusion from search indexes and caches. They do not provide access control.

## Rollback

If a release fails verification, revert only the relevant game commit in a fresh checkout of the current website branch. Review the affected paths and rerun the baseline comparison before publishing the revert. Avoid overwriting independent work on the website. The initial release is `14c6da8`, followed by `46afc3a` for Safari tab bars and the trailing-slash header, then `cd80568` for the packaged artwork, control refinements and cache rules. To remove the game completely, revert the game commits in reverse order.
