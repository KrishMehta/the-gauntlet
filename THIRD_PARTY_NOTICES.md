# The Gauntlet Third-Party Notices

The [MIT licence](LICENSE) covers my original source code, including the simulation, rendering, controls, animation systems, tools and tests. It does not cover characters, dialogue, artwork, portraits, 3D models, textures, audio, screenshots or third-party material. I reserve all rights to my original artwork and music. Third-party material retains its own terms, including when packaged in [versioned assets](deploy/compatibility/).

## Characters and Artwork

The Gauntlet is an unofficial fan game inspired by Rebecca Yarros’s *Fourth Wing*. It has no affiliation with or endorsement from the author or publisher. The characters, their names and the line on the locked rider portrait come from the novel. The code licence grants no rights to those elements.

The eleven [riders](RIDER.md) and twelve [dragons](DRAGONS.md) were modelled using AI-generated portraits and illustrations supplied for the project. The game includes optimised rider portraits. The original dragon reference illustrations are not part of the release.

## Terrain, Models and Materials

Alpine terrain adapted from swissALTI3D, ©swisstopo. Keep the source credit with published images of the terrain. See the [swisstopo terms](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices), [tile manifest](tools/world/swisstopo.json) and [terrain notes](WORLD.md).

The [asset credits](ASSETS.md) list the Poly Haven scans and textures, MakeHuman Community base assets and facial motion targets by Mika Suominen used under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Google MediaPipe Face Landmarker was used during development. The detector and its model are absent from the game.

## Music and Sound

The [sound notes](SOUND.md) describe the original score and effects. The recordings use CC0 samples from Versilian Studios’ VSCO 2 Community Edition and Kenney, and public domain recordings from the National Park Service’s Yellowstone Sound Library. See [Music and sound](ASSETS.md#music-and-sound) for the recordings and contributors.

## Software and Fonts

The [distributed credits](public/credits.txt) include the licence texts and copyright notices for the following dependencies.

- Three.js, meshoptimizer, fflate and the Vite runtime use the MIT licence.
- Earcut 3.0.2 by Mapbox uses the [ISC licence](tools/licenses/earcut-3.0.2.txt).
- Cinzel and Crimson Pro use the SIL Open Font License 1.1.

[The credits script](tools/credits.mjs) combines [`ASSETS.md`](ASSETS.md), the installed dependency licences and the Earcut notice for the production build.
