# 2 to 4 players: design

## Intent

The game is pass-and-play for exactly 2 people. Groups of 3 or 4 should be able
to play on one phone too. A 2-player game must play exactly as it does today.

## Rules (option A, chosen by the user)

- 2, 3 or 4 players. Each starts with the Starting Tokens setting.
- The Joker performs the dare for everyone else (the watchers).
- After the timer, the app asks "Who laughed?" and lists every watcher who is
  still in. Each watcher marked as laughing gives 1 token to the Joker.
  Nobody marked means a poker-face round with no transfer.
- A player at 0 tokens is out. The last player with tokens wins.
- The Joker role passes to the next player in setup order, skipping anyone who
  is out.
- With 2 players, all of this reduces to the current game: one watcher, 1 token
  stolen on a laugh, first to 0 loses.

## Approaches considered

- A. Every laughing watcher gives 1 token to the Joker. Chosen: keeps the
  "steal" idea, keeps everyone involved every round, and is identical to today
  at 2 players.
- B. Laughing watchers lose 1 token to nobody. Faster games, no snowballing, but
  drops the steal mechanic.
- C. The Joker targets one player per round. Closest to today's flow, but the
  other players sit idle.

## Screens

- **Setup**: a 2 / 3 / 4 player-count selector (segmented control, same style
  as Skips per Player). It shows that many name inputs, defaulting to
  "Player N". The "Who starts as the Joker?" pills match the player count.
  Rules text is reworded for any count ("If anyone laughs, the Joker steals
  1 token from each of them"; "Last player with tokens wins").
- **Scoreboard**: one card per player. 2 players keep today's layout.
  3 to 4 players use a compact layout that fits a 360px-wide screen. Out
  players stay on the board, greyed, marked "OUT". The Joker card stays
  highlighted.
- **Handoff**: "Don't let <names> see the screen", listing all watchers still
  in (for 2 players, the one name as today).
- **Question**: with one watcher, keep today's Yes / No screen unchanged. With
  2 or more watchers, show "Who laughed?" with a large toggle per watcher and a
  Confirm button (Confirm with nobody toggled = poker face).
- **Result**: lists each transfer (name -1, Joker +N). Names anyone who just
  went out.
- **Win**: winner plus every player's final tokens, ranked. Order among the
  players who are out: the last one out ranks highest.
- **Home Resume card**: shows all players' names and tokens; for 3 to 4
  players a shorter form may be needed to fit.

## State and storage

- Replace the `p1*` / `p2*` fields with a `players` array of
  `{ name, tokens, skips, outOrder }` and `currentJoker` as an index.
- Old saved games in the 2-player format are migrated on load, so a game in
  progress survives the update.
- Starting tokens and skips settings apply per player, unchanged.

## Non-goals

- More than 4 players.
- Teams, per-player stats, or remembering player lists between games beyond
  "Play Again (Same Names)".
- Any change to dares, the timer or settings other than what is listed.

## Left to the builder

- Token coin rows: a player can hold up to 4 × 10 = 40 tokens. Cap the coin
  row and show the number when it overflows, so cards keep a fixed height.
- Exact compact scoreboard layout (2×2 grid or a single row), chosen by what
  renders cleanly at 360×780 and 412×915.
- Update `tests/logic.test.js`, `tests/verify_layout.js`,
  `tests/capture_screenshots.js` and `README.md` for 2 to 4 players, and add
  tests for 3 to 4 player games, elimination, Joker rotation and save
  migration.
