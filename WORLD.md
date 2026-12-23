# Mountain Environment

The playable wall looks across a continuous valley. The academy stands on several stone terraces around (175, -220) in the horizontal plane. The river runs 274 metres below the starting ledge and the surrounding mountains extend to a radius of 3.1 kilometres.

## Sources and Attribution

**Alpine terrain adapted from swissALTI3D, ©swisstopo.** Retain this credit in the game and in published representations of this terrain. The Federal Office of Topography swisstopo permits modification, distribution and commercial use with attribution under its [open geodata terms](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices).

The terrain generator uses 144 [swissALTI3D](https://www.swisstopo.admin.ch/en/height-model-swissalti3d) tiles at two-metre resolution. [The source manifest](tools/world/swisstopo.json) records the tile identifiers and 2024 or 2025 edition used for each tile. The generator reshapes, scales, curves and joins parts of the Eiger, Jungfrau, Doldenhorn, Schreckhorn, Wetterhorn and Weisshorn areas into an imaginary mountain range. The snow cover and lighting are original.

The cliff material uses [Cliff Side](https://polyhaven.com/a/cliff_side), photographed by Dario Barresi and James Ray Cock and processed by Jenelle van Heerden. Poly Haven makes this asset available under [CC0](https://polyhaven.com/license). The local generator combines diffuse colour, displacement, occlusion and the OpenGL normal map into a single texture.

The academy, viaducts, watchtowers, insignia, masonry and stained glass, river, tree models, valley floor, rock formations, clouds and weather effects were authored for this project. The runtime uses Three.js and its bundled fflate decoder. All the environment files that the browser needs are in [`public/world/`](public/world). No imagery, terrain data or other content is fetched from third parties during play.

## Rendering

- [`src/world/index.ts`](src/world/index.ts) constructs the scenery in the game's Three.js scene. Its update function moves the weather and culls static geometry outside the current view. The camera, gameplay wall, course, characters and dragons are managed separately.
- The six terrain grids share boundary vertices. A terrain shadow bake and slope-dependent snow accumulation provide the distant lighting. A separate valley grid carries light, a local flow direction under the river and anchors for conifers. Nearby rock overhangs use triplanar mapping. The sun points along the normalised vector (0.76, 0.233, -0.54), about 14 degrees above the horizon.
- The academy is a mesh of interlocking wards, halls, gates, stairs, arches, buttresses and spires. The baker projects solar shadows and samples sky occlusion at each vertex. The game animates standards and chimney plumes and assigns the lit rooms deterministically.
- A C++ volume integrator generates direct light, skylight and opacity for the upper clouds. The runtime sky shader advects this field. Local banks of mist, spray, falling water and the river move independently.
- Low and Medium use coarser grids and smaller mountain and valley images. High and Ultra use the full geometry and texture sizes for this scenery. Low also uses a 2048 × 512 cloud map and omits some masonry and vegetation. Initial environment data totals approximately 3.8 MiB at Low, 4.2 MiB at Medium and 6.8 MiB at High or Ultra, before HTTP compression.

This scenery is designed for cameras on and around the course. It uses a fixed sun, baked structural lighting, distant tree impostors and an animated cloud field. The far side of inaccessible architecture can omit faces that cannot be seen from the course. The academy is scenery and has no playable interior.

## Rebuild the Scenery

The normal build uses the included scenery. To regenerate it, use a C++17 compiler and a Python environment with the [listed dependencies](tools/world/requirements.txt). Run these commands from the repository root to install the packages in the active environment, build the scenery and test the assets.

```sh
python -m pip install -r tools/world/requirements.txt
python tools/world/build.py
node --test tests/world/assets.test.mjs
```

`build.py` downloads missing source tiles and rock maps to `tools/world/.work/` and regenerates the files in `public/world/`. The asset tests check the ridgeline seams, course clearance, connected river and waterfall pools at both mesh resolutions, conifer and water records, academy topology and image containers.

### Low-Resolution Maps

After changing the clouds or course material maps, install the project's Node dependencies with `npm ci` and put `cwebp` on `PATH`.

```sh
node --import tsx tools/compact.mjs
```

This regenerates 19 WebP files for the Low setting from the original game maps, retaining their existing credits and licenses. Sizes are listed in [`src/textures.ts`](src/textures.ts). Low keeps the timber, bark and metal maps at their original sizes. It loads a 1024 × 1024 cliff texture pair and 512 × 512 surface pairs for the other selected materials. Changing the graphics setting replaces the images as they arrive. If a download fails during a switch, the previous image stays visible.

### Browser Preview

Run the preview with the game's Node dependencies installed. It uses Chrome by default and writes screenshots to `tools/world/.work/`. Each comma-separated camera argument specifies bearing, pitch, vertical field of view, `x`, `y`, `z` and optional elapsed time (seconds).

```sh
node tools/world/preview.mjs --size=1600 --quality=2 --check 24,-5 0,-3,56,-27,53,-26 179,-9,56,-27,53,-26 37,-18,47 74,-67
node tools/world/preview.mjs --size=1024 --height=480 --quality=0 --check 24,-5 180,-9 34,-41
```

The browser check renders a full orbit, switches detail levels, checks WebGL errors and verifies that disposal releases the geometry and textures. Its frame measurements apply only to the distant environment. The main game also renders the course, characters, shadows and interface.

## Verification

### Scenery

The eight asset checks passed. Rebuilding from the cached source tiles and maps in an empty output directory reproduced all 24 files byte for byte. The following headless browser runs were measured on an Apple M5 Pro Mac during 144-frame camera orbits. The smaller viewports ran on the same Mac. Physical phone performance was not measured here.

| Browser | Viewport | Scenery detail | Mean FPS | 95th percentile frame time |
| --- | --- | --- | ---: | ---: |
| Chrome 159 | 1600 × 900 | High | 59.6 | 16.8 ms |
| Chrome 159 | 1024 × 480 | Low | 60.0 | 16.7 ms |
| Firefox 153 | 1280 × 720 | Medium | 118.9 | 8.9 ms |
| Playwright WebKit 26.5 | 1024 × 576 | Low | 58.8 | 17.0 ms |

All four runs passed the quality-switching and disposal checks. The High orbit averaged 27 draw calls and about 481,000 triangles. Frame pacing depends on the browser's animation scheduling as well as the graphics hardware.

### Full Game

On 21 December 2026, headless Chrome 159 on the same M5 Pro completed a Presentation Day keyboard replay at each quality level. Each run included 23 sampled gameplay views across all five ascents, plus the title, launch and three cinematic views. All 112 samples passed the WebGL error check. The following gameplay averages include the rider, course, landscape, shadow draws and any post-processing. The shadow column is part of the total. The draw count includes only submissions with geometry.

| Quality | Drawing buffer | Mean draws | Mean triangles | Shadow triangles | Peak sampled triangles |
| --- | --- | ---: | ---: | ---: | ---: |
| Low | 844 × 390 | 205 | 833,000 | 273,000 | 1,282,000 |
| Medium | 1055 × 487 | 220 | 1,106,000 | 378,000 | 1,569,000 |
| High | 1600 × 900 | 237 | 1,412,000 | 464,000 | 1,876,000 |
| Ultra | 1600 × 900 | 254 | 1,478,000 | 530,000 | 1,926,000 |

The heaviest sampled view looked up the final runway. [Spatial culling](src/scene/cull.ts) clips the course geometry separately for the sun and the player. In a paired check of 28 views each on Low and High, rendering the entire geometry of the partitioned meshes and standards produced identical RGB pixels. Low uses a lighter uniform during play while retaining the full portrait.

[Standard animation](src/scene/cloth.ts) updates only the banners visible to the player or the shadow camera. Each uses a shared table of wave offsets and still animates 589 vertices. Across 1,577 active frames on Low the mean CPU time for the course update fell from 1.20 to 0.29 ms. That timing excludes GPU drawing. Separate checks verified that flags animate on re-entry, continue casting shadows from outside the view and match the original wave formula to within 0.000001 metres.

A separate real-time run used an uninstrumented game build, with 180 browser frame intervals per scene after warm-up. The moving title averaged 60.0 FPS on Low and High. A camera sweep at the starting ledge averaged 59.3 FPS at each setting with a 16.8 ms 95th percentile. The slowest sampled intervals were 50.1 ms on Low and 33.3 ms on High. These short runs measured Chrome on the Mac, including the touch-sized view. Sustained frame rates on physical mobile devices remain unverified.
