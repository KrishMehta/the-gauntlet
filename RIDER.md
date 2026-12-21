# Riders

The ten starting riders appear in the supplied order. Liam moves to the eleventh slot as a course reward. All eleven have their own head, eyes, hair, kit and relaxed pose on a shared 46-joint skeleton with two uniform cuts. The course uses the same movement, reach and stamina rules for every rider.

| Slot | Rider | Visible details |
| --- | --- | --- |
| 1 | Violet Sorrengail | A silvered crown braid, loose wisps and side lacing |
| 2 | Rhiannon Matthias | Swept-back braids, stepped shoulders and a broad smile |
| 3 | Ridoc Gamlyn | Dark waves, a half smile and a quiver |
| 4 | Sawyer Henrick | A freckled complexion, russet hair and brown bracers |
| 5 | Jack Barlowe | Cropped blond hair, heavy layered shoulders and a diagonal strap |
| 6 | Dain Aetos | Chestnut curls, a trimmed beard and sleeve insignia |
| 7 | Imogen Cardulo | Rose undercut, ear rings and forearm markings |
| 8 | Bodhi Durran | Dark curls, a shoulder strap and a winged patch |
| 9 | Xaden Riorson | Brow scar, neck markings and folded arms |
| 10 | Garrick Tavis | Twin swords, weapon badges and tattooed forearms |
| 11 | Liam Mairi | Blond curls, blue eyes and a carved dragon at his belt |

The [picker](src/rider/roster.ts) loads thumbnails on entry and each full-size portrait as it is viewed. The [stance data](src/rider/posture.ts) drives the model viewer. Character previews are temporary until confirmed. A locked rider can be inspected in the supplied portrait, with the line “It's been my honor” under his name. The 3D preview and selection are unavailable until the [journal](src/progress.ts) has a full-course best in any mode. A successful run that starts at a later Practice checkpoint counts as a finish only. Older full-course records carry forward. Clearing site data clears this progress.

## Runtime

[The public API](src/rider/index.ts) loads one uniform and one 3D head in parallel. All references are relative to the game's Vite base URL under `rider/`. Geometry and materials are shared. Each instance owns its pose, skeleton and facial expressions.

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
- `rider.setGhost(true)` draws a depth mask followed by a translucent rim-lit silhouette. `rider.dispose()` releases the instance and its skeleton. Head geometry and individual skin and eye maps leave GPU memory when the last player, cadet or ghost using them leaves the scene. Parsed assets remain available for reuse.

[Motion](src/rider/motion.ts) blends 18 states. Two-link limb solvers, wrist orientation, fingers, shoulder plates and independent boot pitch keep contact with the course. [Mantle guides](src/rider/mantle.ts) describe the legs relative to the moving reference frame of the ledge. [Moving floor support](src/rider/support.ts) fits the sole to the local tangent and interpolates a lifted foot across the post gap. On the approach to the seven posts the rider shortens or lengthens the stride before leaving flat timber so the leading boot meets the first roller smoothly. Hair and clothing use damped spring motion. Facial targets provide blinks, breathing, a smile and changes of gaze.

## Art and attribution

The rider names come from Rebecca Yarros's *Fourth Wing*. The eleven owner-supplied portraits appear in the selector and informed the modelling. These images are separate from the CC0 source data. The custom work includes facial proportions, leather panel and boot construction, layered arm protection, belts, clasps, climbing blades, uniform insignia, hair, iris textures, material maps, weighting, motion and animation controls. The models are built as clothing surfaces with fitted hands, heads and necks. The workshop bakes occlusion onto the mesh, quantizes vertex attributes and compresses the glTF streams.

The [source manifest](tools/rider/references.json) records the download location, exact member path and SHA-256 digest of each of the 55 external references. The 55 listed workshop references use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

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

To compare a new build without touching the shipped models, set `RIDER_STAGING=1` in the shell before running these commands. The alternate output goes to `tools/rider/.work/rebuild/`. The normal build includes the finished portrait WebPs. To repackage the supplied PNGs separately, run `node tools/rider/portraits.mjs "/path/to/Riders"` with one full-name PNG per rider. The command encodes the original resolution and a 192-pixel thumbnail and drops source metadata.

## Verification

```sh
node tests/rider/assets.mjs
node tests/rider/verify.mjs
npm run build
npm run test:roster
OPTIONS=holds=1 W=720 H=900 node tools/rider/preview.mjs 0 162 92,4.5,1,.1,0,rope,1.4
```

The asset check decodes the meshopt streams, checks the WebP references, shared bind poses, triangles, normals, joint bounds, morphs and normalized weights. The browser checks and preview use an installed Chrome via Playwright and loopback Vite servers. The preview accepts comma-separated yaw in degrees, camera distance, height, tilt offset, horizontal offset, state, phase, ghost flag and progress. Use `PRESETS=0,1,2,3,4,5,6,7,8,9,10` for all portraits. Preview PNGs and the measurement report `metrics.json` stay in the ignored workshop directory.

The browser suite renders every preset at both detail levels, toggles the hero costume and ghost, and checks idle clearance, pose continuity and changes in expression between the portrait, a sprint and the summit. The two full body rigs are exercised on ledge, bar, lifeline, chimney, dagger, curved ramp and moving-floor fixtures. A practice run supplies actual simulation positions and velocities for a forward sprint across the seven spinning posts. To test the first step onto the round timber, the suite repeats the sprint after 80 different run-ups on each body rig at both 30 and 60 frames per second.

| Isolated rider measurement | Result |
| --- | --- |
| Shipped model assets | 26 GLB and 48 WebP, 16,761,716 bytes |
| Default rider including maps | 4,367,520 bytes before HTTP compression |
| Full hero | 107,374 to 123,144 visible triangles |
| Hero with reduced costume | 51,207 to 68,072 visible triangles |
| Background cadet | 18,629 to 18,834 visible triangles |
| Visible draws per rider | 8, plus up to 5 shadow draws for a hero |

An independent rebuild using the 55 verified source inputs reproduced all 74 model assets byte for byte. The 22 separately packaged picker images total 2,343,400 bytes. The selector requests individual large images as needed. After a visit to every rider, the isolated renderer returned to its initial active set of 42 geometries and 26 textures.

Distances in the tests use the deformed vertices against analytic course surfaces. Decorative fasteners, rope knots and plank seams can differ from those surfaces. Secondary motion uses controlled springs and joint rotations. It does not perform cloth or individual hair-strand collision. CPU measurements include matrix and skeleton updates and exclude rasterization. Device frame rates and whole-game completion require the game-level tests.
