# 2 to 4 Players Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let 2, 3 or 4 players play one pass-and-play game, with every laughing watcher giving 1 token to the Joker and the last player with tokens winning.

**Architecture:** Replace the hard-coded `p1*`/`p2*` state in `assets/app.js` with a `players` array and a 0-based Joker index. The rules engine (start, answer, next round, game over, save/load with migration) changes first under the Node logic tests. Then the screens in `assets/index.html` become generated from the array, with a compact scoreboard for 3 to 4 players.

**Tech Stack:** Vanilla HTML/CSS/JS in `assets/`, Node `assert` tests with a mock DOM (`tests/logic.test.js`), headless Chromium via CDP (`tests/verify_layout.js`, `tests/capture_screenshots.js`).

**Spec:** `docs/superpowers/specs/2026-12-17-four-players-design.md`

## Global Constraints

- Player count: 2, 3 or 4. Nothing else.
- A 2-player game plays and looks exactly as today: same Yes/No question screen, same two-card scoreboard, same copy wherever the copy still reads correctly.
- Every laughing watcher gives exactly 1 token to the Joker. A player at 0 tokens is out. The last player with tokens wins.
- Joker passes to the next player in setup order, skipping players who are out, wrapping around.
- Out players stay on the scoreboard, greyed, marked `OUT`.
- Win screen ranking: winner first, then out players with the last one out highest; players who went out in the same round tie and keep setup order.
- Saved games in the old `p1*`/`p2*` format, stored under `ylyo_game_state_v1`, load and continue after the update.
- Touch targets stay ≥44px. Layout must be clean at 360×780 and 412×915.
- No new dependencies. Run tests with `node tests/logic.test.js`.

## Review Focus

1. Several watchers reach 0 in the same round, including all of them at once: game ends right away if one player remains, the Joker wins, and both tie in the ranking. Test in Task 1.
2. Joker rotation when the next player in order is out, including wrap-around from the last index: skips to the next active player. Test in Task 1.
3. Resuming a 3 to 4 player game mid-round (question screen) after an app restart: same watchers, same Joker, same tokens. Test in Task 1.
4. Old 2-player saved game, including one saved on the `question` screen: migrates and resumes with the right Joker. Test in Task 1.
5. "Play Again (Same Names)" after a 4-player game: starts 4 players with the same names and fresh tokens, nobody out. Test in Task 2.

---

### Task 1: Players array, rules engine and save migration

**Files:**
- Modify: `assets/app.js` (state defaults ~L160-175, `loadGameState`/`updateResumeButton` ~L594-620, `updateScoreboard`/`getJokerName`/`getTargetName` ~L668-700, `startNewGame` ~L702, skip logic ~L730-760, `handleAnswer`/`handleNextRound`/`handleGameOver` ~L869-950, `window.__ylyo` ~L1285)
- Test: `tests/logic.test.js`

**Interfaces:**
- Produces:
  - `state.players: Array<{ name: string, tokens: number, skips: number, outRound: number | null }>` (`outRound` = round number the player went out, `null` while in)
  - `state.currentJoker: number` (0-based index into `players`)
  - `state.roundResult: { laughers: number[] }` (indices of watchers who laughed)
  - `startNewGame(names: string[], startingJokerIndex: number, startingTokens?: number): void`. Blank names become `Player N`. Throws on fewer than 2 or more than 4 names.
  - `getActivePlayerIndices(): number[]` (players with `outRound === null`, in setup order)
  - `getWatcherIndices(): number[]` (active players other than the Joker)
  - `handleAnswer(laughers: number[]): void`. Each listed watcher −1, Joker +1 per laugher. A watcher reaching 0 gets `outRound = state.round`. Ignores indices that are not current watchers.
  - `handleNextRound(): void`. Game over if `getActivePlayerIndices().length <= 1`, else Joker = next active index after the current one, wrapping, and `round += 1`.
  - `getFinalRanking(): number[]` (player indices: winner, then by `outRound` descending, ties in setup order)
  - `migrateSavedState(parsed: object): object | null` (old shape → new shape. New shape is returned as is. Unrecognised input → `null`)
  - `state.winner: string` (winner's name, as today)
  - All of the above exported on `window.__ylyo`.

- [ ] **Step 1: Rewrite the existing 2-player tests against the new interface and add the new tests**

Convert every existing test that uses `p1Name`/`p1Tokens`/`currentJoker: 1`/`handleAnswer(true|false)` to `players[i]`, 0-based `currentJoker`, `handleAnswer([1])`/`handleAnswer([])`, and `startNewGame(['Alice', 'Bob'], 0)`. Keep each test's intent and numbers. Add:

```js
test('4 players: every laughing watcher gives 1 token to the Joker', () => {
  ylyo.startNewGame(['A', 'B', 'C', 'D'], 0);
  ylyo.handleAnswer([1, 3]);
  const p = ylyo.getState().players;
  assert.deepStrictEqual(p.map((x) => x.tokens), [5, 2, 3, 2]);
  assert.deepStrictEqual(ylyo.getState().roundResult.laughers, [1, 3]);
});

test('3 players: nobody laughs means no transfer', () => {
  ylyo.startNewGame(['A', 'B', 'C'], 1);
  ylyo.handleAnswer([]);
  assert.deepStrictEqual(ylyo.getState().players.map((x) => x.tokens), [3, 3, 3]);
});

test('handleAnswer ignores the Joker and out players in laughers', () => {
  ylyo.startNewGame(['A', 'B', 'C'], 0);
  ylyo.setState({ players: [
    { name: 'A', tokens: 3, skips: 1, outRound: null },
    { name: 'B', tokens: 0, skips: 1, outRound: 1 },
    { name: 'C', tokens: 3, skips: 1, outRound: null }] });
  ylyo.handleAnswer([0, 1, 2]);
  assert.deepStrictEqual(ylyo.getState().players.map((x) => x.tokens), [4, 0, 2]);
});

test('watcher at 0 is out and Joker rotation skips them, wrapping around', () => {
  ylyo.startNewGame(['A', 'B', 'C', 'D'], 2);
  const s = ylyo.getState();
  s.players[3].tokens = 1;
  ylyo.handleAnswer([3]);          // D out in round 1
  assert.strictEqual(s.players[3].outRound, 1);
  ylyo.handleNextRound();          // next after C (2) is D (out) -> wraps to A (0)
  assert.strictEqual(s.currentJoker, 0);
  assert.deepStrictEqual(ylyo.getWatcherIndices(), [1, 2]);
});

test('all watchers out in one round: game ends, Joker wins, losers tie in ranking', () => {
  ylyo.startNewGame(['A', 'B', 'C'], 1);
  const s = ylyo.getState();
  s.players[0].tokens = 1; s.players[2].tokens = 1;
  ylyo.handleAnswer([0, 2]);
  ylyo.handleNextRound();
  assert.strictEqual(s.screen, 'win');
  assert.strictEqual(s.winner, 'B');
  assert.deepStrictEqual(ylyo.getFinalRanking(), [1, 0, 2]);
});

test('final ranking puts the last player out above earlier ones', () => {
  ylyo.startNewGame(['A', 'B', 'C', 'D'], 0);
  ylyo.setState({ round: 7, players: [
    { name: 'A', tokens: 12, skips: 0, outRound: null },
    { name: 'B', tokens: 0, skips: 0, outRound: 2 },
    { name: 'C', tokens: 0, skips: 0, outRound: 6 },
    { name: 'D', tokens: 0, skips: 0, outRound: 4 }] });
  assert.deepStrictEqual(ylyo.getFinalRanking(), [0, 2, 3, 1]);
});

test('startNewGame rejects fewer than 2 or more than 4 players; blank names default', () => {
  assert.throws(() => ylyo.startNewGame(['A'], 0));
  assert.throws(() => ylyo.startNewGame(['A', 'B', 'C', 'D', 'E'], 0));
  ylyo.startNewGame(['A', '  ', 'C'], 0);
  assert.strictEqual(ylyo.getState().players[1].name, 'Player 2');
});

test('skips are tracked per player in a 3-player game', () => { /* settings.skipsPerPlayer = 1;
  Joker 0 skips once -> players[0].skips === 0 and a second skip is refused;
  players[1].skips and players[2].skips stay 1 */ });

test('old 2-player save on the question screen migrates and resumes', () => {
  localStorage.setItem('ylyo_game_state_v1', JSON.stringify({
    screen: 'question', round: 4, currentJoker: 2,
    p1Name: 'Alice', p2Name: 'Bob', p1Tokens: 2, p2Tokens: 4,
    p1Skips: 0, p2Skips: 1, startingTokens: 3, startingSkips: 1 }));
  // reload app.js as the existing reload test does, then:
  // players -> [{Alice,2,0,null},{Bob,4,1,null}], currentJoker === 1, screen 'question',
  // getWatcherIndices() -> [0]
});

test('3-player game saved on the question screen reloads with the same Joker and watchers', () => {
  /* start ['A','B','C'] Joker 2, one laugh round, switchScreen('question'), reload app.js;
     players/tokens/outRound/currentJoker identical, getWatcherIndices() -> [0, 1] */
});
```

The reload tests reuse the module-cache reload pattern already at `tests/logic.test.js:261`.

- [ ] **Step 2: Run tests and confirm the new and converted ones fail**

Run: `node tests/logic.test.js`
Expected: failures on the converted and new tests (`players` undefined), exit code 1.

- [ ] **Step 3: Implement the interface above in `assets/app.js`**

- `migrateSavedState` maps `p1*`/`p2*` to two players, old `currentJoker` 1|2 to 0|1, old `roundResult.laughed === true` to `laughers: [watcher]`, and sets `outRound` to the current round for any player at 0 tokens. `loadGameState` runs every parsed save through it.
- `getJokerName()` stays. Replace `getTargetName()` with `getWatcherNames(): string[]`.
- In this task, `updateScoreboard`, the result screen and the win screen keep rendering into the existing two-card markup for players 0 and 1, so a 2-player game still works end to end. Task 3 replaces that rendering.
- The existing settings, deck, timer and back-button code does not change.

- [ ] **Step 4: Run tests**

Run: `node tests/logic.test.js`
Expected: `ALL TESTS PASSED! 🎉`

- [ ] **Step 5: Commit**

```bash
git add assets/app.js tests/logic.test.js
git commit -m "Model players as an array and support 2-4 player rules"
```

---

### Task 2: Setup screen, Play Again and Resume card

**Files:**
- Modify: `assets/index.html:56-99` (setup screen)
- Modify: `assets/app.js` (setup wiring around `inputP1`/`pickJokerP1` ~L72-75 and their handlers, Play Again / New Players handlers, `updateResumeButton`)
- Modify: `assets/style.css` (setup styles only)
- Test: `tests/logic.test.js`

**Interfaces:**
- Consumes: `startNewGame(names, startingJokerIndex)`, `state.players` from Task 1.
- Produces: `setPlayerCount(n: 2 | 3 | 4): void` exported on `window.__ylyo`. Setup markup ids: `player-count-2|3|4` (segmented buttons), `input-p1..p4` (name inputs; 3 and 4 hidden when not used), `pick-joker-p1..p4` (pills; hidden when not used).

- [ ] **Step 1: Write the failing tests**

```js
test('setup: choosing 3 players shows 3 name inputs and 3 Joker pills; Start uses them', () => {
  ylyo.setPlayerCount(3);
  // input-p3 and pick-joker-p3 lack 'hidden'; input-p4 and pick-joker-p4 have it
  // set input values to Ann/Ben/Cat, click pick-joker-p3, click btn-start-game
  // -> players names ['Ann','Ben','Cat'], currentJoker === 2
});

test('setup: lowering count from 4 to 2 while Joker pill 4 is selected resets the Joker to player 1', () => {
  // setPlayerCount(4), click pick-joker-p4, setPlayerCount(2)
  // -> pick-joker-p1 has class selected, pick-joker-p4 hidden; Start -> currentJoker === 0
});

test('Play Again after a 4-player game keeps the 4 names with fresh tokens and nobody out', () => {
  // finish a 4-player game, click btn-play-again
  // -> 4 players, same names, tokens === startingTokens, every outRound === null, round 1
});

test('resume button lists every player with tokens and marks out players', () => {
  // 3-player game with B out -> text contains 'A', 'B', 'C', their token counts, and B marked out
  // 2-player game keeps today's text: `Resume: Alice 2 – 4 Bob ↩️`
});
```

The mock DOM's `createMockElement` gives `value` only to `input-p1`/`input-p2`. Extend it to `input-p3`/`input-p4` (`'Player 3'`/`'Player 4'`).

- [ ] **Step 2: Run tests, expect the four new tests to fail**

Run: `node tests/logic.test.js`

- [ ] **Step 3: Implement**

- Player count control: same markup and styling as the Skips per Player segmented control in settings. Default 2. The last-used count and names are remembered between Setup visits for this app session (not persisted).
- Rules summary copy: `😂 Every watcher who laughs gives the Joker 1 token` and `🏆 Lose all your tokens and you're out. Last player standing wins!`. Tagline unchanged.
- Resume card for 3 to 4 players: `Resume: A 3 · B out · C 5 ↩️`. 2 players keep the current format.

- [ ] **Step 4: Run tests**

Run: `node tests/logic.test.js`
Expected: `ALL TESTS PASSED! 🎉`

- [ ] **Step 5: Commit**

```bash
git add assets/index.html assets/app.js assets/style.css tests/logic.test.js
git commit -m "Add 2-4 player selection to setup"
```

---

### Task 3: Gameplay screens for N players

**Files:**
- Modify: `assets/index.html:14-39` (scoreboard), `:102-122` (handoff), `:171-197` (question), `:200-221` (result), `:224-249` (win)
- Modify: `assets/app.js` (`renderTokenCoins`, `updateScoreboard`, handoff/question/result/win rendering)
- Modify: `assets/style.css`
- Test: `tests/logic.test.js`

**Interfaces:**
- Consumes: `state.players`, `state.currentJoker`, `state.roundResult.laughers`, `getWatcherIndices()`, `getFinalRanking()`.
- Produces: scoreboard cards generated into `#scoreboard` with ids `score-p1..pN`. In a 2-player game, the existing ids (`score-name-p1`, `count-p1`, `tokens-p1`, `badge-p1`, …) and today's markup are kept. `#scoreboard` gets class `compact` for 3 to 4 players. Out cards get class `is-out` and an `OUT` badge. Question screen: `#question-multi` with one toggle button per watcher (`laugh-toggle-<index>`, `aria-pressed`) and `#btn-confirm-laughs`. The existing `#btn-answer-yes`/`#btn-answer-no` are used when there is one watcher.
- `renderTokenCoins(container, count, maxCoins)` draws `min(count, maxCoins)` coins, plus a `+N` label when `count > maxCoins`. `maxCoins` is 10 for the 2-player layout and 5 for compact.

- [ ] **Step 1: Write the failing tests**

```js
test('question screen: one watcher uses Yes/No, several watchers use toggles + Confirm', () => {
  // 2 players: finishTimer -> #question-multi hidden, yes/no visible; click btn-answer-yes -> laughers [1]
  // 3 players Joker 0: finishTimer -> #question-multi visible with laugh-toggle-1 and laugh-toggle-2;
  //   click laugh-toggle-2, click btn-confirm-laughs -> laughers [2], players[2].tokens === 2
  // Confirm with nothing toggled -> laughers [], no transfer
});

test('renderTokenCoins caps coins and shows overflow count', () => {
  // count 12, max 5 -> 5 coin children and a '+7' label; count 3, max 5 -> 3 coins, no label
});

test('win screen lists every player in ranking order with final tokens', () => {
  // 4-player game ending with ranking [0, 2, 3, 1] -> final-score box children in that order,
  // each showing name and `${tokens} 🪙`; winner card has class winner, others loser
});

test('result screen names every laugher and who went out this round', () => {
  // 4 players, laughers [1,3], player 3 had 1 token -> result text names B and D, Joker +2, and D is out
});
```

Expose `renderTokenCoins` on `window.__ylyo` for the second test. The mock `appendChild` is a no-op today. Make it record children so the coin count can be checked.

- [ ] **Step 2: Run tests, expect the new tests to fail**

Run: `node tests/logic.test.js`

- [ ] **Step 3: Implement**

- Handoff: `Don't let <names> see the screen.` Names are joined as `A`, `A and B`, `A, B and C`.
- Question, several watchers: title `Who laughed?`, subtitle `Tap everyone who cracked, then confirm.`, toggles at least 56px tall in the Yes button's colours when pressed, Confirm button in `bottom-actions`.
- Result: the headline stays `THEY LAUGHED!`/`POKER FACE!`. With several laughers, show one `-1 🪙` row per laugher and the Joker's `+N 🪙`. Add a line `<name> is out!` per player who went out this round.
- Win: `<winner> WINS!`. The subtitle is `Last one standing!` for 3 to 4 players and the current copy for 2. The final-score box lists players in `getFinalRanking()` order. 2 players keep the current `vs` layout.
- Compact scoreboard: pick a 2×2 grid or a single row by what renders without truncating a 16-character name or overlapping at 360px wide. Joker card highlighted as today, out cards greyed at reduced opacity.

- [ ] **Step 4: Run tests**

Run: `node tests/logic.test.js`
Expected: `ALL TESTS PASSED! 🎉`

- [ ] **Step 5: Commit**

```bash
git add assets/index.html assets/app.js assets/style.css tests/logic.test.js
git commit -m "Render scoreboard, question, result and win screens for 2-4 players"
```

---

### Task 4: Layout checks, screenshots and README

**Files:**
- Modify: `tests/verify_layout.js`, `tests/capture_screenshots.js`
- Modify: `README.md`

- [ ] **Step 1: Extend the layout and screenshot scripts**

`tests/capture_screenshots.js`: add 3- and 4-player shots of setup, handoff, question (multi), result (two laughers plus one out) and win, with one player out on the scoreboard. Use 16-character names (e.g. `Bartholomew-Jane`) in the 4-player run. `tests/verify_layout.js`: for a 4-player game at 360×780 and 412×915, assert that no scoreboard card overflows the viewport or overlaps another, that no name is clipped (`scrollWidth <= clientWidth` or an ellipsis is applied), and that every laugh toggle and button is ≥44px tall.

- [ ] **Step 2: Run them**

Run: `node tests/verify_layout.js` then `node tests/capture_screenshots.js /tmp/claude-1000/s/303354367695/scratchpad/shots`
Expected: layout script exits 0. Every screenshot is opened and inspected, and anything that looks off is fixed in `assets/style.css` before moving on.

- [ ] **Step 3: Update `README.md`**

Change "2-player" to "2–4 player" and rewrite Game Rules steps 2, 5 and 6 to match the spec (selector, "Who laughed?", out players, rotation, last one standing). Keep the rest.

- [ ] **Step 4: Full verification**

Run: `node tests/logic.test.js && node tests/verify_layout.js && nix develop -c ./build.sh`
Expected: all pass and `build/youlaughyouareout.apk` is produced.

- [ ] **Step 5: Commit**

```bash
git add tests/verify_layout.js tests/capture_screenshots.js README.md assets/style.css
git commit -m "Verify 2-4 player layouts and document the new rules"
```
