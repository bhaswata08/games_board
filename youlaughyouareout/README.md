# You Laugh You're Out 🎭

A 2–4 player pass-and-play party game for Android. Players take turns acting out hilarious timed dares, trying to crack everyone else's poker face. Each player starts with Laugh Tokens. Lose them all and you are out. The last player with tokens wins!

---

## Game Rules & Flow

1. **Home Screen**: Launch screen with **Play**, **⚙️ Settings**, and a dynamic **Resume game** card displaying the active player scores if a saved game is in progress.
2. **Setup**: Pick 2, 3 or 4 players with the selector, enter a name for each, and choose who is the funniest to start as the first Joker. (Starting tokens and skips are configured in Settings). A back arrow returns to Home.
3. **Secret Dare**: The Joker takes the phone privately and taps **"Show My Dare"**. If skips are enabled, the Joker can skip an unwanted dare.
4. **The Timed Showdown**: The Joker taps **"Start &lt;time&gt;"** and has the configured duration (15–180 seconds, default 30s) to perform the prompt. Vibrates and ticks softly during the final 5 seconds, and chimes when time is up. The Joker can also tap **"Done Early"**.
5. **Scoring**: The Joker performs for everyone still in. The app asks *"Who laughed?"* and shows a toggle for each watcher who is still in. With only one watcher left it asks *"Did &lt;Player&gt; laugh?"* with Yes and No buttons instead.
   - Every watcher marked as laughing gives 1 Laugh Token to the Joker.
   - If nobody is marked (straight faces all round), no tokens are exchanged.
6. **Out Players, Rotation & Victory**: A player who reaches 0 tokens is out. They stay on the scoreboard, greyed out and marked OUT, but they no longer watch or answer. The Joker role passes to the next player in setup order who is still in. The last player with tokens wins. The victory screen lists the winner first, then the others from last out to first out. From it, players can **Play Again (Same Names)**, set up **New Players**, or return **Home**. A 2-player game plays as it always has: one watcher, one token per laugh, first to 0 loses.
7. **Deck & State Resiliency**: Dares are shuffled and persisted in `localStorage` so dares never repeat until all category dares have been exhausted. In-progress games survive app restarts and accidental closures.
8. **Android Back Button Navigation**:
   - From Setup or Settings: returns back one screen.
   - From Home: exits the app.
   - Mid-Game: prompts with an abandon-confirmation dialog to protect in-progress games.

---

## ⚙️ Settings

Reachable from the Home screen, the Setup screen, or between rounds on the Handoff screen. Settings persist across sessions in `localStorage`:

- **Round Timer**: Slider from 15 to 180 seconds in 5-second steps (default 30s). Formatted cleanly as seconds (`45 s`) or minutes (`1:30`) and dynamically updates all timer labels in the UI. Applies to the next round.
- **Starting Tokens**: Slider from 1 to 10 tokens per player (default 3). Applies to the next new game.
- **Vibration**: Toggle (default ON). Gates the 5-seconds-remaining warning and time's-up vibrations.
- **Sound**: Toggle (default ON). Plays a soft ticking sound each second during the last 5 seconds and a victory/time's-up chime synthesized purely using the Web Audio API without audio files or network requests.
- **Dare Categories**: Individual toggles for all 6 categories (`Movement`, `Animals`, `Interaction`, `Vocal`, `Scenarios`, `Facial`). At least one category must remain enabled; turning off the last category is prevented. The deck automatically draws only from enabled categories and reshuffles them when exhausted.
- **Skips per Player**: Segmented control (`0`, `1`, `2`, or `3`, default 1). Controls the number of times each player can reroll their dare during a game. Hides the skip button entirely when set to 0. Applies to the next new game.
- **Reset Dare Deck**: Button with a two-tap confirmation step to reshuffle all dares immediately.

---

## How to Test

Run the full headless logic and integration test suite:

```bash
node tests/logic.test.js
```

Check the layout of 2- and 4-player games (long names, no overflow, touch targets of at least 44px) at 412x915 and 360x780. This needs Chromium on your path:

```bash
node tests/verify_layout.js
```

Capture responsive screenshots across standard Android viewports (412x915 and 360x780), including 3- and 4-player games:

```bash
node tests/capture_screenshots.js <output_directory>
```

---

## How to Build

The project requires no Gradle or external online Android build tools. Everything is built with standard Android SDK tools (`aapt2`, `javac`, `d8`, `zipalign`, `apksigner`) via a reproducible Nix environment.

### 1. Build using Nix Flakes (Recommended)

```bash
nix develop -c ./build.sh
```

Or using `nix-shell`:

```bash
nix-shell --run ./build.sh
```

### 2. Output & Verification

The signed, aligned APK is produced at:
```
build/youlaughyouareout.apk
```

To verify the APK signature:
```bash
nix develop -c apksigner verify -v build/youlaughyouareout.apk
```

---

## How to Install on Your Phone

Connect your Android phone via USB with USB debugging enabled, then run:

```bash
adb install -r build/youlaughyouareout.apk
```

To launch the app directly:

```bash
adb shell am start -n com.youlaugh.youareout/.MainActivity
```

---

## Architecture

- **Web Core (`assets/`)**: Clean, dependency-free vanilla HTML5/CSS3/JavaScript. Features responsive touch targets (≥44px), custom theme-matched range sliders and toggle switches, Web Audio API sound synthesis, smooth CSS animations, and full offline resilience.
- **Android Shell (`src/com/youlaugh/youareout/MainActivity.java`)**: A lightweight Android Activity hosting a fullscreen hardware-accelerated `WebView`, `@JavascriptInterface` vibration bridge (`Vibrator` / `VibrationEffect`), `FLAG_KEEP_SCREEN_ON` to keep the screen awake, `setMediaPlaybackRequiresUserGesture(false)`, and back-button delegation to `window.onAndroidBack()`.
- **Packaging (`build.sh`)**: Direct CLI pipeline without Gradle. Uses `aapt2` for resource compilation and APK linking, `javac` against `android.jar`, `d8` for DEX conversion, `zipalign` for memory alignment, and `apksigner` with a local debug keystore (`keystore/debug.jks`).
