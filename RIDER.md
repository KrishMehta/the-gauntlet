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
| 9 | Xaden Riorson | Loose black waves, a left brow scar, an open collar and markings on his neck and folded forearm |
| 10 | Garrick Tavis | Twin swords, weapon badges and tattooed forearms |
| 11 | Liam Mairi | Blond curls, blue eyes and a carved dragon in his hand or on his belt |

## Rider Selection

The [picker](src/rider/roster.ts) loads thumbnails on entry and each full-size portrait as it is viewed. The [stance data](src/rider/posture.ts) drives the model viewer. Character previews are temporary until confirmed.

Liam's locked slot shows his supplied portrait with the line “It's been my honor” under his name. The 3D preview and selection are unavailable until the [journal](src/progress.ts) has a full-course best in any mode. A successful run that starts at a later Practice checkpoint counts as a finish only. Older full-course records carry forward. Clearing site data clears this progress.

## Runtime

[The public API](src/rider/index.ts) loads one uniform and one 3D head in parallel. All references are relative to the game's Vite base URL under `rider/`. Base geometry and materials can be shared. Each player or ghost owns its pose, skeleton, facial expressions and tailored meshes. The same rig supports both the course and the rotatable character viewer.

```ts
const rider = await createRider(0);
scene.add(rider.group);
rider.group.position.copy(run.p);
rider.group.rotation.y = run.yaw;
rider.update(dtInSeconds, pose);
```

- The origin is between the soles. One unit is one metre, +Y is up and local forward is -Z.
- [RiderPose](src/rider/pose.ts) accepts world-space hand and foot targets, speed, signed vertical velocity, stamina, grip, wind and balance. Angles and optional cycle phase are in radians. Progress ranges from zero to one.
- Pass the simulation's current deck and time in `support` for independent boot placement on the rotating log, posts and shaking pillars. The ramp takes its relative circle centre and radius. The simulation owns all traversal and contact decisions.
- `stridePhase` is normalized for footfall audio. Left heel contact is zero, right heel contact is 0.5.
- `createRider(i, true)` selects the reduced head, costume and maps for background cadets. `await rider.setLowCostume(true)` reduces only hero costume and dagger geometry, preserving the portrait and current texture maps. Pass `false` to restore the full costume.
- The game calls `setRiderTextureQuality(quality)` before the first rider loads and on graphics changes. Low shares the cadets' 640 × 640 leather maps. Medium through Ultra use the 2048 × 2048 hero maps. The hero's face, hair, costume geometry in the portrait view and animation remain the same at every level.
- `rider.setGhost(true)` draws a depth mask followed by a translucent rim-lit silhouette. `rider.dispose()` releases the instance and its skeleton. Head geometry and individual skin and eye maps leave GPU memory when the last player, cadet or ghost using them leaves the scene. Parsed assets remain available for reuse.

### Motion and Contact

[Motion](src/rider/motion.ts) blends 18 states. Two-link limb solvers, wrist orientation, fingers, shoulder plates and independent boot pitch keep contact with the course. [Mantle guides](src/rider/mantle.ts) describe the legs relative to the moving reference frame of the ledge. [Moving floor support](src/rider/support.ts) fits the sole to the local tangent and interpolates a lifted foot across the post gap. On the approach to the seven posts the rider shortens or lengthens the stride before leaving flat timber so the leading boot meets the first roller smoothly. Hair and clothing use damped spring motion. Facial targets provide blinks, breathing, a smile and changes of gaze.

## Portraits and 3D Models

The first 3D view shows the rider from the upper torso up. Click or tap to bring the face closer, then again to see the whole figure. Press **Z** to follow the same sequence. Use a pinch, the wheel or the right stick for finer framing. Drag to inspect the sides and back. The close-up uses the perspective and head tilt measured in the supplied portrait. The model extrapolates the hidden sides, legs and back of each hairstyle from that single view. All riders share the same reach, stride and jump rules.

- [Calibration](tools/rider/likeness.py) relates points in each reference to the mesh. [Features](tools/rider/features.py) shapes the nose, profile, eyelids and mouth. [Local subdivision](tools/rider/tessellate.py) rounds the contours and preserves seams and expression weights. The iris and the surrounding lid are fitted together. The cornea changes the shape of reflected light as the eye moves, and the upper lid casts a soft shadow. The three open smiles show individually shaped teeth. The expression relaxes on the course.
- [Surface registration](tools/rider/chart.py) checks visibility in the original camera. The [material baker](tools/rider/dermis.mjs) retains local pigment detail, removes broad lighting gradients and excludes occluding hair, eyes, teeth and the background. It combines that information with the base skin on the ears, hidden cheek and neck. View-dependent light, reflections on the moving eyes, fine skin relief and lip highlights come from the [runtime materials](src/rider/surface.ts).
- [Hair](tools/rider/hair.py) builds the plaits, curls, shaved sections, flyaways and broken edges around each skull. [Strand textures](tools/rider/fibres.py) share a [directional highlight and transmission shader](src/rider/hair.ts). The brows, lashes and facial hair have their own [groom](tools/rider/vellus.py).
- The [forearm ink](tools/rider/marks.py) follows the surface from wrist to elbow. [Shared swatches](src/rider/undertones.json) keep each exposed hand in the same palette as its forearm. The [open collar](tools/rider/throat.py) uses the existing chest surface and its weighted connection to the moving neck. The standing collar, folds, shoulder plates and stitching follow their own [garment patterns](tools/rider/uniform.py).
- In the [viewer](src/scene/camera.ts), the lens shifts sideways to center the rider in the available space. The [lighting](src/scene/stage.ts) matches the direction of daylight in each original portrait. The lights stay fixed during a turn. The viewer adjusts its resolution independently of gameplay and restores the gameplay scale on exit.
- [Individual measurements](src/rider/proportions.ts) tailor shoulder width and slope, torso, waist, hips, arms and legs in the bind pose. Seams and hardware move with the garment. Changes fade before the soles and palms. The folded arms use hand and forearm targets. Liam's [keepsake](src/rider/keepsake.ts) rebinds to his hand in the viewer and returns to his belt on the course.

## Art and Attribution

The rider names come from Rebecca Yarros's *Fourth Wing*. The eleven owner-supplied portraits appear in the selector and supply the reference geometry measurements and visible facial detail. The [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) was used offline for measurements during fitting and evaluation. The checked-in control points and coefficients are sufficient for a rebuild. The application has no detector, camera permission or inference dependency.

These images are separate from the CC0 source data. The custom work includes facial proportions, leather panel and boot construction, layered arm protection, belts, clasps, climbing blades, uniform insignia, hair, iris textures, material maps, weighting, motion and animation controls. The models are built as clothing surfaces with fitted hands, heads and necks. The workshop bakes occlusion onto the mesh, quantizes vertex attributes and compresses the glTF streams.

The [source manifest](tools/rider/references.json) records the download location, exact member path and SHA-256 digest for all 55 external references. All use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Reference | Use |
| --- | --- |
| [MakeHuman Community core data at revision a8bc2d5](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data), [asset licence](https://static.makehumancommunity.org/about/license.html) | Face, glove and helper-tights topology for the trousers, eye surfaces, adult shape targets and joint and thumb-weight references. The original model work is credited to Manuel Bastioni and the MakeHuman contributors. |
| [MakeHuman System Assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) | Six adult diffuse maps cropped to the face, brow sets 001 and 005 and lashes 03. The neck uses vertex colour sampled from the original UV chart. |
| [Faceunits 01 by Mika Suominen](https://static.makehumancommunity.org/assets/assetpacks/faceunits01.html) | Nine facial targets for eyelids, brows, smile and jaw. |

The runtime uses [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) and the workshop uses [meshoptimizer](https://github.com/zeux/meshoptimizer/blob/master/LICENSE.md), both under the MIT licence. The MakeHuman application and raw reference archives are absent from the game bundle.

## Rebuilding the Assets

The normal site build uses the supplied GLB and WebP files. To regenerate them, install the project dependencies with `npm ci` and use a Python environment with NumPy, SciPy, Numba and Pillow. Put `node`, `curl`, `cwebp` and `dwebp` on `PATH`.

The verified build used Node 24.24.0, Python 3.10.20, NumPy 2.2.6, SciPy 1.15.2, Numba 0.66.0, Pillow 12.3.0 and cwebp 1.6.0.

By default, the scripts write models and maps to `public/rider/`. To compare a new build without changing the shipped models, run `export RIDER_STAGING=1` first. This redirects the output to `tools/rider/.work/rebuild/`.

Run from the project root. The first two commands fetch the numeric and texture references, check their digests and cache them under `tools/rider/.work/`. The system texture pack server must support HTTP range requests.

```sh
python tools/rider/reference.py
python tools/rider/face_reference.py
python tools/rider/materials.py
python tools/rider/uniform.py
python tools/rider/face.py
node tools/rider/lod.mjs
python tools/rider/chart.py | diff - src/rider/portrait.ts
```

The normal build includes the finished portrait WebPs. To repackage the supplied PNGs separately, run `node tools/rider/portraits.mjs "/path/to/Riders"` with one full-name PNG per rider. The command encodes the original resolution and a 192-pixel thumbnail and drops source metadata.

## Verification

```sh
node tests/rider/assets.mjs
node tests/rider/verify.mjs
npm run build
npm run test:roster
OPTIONS=holds=1 W=720 H=900 node tools/rider/preview.mjs 0 162 92,4.5,1,.1,0,rope,1.4
```

The asset check decodes the meshopt streams, checks the index width and count for each mesh and verifies the WebP references, shared bind poses, triangles, normals, joint bounds, morphs and normalized weights. The browser checks and preview use an installed Chrome via Playwright and loopback Vite servers.

The preview accepts comma-separated yaw in degrees, camera distance, height, tilt offset, horizontal offset, state, phase, ghost flag and progress. Use `PRESETS=0,1,2,3,4,5,6,7,8,9,10` for all portraits. The preview PNGs and `metrics.json` stay in `tools/rider/.work/`.

The browser suite renders every preset at both detail levels, toggles the hero costume and ghost, and checks idle clearance, pose continuity and changes in expression between the portrait, a sprint and the summit. The [pointer checks](tests/rider/inspection.mjs) cover the three framings, dragging a model, pinching during a drag, cancelling the gesture and trying to open a locked preview.

Each of the eleven riders runs through ledge, bar, lifeline, chimney, dagger, curved ramp and moving-floor fixtures. A practice run supplies actual simulation positions and velocities for a forward sprint across the seven spinning posts. To test the first step onto the round timber, the suite repeats the sprint after 80 different run-ups for each rider at both 30 and 60 frames per second.

### Measurements

| Isolated rider measurement | Result |
| --- | --- |
| Shipped model assets | 26 GLB and 48 WebP, 26,869,066 bytes |
| Default rider including maps | 5,712,720 bytes before HTTP compression |
| Full hero | 134,074 to 162,272 visible triangles |
| Hero with reduced costume | 80,758 to 111,744 visible triangles |
| Background cadet | 18,823 to 19,546 visible triangles |
| Draws including shadows | 14 to 16 for a hero, 9 to 10 for a cadet |

An independent rebuild using the 55 verified references and the eleven packaged portraits reproduced all 74 model assets byte for byte. The [simplifier](tools/rider/lod.mjs) reads either 16-bit or 32-bit source indices. It checks the number of remaining vertices before writing a 16-bit reduced model. The 22 separately packaged picker images total 2,343,400 bytes. The selector requests individual large images as needed. After a visit to every rider, the isolated renderer returned to its initial active set of 17 geometries and 26 textures.

Distances in the tests use the deformed vertices against analytic course surfaces. Decorative fasteners, rope knots and plank seams can differ from those surfaces. Secondary motion uses controlled springs and joint rotations. It does not perform cloth or individual hair-strand collision. CPU measurements include matrix and skeleton updates and exclude rasterization. Device frame rates and whole-game completion require the game-level tests.
