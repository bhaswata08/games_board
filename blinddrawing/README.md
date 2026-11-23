# Blind Drawing 🖍️🙈

An offline pass-and-play Android party game where players have real paper and crayons. One player draws a secret prompt with their eyes closed, wrong hand, or both, while everyone else yells out hilarious guesses before the timer runs out!

## Features
- **100% Offline**: No network connection required, zero CDN dependencies.
- **Pass & Play**: 2 to 12 players on a single phone passed around the room.
- **Content Packs**: Built-in packs (Classics, Adulting, Party Animals, Love & Disasters, Desi Life, Pop Culture, Gross & Weird) plus Chaos Mode (dynamic Adjective + Noun generator).
- **Challenge Wheel**: Animated spin landing on *Eyes Closed*, *Wrong Hand*, or *Full Blind*, plus optional Party Twists (continuous line, upside down, hum a song, etc.). The mix is set by the Chill / Normal / Brutal preset.
- **Secret Prompt**: Hold-to-reveal button with 0-3 free skips per player per game.
- **Dynamic Draw Timer**: 15-180 s countdown with SVG ring timer, start buzz, halfway ping, last 5s ticks, and loud time's up buzzer.
- **Settings** (⚙️ on Home and Setup): round timer slider, hint timing (Off/Late/Early), get-ready countdown (3 or 5 s), challenge mix, twist and chaos frequency, free skips, half point for the noun, artist scoring, sound and volume, vibration, last-5-second ticks. Each row shows a "Default" tag when unchanged. Settings are saved on the device and apply to the next game. Reset to defaults and Clear saved players live at the bottom. Setup keeps per-game choices only (players, packs, difficulty, rounds) and shows a one-line summary of the current settings.
- **Web Audio & Haptics**: Rich synthesized sound effects and tactile Android vibration cues.
- **Scoreboard & Podium**: Tracks artist points and guesser points separately to award "Blind Picasso" and "Mind Reader" honors.

## How to Build

The project uses a pure, reproducible, non-Gradle toolchain on NixOS using `aapt2`, `d8`, `javac`, `zipalign`, and `apksigner`.

### Build with nix-shell
```bash
nix-shell shell.nix --run "bash build.sh"
```

The script will compile resources, generate `R.java`, compile Java sources with `javac`, convert bytecode with `d8`, package assets, align with `zipalign`, and sign with `apksigner` using a debug keystore at `keystore/debug.jks`.

Output artifact:
```
build/blinddrawing.apk
```

## How to Install

Connect your Android device (or emulator) with USB debugging enabled, then run:

```bash
adb install -r build/blinddrawing.apk
```

Enjoy the game with friends, paper, and crayons!
