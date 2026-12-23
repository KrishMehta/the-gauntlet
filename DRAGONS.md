# Dragons of the Gauntlet

All twelve dragons fly over the course. The rider you choose on the title screen determines which dragons land at the summit. A finish from a Practice checkpoint also plays the arrival. Unlocking Liam requires a full run.

On the results screen select the dragon name or press **V**. Drag to look around, or use **A** and **D** or the right stick. Zoom with the wheel, two fingers, **Z**, or the view button. With Violet, **V** or the other dragon's name switches between Tairn and Andarna. **Replay arrival** repeats just the scene. **Back** returns to the same score.

## Riders and Dragons

Each design follows a supplied illustration. The markings, proportions and silhouettes are interpretations of one view. The unseen sides and the movements are constructed in 3D. The original dragon images are not needed for building or playing.

| Rider | Dragon | Features to look for |
| --- | --- | --- |
| Violet Sorrengail | Tairn | Heavy black plates, ridged crown, spiked mace |
| Violet Sorrengail | Andarna | Small gold body, wide eyes, curled horns, feathered tail |
| Rhiannon Matthias | Feirge | Slender green neck, yellow-green sails, swept barbs |
| Ridoc Gamlyn | Aotrom | Bronze scales, dark horns, straight tail blade |
| Sawyer Henrick | Sliseag | Scarlet armour, hooked crown, broad red blade |
| Liam Mairi | Deigh | Wine-red scales, long swept horns, serrated tail |
| Jack Barlowe | Baide | Amber hide, short fangs, curled stinger |
| Dain Aetos | Cath | High red chest, lateral horns, blade |
| Imogen Cardulo | Glane | Copper scales, long swept wings, narrow barbed tail |
| Bodhi Durran | Cuir | Deep green plates, lowered brow, green blade |
| Xaden Riorson | Sgaeyl | Midnight blue scales, high ridged horns, hooked tail spines |
| Garrick Tavis | Chradh | Broad brown head, heavy lateral horns, raised stinger |

## Models and Animation

- [Bonds](src/drake/bonds.ts) keys each pairing by the full rider name. The order of the reference images places Deigh sixth. Liam occupies the last slot in the game.
- [Anatomy](src/drake/anatomy.ts) builds each model from weighted surfaces. The [head](src/drake/crown.ts), [horns](src/drake/craniumHorns.ts), [eyes](src/drake/gaze.ts), [body](src/drake/spine.ts), [legs](src/drake/legs.ts), [wings](src/drake/wings.ts) and [tail tips](src/drake/tips.ts) carry the distinguishing shapes. A lower-detail version of each model preserves its outline for distant flight. [Materials](src/drake/loft.ts) share a small set of scale and membrane textures.
- [Flight](src/drake/patrol.ts) keeps three paths running around the mountain. Distance and camera visibility determine when to update the skeleton. The path positions continue to advance while a dragon is out of view.
- [The arrival](src/drake/index.ts) retains full detail for the current bond and releases the prior models on a change. The two dragons on Violet's run follow separate approaches, land 1.12 seconds apart and have separate shadows, dust and [sound cues](SOUND.md). [Pose](src/drake/pose.ts) handles the wing joints, limbs, grip on the ground, jaw and breathing. The [breath effect](src/scene/effects.ts) follows the moving head.
- [Inspection](src/drake/portrait.ts) frames the existing skeleton, keeps the camera inside the approach flags and accounts for narrow screens. Replay resets the arrival clock, effects and fanfare. It does not submit a result or rewrite a ghost.

## Browser Tests

Follow the [local setup instructions](README.md) to install the dependencies with `npm ci`. Use a local Chrome installation. Run the tests from the project root. The production build excludes the art inspector and test drivers.

```sh
npm test
npm run build
SITE=dist REPLAY=1 SKY=1 PAD=1 npm run test:dragons
SITE=dist DETAILED=1 MOBILE=1 WIDTH=844 HEIGHT=390 npm run test:dragons -- Violet Xaden Liam
```

The [browser tests](tests/playability/dragons.mjs) use a fresh browser profile, keyboard input and a controlled clock. They check the visible names and compare the models drawn by WebGL with an independent pairing table using the uploaded vertex buffers. They also check the first reward, the return from Liam's preview, inspection and local records.

- Set `SKY=1` at the standard desktop size to sample 102 seconds of the title screen. The test estimates each dragon's position and saves a screenshot for each.
- Set `PAD=1` to use a simulated standard controller on the inspection screen.
- Set `OUT` to change the screenshot directory (default `.work/dragon-qa/<channel>/`).
- Use `URL` instead of `SITE` to test a live release. Run the tests from the matching source revision.

## Art Checks

Save the specified views to `.work/dragons/study/` or set `OUT` to select another directory.

```sh
PARTS=face,portrait,wide,fly,end node tools/drake.mjs Tairn Andarna Sgaeyl
CHECK=30 RATIOS=.462,1,1.33,1.778,2.16 node tools/drake.mjs
ORBIT=1 CHECK=12 RATIOS=.41,.462,1.778 node tools/drake.mjs
```

[Art checks](tools/drake.ts) project eye positions and cast rays against the field geometry. Set `CHECK` to the sampling frequency for a moving shot. With `ORBIT=1`, the value instead sets the number of subdivisions for a grid of zoom and turning angles. Run `node tools/drake-hide.mjs` only to regenerate the four committed maps. This optional step uses FFmpeg and cwebp.
