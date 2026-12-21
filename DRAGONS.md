# Dragons of the Gauntlet

Choose a rider on the title screen. All twelve dragons fly over the course, but the arrival at the presentation field belongs to the rider who started this run. Finishing from a Practice checkpoint also plays the arrival. Liam's unlock still requires a full course.

On the results screen select the dragon name or press **V**. Drag to look around, or use **A** and **D** or the right stick. Zoom with the wheel, two fingers, **Z**, or the view button. With Violet, **V** or the other dragon's name switches between Tairn and Andarna. **Replay arrival** repeats just the scene. **Back** returns to the same score.

## From twelve illustrations to twelve models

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

## Model and animation

- [Bonds](src/drake/bonds.ts) keys each pairing by the full rider name. The order of the reference images places Deigh sixth. Liam occupies the last slot in the game.
- [Anatomy](src/drake/anatomy.ts) builds each model from weighted surfaces. The [head](src/drake/crown.ts), [horns](src/drake/craniumHorns.ts), [eyes](src/drake/gaze.ts), [body](src/drake/spine.ts), [legs](src/drake/legs.ts), [wings](src/drake/wings.ts) and [tail tips](src/drake/tips.ts) carry the distinguishing shapes. A cheaper version of each model keeps the outline for distant flight. [Materials](src/drake/loft.ts) share a small set of scale and membrane textures.
- [Flight](src/drake/patrol.ts) keeps three paths running around the mountain. Distance and camera visibility determine when to update the skeleton. The path positions continue to advance while a dragon is out of view.
- [The arrival](src/drake/index.ts) retains full detail for the current bond and releases the prior models on a change. The two dragons on Violet's run follow separate approaches, land 1.12 seconds apart and have separate shadows, dust and [sound cues](SOUND.md). [Pose](src/drake/pose.ts) handles the wing joints, limbs, grip on the ground, jaw and breathing. [Effects](src/scene/effects.ts) emits breath in moving head space.
- [Inspection](src/drake/portrait.ts) frames the existing skeleton, keeps the camera inside the approach flags and accounts for narrow screens. Replay resets the arrival clock, effects and fanfare. It does not submit a result or rewrite a ghost.

## Local art and regression checks

From the project root after `npm ci`, use Chrome and the build tools described in the [README](README.md). The art inspector and test drivers are excluded from the production entry point.

```sh
npm test
npm run build
SITE=dist REPLAY=1 SKY=1 PAD=1 npm run test:dragons
SITE=dist DETAILED=1 MOBILE=1 WIDTH=844 HEIGHT=390 npm run test:dragons -- Violet Xaden Liam
PARTS=face,portrait,wide,fly,end node tools/drake.mjs Tairn Andarna Sgaeyl
CHECK=30 RATIOS=.462,1,1.33,1.778,2.16 node tools/drake.mjs
ORBIT=1 CHECK=12 RATIOS=.41,.462,1.778 node tools/drake.mjs
```

[Browser checks](tests/playability/dragons.mjs) select riders in an empty profile and use key input on a controlled browser clock. They recognize the models using uploaded vertex buffers at draw time, compare them with an independent pairing table and check the visible name. With `SKY=1` at the standard desktop size the script samples 102 seconds over the title screen, estimates where each passing dragon was drawn and saves a screenshot for each. Use `PAD=1` to drive the inspection screen with a simulated standard controller. The tests also verify the first reward, return from Liam's preview, inspection and local records. When using `URL` instead of `SITE`, run the tests from the matching source revision.

[Art checks](tools/drake.ts) project eye positions and cast rays against the field geometry. Set `CHECK` to the sampling frequency for a moving shot. With `ORBIT=1`, the value instead sets the number of subdivisions for a grid of zoom and turning angles. Run `node tools/drake-hide.mjs` only to regenerate the four committed maps. This optional step uses FFmpeg and cwebp.
