# Mobile Safari on the iOS Simulator

Use a fresh iPhone simulator to test the public game in landscape without touching an existing device's browsing data. The [XCTest script](Checks/Test.swift) checks the following actions.

- Open Safari, rotate into landscape and check all eleven rider slots and Liam's locked tribute.
- Cycle through Xaden's three 3D views, return to his portrait, turn Imogen in 3D and select her.
- Tap **Begin**, toggle **Sprint** and use the touch stick to reach Granite Pillars. Pause, open **Settings**, retry and jump.

## Requirements

The release was checked with Xcode 27.3, XcodeGen 2.45.4 and an iPhone 17 Pro simulator running iOS 26.5. Use a configured Xcode installation with that runtime already available. On a Mac with a pending Xcode update, invoking `simctl` can run Apple's first-launch component setup.

## Run the Test

Run these commands from the project root in Bash or Zsh. The copy under `.work/` keeps the Xcode project and build output out of the source tree. Keep the terminal open for cleanup.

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

Xcode saves the screenshots as attachments in `public.xcresult`. The last command exports them to `Shots/` inside the temporary directory.

For a second check with a tab bar, open a second test page in this same disposable simulator and repeat with a new result bundle. This reduces Safari's visible landscape height by 46 points.

## Measure Frame Times

1. Run `npm run build:production` as described in the [release guide](../../../deploy/README.md). Set `SITE` to the directory containing `the-gauntlet.html` and `assets/the-gauntlet/`.
2. In a separate terminal, start the local server from the project root.

   ```sh
   SITE=dist node --import tsx tests/playability/ios/benchmark.mjs
   ```

3. Set `MOUNTAIN_URL` in the temporary copy of `project.yml` to the loopback address printed by the server.
4. In the original terminal, regenerate the Xcode project and repeat the test with a new result bundle. Use a fresh profile to start with the default rider.

The local server adds a test driver to the HTML in memory. XCUITest taps **Presentation Day**. The driver reads the visible timer and sends keyboard events through the full run. It follows the gold strip prompt before jumping in the wheel, waits for the brace prompt before alternating sides in the chimney and uses the leap prompt at the ramp so a rope penalty cannot trigger an early jump.

After the run, the native checks open the dragon view, switch from Tairn to Andarna, change the framing and replay the landing. The driver never sets the game state or modifies the application modules.

The server writes frame intervals, obstacles and finish state to `.work/iphone/benchmark.json` by default. Set `BENCH_DIR` to change the output directory. The measurements reflect the simulator's host GPU.

## Cleanup

In the original terminal, remove only the temporary simulator created for this test.

```sh
xcrun simctl shutdown "$device"
xcrun simctl delete "$device"
```
