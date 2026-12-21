# Riders

The six playable adults share a 46-joint skeleton with two uniform cuts. Each has a separately fitted face, eyes, hair and silhouette. Aster Vale wears the long plait, Darian Holt has short curls, Sen Vey wears a pinned knot, Oren Aras has swept hair, Iria Moss wears individual plaits and Tarin Ro wears a long queue.

## Runtime

[The public API](src/rider/index.ts) loads one uniform and one portrait in parallel. All references are relative to the game's Vite base URL under `rider/`. Geometry and materials are shared. Each instance owns its pose, skeleton and facial expressions.

```ts
const rider = await createRider(0)
scene.add(rider.group)
rider.group.position.copy(run.p)
rider.group.rotation.y = run.yaw
rider.update(dtInSeconds, pose)
```

- The origin is between the soles. One unit is one metre, +Y is up and local forward is -Z.
- [RiderPose](src/rider/pose.ts) accepts world-space hand and foot targets, speed, signed vertical velocity, stamina, grip, wind and balance. Angles and optional cycle phase are in radians. Progress ranges from zero to one.
- Pass the simulation's current deck and time in `support` for independent boot placement on the rotating log, posts and shaking pillars. The ramp takes its relative circle centre and radius. The simulation owns all traversal and contact decisions.
- `stridePhase` is normalized for footfall audio. Left heel contact is zero, right heel contact is 0.5.
- `createRider(i, true)` selects the reduced head, costume and maps for background cadets. `await rider.setLowCostume(true)` reduces only hero costume and dagger geometry, preserving the portrait and current texture maps. Pass `false` to restore the full costume.
- The game calls `setRiderTextureQuality(quality)` before the first rider loads and on graphics changes. Low shares the cadets' 640 × 640 leather maps. Medium through Ultra use the 2048 × 2048 hero maps. The hero's face, hair, costume geometry in the portrait view and animation remain the same at every level.
- `rider.setGhost(true)` draws a depth mask followed by a translucent rim-lit silhouette. `rider.dispose()` removes the instance and releases its skeleton. Shared assets stay cached for later selections.

[Motion](src/rider/motion.ts) blends 18 states. Two-link limb solvers, wrist orientation, fingers, shoulder plates and independent boot pitch keep contact with the course. [Mantle guides](src/rider/mantle.ts) describe the legs relative to the moving reference frame of the ledge. [Moving floor support](src/rider/support.ts) fits the sole to the local tangent and interpolates a lifted foot across the post gap. The scarf and plait use damped spring motion. Facial targets provide blinks, breathing, a smile and changes of gaze.

## Art and attribution

The custom work includes the riders' identities and proportions, leather panel and boot construction, layered arm protection, belts, clasps, climbing blades, scarf, winged sword emblem, hair, iris textures, material maps, weighting, motion and animation controls. The models are built as clothing surfaces with fitted hands, heads and necks. The workshop bakes occlusion onto the mesh, quantizes vertex attributes and compresses the glTF streams.

The [source manifest](tools/rider/references.json) records the download location, exact member path and SHA-256 digest of each of the 55 external references. All selected art inputs use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Reference | Use |
| --- | --- |
| [MakeHuman Community core data at revision a8bc2d5](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data), [asset licence](https://static.makehumancommunity.org/about/license.html) | Face, glove and helper-tights topology for the trousers, eye surfaces, adult shape targets and joint and thumb-weight references. The original model work is credited to Manuel Bastioni and the MakeHuman contributors. |
| [MakeHuman System Assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) | Six adult diffuse maps cropped to the face, brow sets 001 and 005 and lashes 03. The neck uses vertex colour sampled from the original UV chart. |
| [Faceunits 01 by Mika Suominen](https://static.makehumancommunity.org/assets/assetpacks/faceunits01.html) | Nine facial targets for eyelids, brows, smile and jaw. |

The runtime uses [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) and the workshop uses [meshoptimizer](https://github.com/zeux/meshoptimizer/blob/master/LICENSE.md), both under the MIT licence. The MakeHuman application and raw reference archives are absent from the game bundle.

## Rebuilding the assets

The supplied GLB and WebP files are ready for the normal site build. To regenerate them, install the project dependencies with `npm ci` and use a Python environment with NumPy, SciPy, Numba and Pillow. The verified build used Node 24.24.0, Python 3.10.20, NumPy 2.2.6, SciPy 1.15.2, Numba 0.66.0, Pillow 12.3.0 and cwebp 1.6.0. Put `node`, `curl` and `cwebp` on PATH.

Run from the project root. The first two commands fetch the numeric and texture references, check their digests and cache them under `tools/rider/.work/`. The system texture pack server must support HTTP range requests.

```sh
python tools/rider/reference.py
python tools/rider/face_reference.py
python tools/rider/materials.py
python tools/rider/uniform.py
python tools/rider/face.py
node tools/rider/lod.mjs
```

To compare a new build without touching the shipped models, set `RIDER_STAGING=1` in the shell before running these commands. The alternate output goes to `tools/rider/.work/rebuild/`. A staged rebuild reproduced all 49 shipped assets byte for byte on the development host.

## Verification

```sh
node tests/rider/assets.mjs
node tests/rider/verify.mjs
OPTIONS=holds=1 W=720 H=900 node tools/rider/preview.mjs 0 162 92,4.5,1,.1,0,rope,1.4
```

The asset check decodes the meshopt streams, checks the WebP references, shared bind poses, triangles, normals, joint bounds, morphs and normalized weights. The browser checks and preview use an installed Chrome via Playwright and loopback Vite servers. The preview accepts comma-separated yaw in degrees, camera distance, height, tilt offset, horizontal offset, state, phase, ghost flag and progress. Use `PRESETS=0,1,2,3,4,5` for all portraits. Preview PNGs and the measurement report `metrics.json` stay in the ignored workshop directory.

The browser suite renders every preset at both detail levels, toggles the hero costume and ghost, and checks idle clearance and pose continuity. The two full body rigs are exercised on ledge, bar, lifeline, chimney, dagger, curved ramp and moving-floor fixtures. A practice run supplies actual simulation positions and velocities for a forward sprint across the seven spinning posts.

| Isolated rider measurement | Result |
| --- | --- |
| All shipped files | 16 GLB and 33 WebP, 9,676,152 bytes |
| Default rider including maps | 4,149,434 bytes before HTTP compression |
| Full hero | 108,654 to 121,598 visible triangles |
| Hero with reduced costume | 42,643 to 55,587 visible triangles |
| Background cadet | Under 19,000 visible triangles |
| Visible draws per rider | 7, plus up to 4 shadow draws for a hero |

Distances in the tests use the deformed vertices against analytic course surfaces. Decorative fasteners, rope knots and plank seams can differ from those surfaces. Secondary motion uses controlled springs and joint rotations. It does not perform cloth or individual hair-strand collision. CPU measurements include matrix and skeleton updates and exclude rasterization. Device frame rates and whole-game completion require the game-level tests.
