# Mobile Safari on the iOS Simulator

The native XCTest script opens the public game, rotates Safari into landscape, checks all eleven riders and Liam’s locked tribute, cycles through all three 3D views of Xaden, returns to his portrait, previews and turns Imogen in 3D, selects her, taps Begin, toggles Sprint, drives the touch stick, pauses at Granite Pillars, opens Settings, retries and jumps. Xcode saves screenshots as test attachments. This is a user interface test for a disposable simulated iPhone. Use a fresh simulator to avoid touching an existing device's browsing data.

The release was checked with Xcode 27.3, XcodeGen 2.45.4 and an iPhone 17 Pro simulator running iOS 26.5. Use a configured Xcode installation with that runtime already available. On a Mac with a pending Xcode update, invoking `simctl` can run Apple's first-launch component setup.

From the project root, choose a fresh directory under `.work`. Copying keeps all Xcode build output out of the source tree.

```sh
mkdir -p .work
scratch=$(mktemp -d "$PWD/.work/mobile.XXXXXX")
cp -R tests/playability/ios/{project.yml,Checks,Harness} "$scratch/"
device=$(xcrun simctl create 'Gauntlet QA' com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-5)
xcrun simctl bootstatus "$device" -b
cd "$scratch"
xcodegen generate
xcodebuild -project Mountain.xcodeproj -scheme Checks -derivedDataPath Build \
  -destination "platform=iOS Simulator,id=$device" -parallel-testing-enabled NO \
  -resultBundlePath public.xcresult test
xcrun xcresulttool export attachments --path public.xcresult --output-path Shots
```

For a second check with a tab bar, open a second test page in this same disposable simulator and repeat with a new result bundle. This reduces Safari's visible landscape height by 46 points.

## Optional frame measurement

In a separate terminal, from the project root, run `SITE=.work/site/dist node --import tsx tests/playability/ios/benchmark.mjs` against a website build. In the scratch copy of `project.yml`, replace the URL with the loopback address printed by this command. Regenerate the Xcode project and repeat the test using a new result bundle. Use `SITE` pointing at the root of a build with `the-gauntlet.html` and `assets/the-gauntlet`.

After a full run the native checks open the dragon view, switch from Tairn to Andarna, change the framing and replay the landing. This part of the test uses the default rider on a fresh profile.

After reaching the chimney the driver waits for the brace prompt before alternating sides. It uses the leap prompt at the top of the ramp so a rope penalty cannot trigger the jump early.

The local benchmark route adds a test driver to the HTML in memory. XCUITest taps Presentation Day, then the driver reads the visible timer and sends keyboard events through the full run. If the wheel prompt says to step up to the gold strip, it moves closer before jumping. It reports animation frame intervals, obstacles and finish state to the loopback server. It does not set the game state or modify the application modules. Results go to `.work/iphone/benchmark.json` by default. Set `BENCH_DIR` to store results in a separate test directory. Measurements reflect the simulator's host GPU.

When done, remove only the temporary device that was created above.

```sh
xcrun simctl shutdown "$device"
xcrun simctl delete "$device"
```
