// tests/logic.test.js
// Unit & Integration tests for You Laugh You're Out party game logic

const assert = require('assert');
const path = require('path');

// Setup minimal DOM & Web APIs in Node environment
const localStorageStore = {};
global.localStorage = {
  getItem: (key) => (Object.prototype.hasOwnProperty.call(localStorageStore, key) ? localStorageStore[key] : null),
  setItem: (key, val) => { localStorageStore[key] = String(val); },
  removeItem: (key) => { delete localStorageStore[key]; },
  clear: () => { Object.keys(localStorageStore).forEach((k) => delete localStorageStore[k]); },
};

function createMockElement(id = '') {
  const classListSet = new Set();
  if (id === 'modal-quit' || id === 'btn-resume-game' || id === 'category-hint' || id === 'reset-deck-feedback' || id === 'transfer-anim' || id === 'scoreboard') {
    classListSet.add('hidden');
  }
  const listeners = {};
  const attrs = {};
  let innerHTMLValue = '';
  const children = [];
  return {
    id,
    className: '',
    children,
    get innerHTML() { return innerHTMLValue; },
    set innerHTML(v) { innerHTMLValue = v; children.length = 0; },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
    textContent: '',
    value: id === 'input-p1' ? 'Player 1' : id === 'input-p2' ? 'Player 2' : id === 'input-p3' ? 'Player 3' : id === 'input-p4' ? 'Player 4' : '',
    checked: true,
    disabled: false,
    min: '',
    max: '',
    step: '',
    style: {},
    classList: {
      add: (...cls) => cls.forEach((c) => classListSet.add(c)),
      remove: (...cls) => cls.forEach((c) => classListSet.delete(c)),
      contains: (c) => classListSet.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !classListSet.has(c) : !!force;
        if (on) classListSet.add(c); else classListSet.delete(c);
        return on;
      },
    },
    addEventListener: (event, handler) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(handler);
    },
    click: function () {
      if (listeners['click']) listeners['click'].forEach((h) => h({ target: this }));
    },
    dispatchEvent: function (ev) {
      if (listeners[ev.type]) listeners[ev.type].forEach((h) => h({ target: this, ...ev }));
    },
    appendChild: (child) => { children.push(child); return child; },
    parentElement: null,
  };
}

const elementCache = {};
global.document = {
  getElementById: (id) => {
    if (!elementCache[id]) {
      elementCache[id] = createMockElement(id);
    }
    return elementCache[id];
  },
  createElement: (tag) => createMockElement(tag),
};

global.window = global;
global.navigator = { vibrate: () => {} };

// Load dares.js
require(path.join(__dirname, '../assets/dares.js'));

// Load app.js
require(path.join(__dirname, '../assets/app.js'));

const ylyo = window.__ylyo;
assert(ylyo, 'window.__ylyo must be defined by app.js');

let passedTests = 0;
let totalTests = 0;

function test(description, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  ✓ ${description}`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ ${description}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('--- Running You Laugh You\'re Out Logic Tests ---');

// 1. Dares Source Verification
test('dares.js loads valid dares with unique IDs', () => {
  assert(Array.isArray(window.DARES_DATA), 'DARES_DATA must be an array');
  assert.ok(window.DARES_DATA.length >= 100, 'Must contain at least 100 dares');
  
  const idSet = new Set();
  window.DARES_DATA.forEach((dare) => {
    assert(dare.id, 'Dare must have an id');
    assert(!idSet.has(dare.id), `Duplicate dare id found: ${dare.id}`);
    idSet.add(dare.id);
    assert(typeof dare.category === 'string' && dare.category.length > 0, 'Dare must have category');
    assert(typeof dare.text === 'string' && dare.text.trim().length > 5, 'Dare must have non-empty text');
  });
});

// 2. Deck Shuffle & Non-Repetition
test('deck draws every dare without repeating until exhausted', () => {
  localStorage.clear();
  const drawnDares = [];
  
  for (let i = 0; i < window.DARES_DATA.length; i++) {
    ylyo.showDare();
    const currentDare = ylyo.getState().currentDare;
    assert(currentDare, 'currentDare must be populated');
    drawnDares.push(currentDare.id);
  }
  
  const uniqueDrawn = new Set(drawnDares);
  assert.strictEqual(uniqueDrawn.size, window.DARES_DATA.length, 'All draws in a cycle must be unique');
  
  // The 151st draw reshuffles and draws again
  ylyo.showDare();
  const dare151 = ylyo.getState().currentDare;
  assert(dare151, 'Reshuffled deck must provide a dare');
});

// 3. Deck Persistence in LocalStorage
test('deck state persists to and reloads from localStorage', () => {
  localStorage.clear();
  const deck1 = ylyo.getDeck();
  assert(Array.isArray(deck1), 'Deck must be an array');
  assert.strictEqual(deck1.length, window.DARES_DATA.length, 'Initial deck holds every dare');
  
  const storedStr = localStorage.getItem('ylyo_deck_v1');
  assert(storedStr, 'Deck must be saved to localStorage with key ylyo_deck_v1');
  const stored = JSON.parse(storedStr);
  assert.strictEqual(stored.length, window.DARES_DATA.length, 'Stored deck length must match');
});

// 4. Game Initialization
test('startNewGame initializes players, 3 tokens each (default), round 1, and handoff screen', () => {
  localStorage.clear();
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  const state = ylyo.getState();
  
  assert.deepStrictEqual(state.players.map((p) => p.name), ['Alice', 'Bob']);
  assert.deepStrictEqual(state.players.map((p) => p.tokens), [3, 3]);
  assert.strictEqual(state.currentJoker, 0);
  assert.strictEqual(state.round, 1);
  assert.strictEqual(state.screen, 'handoff');
});

// 5. Token Transfer on Laugh
test('when target laughs, Joker steals 1 token from target', () => {
  ylyo.startNewGame(['Alice', 'Bob'], 0); // Alice is Joker, Bob is Target
  
  ylyo.handleAnswer([1]); // Bob laughed
  const state = ylyo.getState();
  
  assert.strictEqual(state.players[0].tokens, 4, 'Alice (Joker) should gain 1 token (3 -> 4)');
  assert.strictEqual(state.players[1].tokens, 2, 'Bob (Target) should lose 1 token (3 -> 2)');
  assert.strictEqual(state.screen, 'result');
  assert.deepStrictEqual(state.roundResult.laughers, [1]);
});

// 6. Straight Face (No Token Transfer)
test('when target keeps a straight face, no tokens are exchanged', () => {
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  
  ylyo.handleAnswer([]); // Bob did NOT laugh
  const state = ylyo.getState();
  
  assert.strictEqual(state.players[0].tokens, 3, 'Alice tokens remain unchanged');
  assert.strictEqual(state.players[1].tokens, 3, 'Bob tokens remain unchanged');
  assert.strictEqual(state.screen, 'result');
  assert.deepStrictEqual(state.roundResult.laughers, []);
});

// 7. Role Swap (Joker Swap) between rounds
test('handleNextRound swaps Joker and advances round when game continues', () => {
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  ylyo.handleAnswer([]); // result screen
  
  ylyo.handleNextRound();
  let state = ylyo.getState();
  
  assert.strictEqual(state.currentJoker, 1, 'Joker should swap from 0 (Alice) to 1 (Bob)');
  assert.strictEqual(state.round, 2, 'Round should advance to 2');
  assert.strictEqual(state.screen, 'handoff');
  
  // Target is now Alice; if Alice laughs, Bob steals 1 token
  ylyo.handleAnswer([0]);
  state = ylyo.getState();
  assert.strictEqual(state.players[1].tokens, 4, 'Bob (Joker) should have 4 tokens (3 -> 4)');
  assert.strictEqual(state.players[0].tokens, 2, 'Alice (Target) should have 2 tokens (3 -> 2)');
  
  ylyo.handleNextRound();
  state = ylyo.getState();
  assert.strictEqual(state.currentJoker, 0, 'Joker should swap back to 0');
  assert.strictEqual(state.round, 3, 'Round should advance to 3');
});

// 8. Game End Condition
test('game ends when a player reaches 0 tokens and announces correct winner', () => {
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  // Set tokens to 9 vs 1
  ylyo.getState().players[0].tokens = 9;
  ylyo.getState().players[1].tokens = 1;
  ylyo.setState({ currentJoker: 0 });
  
  // Bob laughs -> Alice takes Bob's last token (10 vs 0)
  ylyo.handleAnswer([1]);
  let state = ylyo.getState();
  assert.strictEqual(state.players[0].tokens, 10);
  assert.strictEqual(state.players[1].tokens, 0);
  
  ylyo.handleNextRound();
  state = ylyo.getState();
  assert.strictEqual(state.screen, 'win', 'Screen should transition to win');
  assert.strictEqual(state.winner, 'Alice', 'Winner should be Alice');
  assert.strictEqual(localStorage.getItem('ylyo_game_state_v1'), null, 'Completed game state must be cleared from storage');
});

// 9. Game State Persistence across Sessions
test('in-progress game state saves to and reloads from localStorage', () => {
  localStorage.clear();
  ylyo.startNewGame(['Charlie', 'Dana'], 1);
  ylyo.getState().players[0].tokens = 7;
  ylyo.getState().players[1].tokens = 3;
  ylyo.setState({ round: 4, screen: 'handoff' });
  
  const savedStateStr = localStorage.getItem('ylyo_game_state_v1');
  assert(savedStateStr, 'Active game must be saved to localStorage');
  const savedState = JSON.parse(savedStateStr);
  
  assert.deepStrictEqual(savedState.players.map((p) => p.name), ['Charlie', 'Dana']);
  assert.deepStrictEqual(savedState.players.map((p) => p.tokens), [7, 3]);
  assert.strictEqual(savedState.currentJoker, 1);
  assert.strictEqual(savedState.round, 4);
});

// 10. Resume Bug: Setup screen at launch must not wipe saved game across multiple reloads
test('saved game survives load, reload, reload and timer resumes to dare screen', () => {
  localStorage.clear();
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  ylyo.showDare();
  const dare = ylyo.getState().currentDare;
  assert(dare, 'Dare should be drawn');
  
  // Joker starts timer, game is mid-turn
  ylyo.startTimer();
  assert.strictEqual(ylyo.getState().screen, 'timer');
  const savedMidGame = localStorage.getItem('ylyo_game_state_v1');
  assert(savedMidGame, 'Mid-game state must be saved in localStorage');

  // Simulate cold app launch 1: re-initialize app (like Android process restart)
  // In the real app, app.js executes from scratch on load
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  
  // After cold launch 1, the setup screen is shown, but saved game MUST still exist
  const savedAfterLaunch1 = localStorage.getItem('ylyo_game_state_v1');
  assert(savedAfterLaunch1, 'Saved game must NOT be wiped when setup screen is shown on launch (reload 1)');
  assert(!document.getElementById('btn-resume-game').classList.contains('hidden'), 'Resume button must be visible');

  // Simulate cold app launch 2 (another reload without clicking resume yet)
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  
  const savedAfterLaunch2 = localStorage.getItem('ylyo_game_state_v1');
  assert(savedAfterLaunch2, 'Saved game must NOT be wiped after second reload');
  assert(!document.getElementById('btn-resume-game').classList.contains('hidden'), 'Resume button must still be visible');

  // Now resume the game
  const freshYlyo = window.__ylyo;
  freshYlyo.resumeGame();
  const resumedState = freshYlyo.getState();

  // Resuming while countdown was running must land on dare screen with "Start 30s", not restart timer
  assert.strictEqual(resumedState.screen, 'dare', 'Resuming from timer screen must land on dare screen');
  assert.strictEqual(resumedState.currentDare.id, dare.id, 'Resumed dare must be the same dare');
});

// 11. Token Choice 3 / 5
test('token choice initializes 3 (default) or 5 tokens each and ends at 0', () => {
  localStorage.clear();
  // Default tokens should be 3
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  assert.deepStrictEqual(ylyo.getState().players.map((p) => p.tokens), [3, 3], 'Default tokens should be 3');

  // Can choose 5 tokens
  ylyo.startNewGame(['Alice', 'Bob'], 0, 5);
  assert.deepStrictEqual(ylyo.getState().players.map((p) => p.tokens), [5, 5], 'Explicit 5 tokens');

  // Game with 3 tokens ends properly when a player loses 3 tokens
  ylyo.startNewGame(['Alice', 'Bob'], 0, 3);
  ylyo.getState().players[0].tokens = 5;
  ylyo.getState().players[1].tokens = 1;
  ylyo.setState({ currentJoker: 0 });
  ylyo.handleAnswer([1]); // Alice takes Bob's last token -> Bob hits 0
  assert.strictEqual(ylyo.getState().players[1].tokens, 0);
  ylyo.handleNextRound();
  assert.strictEqual(ylyo.getState().screen, 'win');
  assert.strictEqual(ylyo.getState().winner, 'Alice');
});

// 12. Reroll: Once per player per game
test('reroll/skip dare works once per player per game, discards dare, and persists', () => {
  localStorage.clear();
  ylyo.startNewGame(['Alice', 'Bob'], 0); // Alice is Joker (P1)
  ylyo.showDare();
  
  const initialDare = ylyo.getState().currentDare;
  assert(initialDare, 'Initial dare must be set');
  assert.strictEqual(ylyo.getState().players[0].skips, 1, 'P1 should start with 1 skip');
  assert.strictEqual(ylyo.getState().players[1].skips, 1, 'P2 should start with 1 skip');
  
  const skipBtn = document.getElementById('btn-skip-dare');
  assert.strictEqual(skipBtn.disabled, false, 'Skip button should be enabled');
  assert.strictEqual(skipBtn.textContent, 'Skip this dare (1 left)');

  // Alice uses her skip
  ylyo.skipDare();
  const skippedDare = ylyo.getState().currentDare;
  assert.notStrictEqual(skippedDare.id, initialDare.id, 'New dare must be drawn');
  assert.strictEqual(ylyo.getState().players[0].skips, 0, 'P1 should now have 0 skips');
  assert.strictEqual(skipBtn.disabled, true, 'Skip button must be disabled after use');
  assert.strictEqual(skipBtn.textContent, 'Skip used (0 left)');

  // Second skip attempt should do nothing
  ylyo.skipDare();
  assert.strictEqual(ylyo.getState().currentDare.id, skippedDare.id, 'Dare should not change on second skip');

  // Advance to next round: Bob becomes Joker (P2)
  ylyo.handleAnswer([]);
  ylyo.handleNextRound();
  assert.strictEqual(ylyo.getState().currentJoker, 1, 'Bob should now be Joker');
  ylyo.showDare();

  // Bob has NOT used his skip yet
  assert.strictEqual(skipBtn.disabled, false, 'Bob should still have his skip enabled');
  assert.strictEqual(skipBtn.textContent, 'Skip this dare (1 left)');
  assert.strictEqual(ylyo.getState().players[1].skips, 1);

  // Bob uses his skip
  const bobDare1 = ylyo.getState().currentDare;
  ylyo.skipDare();
  const bobDare2 = ylyo.getState().currentDare;
  assert.notStrictEqual(bobDare2.id, bobDare1.id, 'Bob gets a new dare after skipping');
  assert.strictEqual(ylyo.getState().players[1].skips, 0);
  assert.strictEqual(skipBtn.disabled, true);

  // Advance to round 3: Alice becomes Joker again
  ylyo.handleAnswer([]);
  ylyo.handleNextRound();
  assert.strictEqual(ylyo.getState().currentJoker, 0, 'Alice is Joker again');
  ylyo.showDare();
  // Alice already used her skip in round 1, so button must be disabled
  assert.strictEqual(skipBtn.disabled, true, 'Alice should have skip disabled in later round');
  assert.strictEqual(skipBtn.textContent, 'Skip used (0 left)');
});

// 13. Deck Migration: Unknown IDs dropped and new IDs added
test('deck loading drops unknown IDs and adds new ones from source', () => {
  localStorage.clear();
  // Simulate an old deck in localStorage that contains obsolete IDs and one valid ID
  const oldDeck = [
    { id: 9991, category: "Obsolete", text: "Old dare 1" },
    { id: 9992, category: "Obsolete", text: "Old dare 2" },
    { id: 1, category: "Movement", text: "Keep dare" }
  ];
  localStorage.setItem('ylyo_deck_v1', JSON.stringify(oldDeck));

  const migrated = ylyo.getDeck();
  assert(Array.isArray(migrated), 'Migrated deck must be an array');
  assert.strictEqual(migrated.length, window.DARES_DATA.length, 'Migrated deck must contain every current dare');
  
  // None of the obsolete IDs should be present
  const hasOld1 = migrated.some(d => d.id === 9991);
  const hasOld2 = migrated.some(d => d.id === 9992);
  assert(!hasOld1, 'Obsolete ID 9991 must be dropped');
  assert(!hasOld2, 'Obsolete ID 9992 must be dropped');

  // ID 1 and all other valid IDs must be present
  const validIds = new Set(window.DARES_DATA.map(d => d.id));
  migrated.forEach(d => {
    assert(validIds.has(d.id), `Deck must only contain valid IDs from DARES_DATA, found: ${d.id}`);
  });
});

// 14. Straight-face result screen hides transfer animation
test('straight-face result hides transfer animation and laugh result shows it', () => {
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  
  // When straight face: no tokens move, transfer animation hidden
  ylyo.handleAnswer([]);
  const transferAnim = document.getElementById('transfer-anim');
  assert(transferAnim.classList.contains('hidden'), 'transfer-anim must have hidden class on straight face');

  // When laughed: token transferred, transfer animation shown
  ylyo.handleAnswer([1]);
  assert(!transferAnim.classList.contains('hidden'), 'transfer-anim must not have hidden class when laughed');
});

// 15. Settings Defaults
test('settings defaults', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;
  
  const settings = app.getSettings();
  assert(settings, 'Settings must exist');
  assert.strictEqual(settings.timerDuration, 30, 'Default timer duration should be 30');
  assert.strictEqual(settings.startingTokens, 3, 'Default starting tokens should be 3');
  assert.strictEqual(settings.vibration, true, 'Default vibration should be true');
  assert.strictEqual(settings.sound, true, 'Default sound should be true');
  assert.strictEqual(settings.skipsPerPlayer, 1, 'Default skipsPerPlayer should be 1');
  
  const categories = ['Movement', 'Animals', 'Interaction', 'Vocal', 'Scenarios', 'Facial'];
  categories.forEach((cat) => {
    assert.strictEqual(settings.categories[cat], true, `Category ${cat} should default to true`);
  });
});

// 16. Settings Persist Across Reloads
test('settings persist across reloads', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  let app = window.__ylyo;

  app.updateSettings({
    timerDuration: 60,
    startingTokens: 5,
    vibration: false,
    sound: false,
    skipsPerPlayer: 2,
    categories: {
      Vocal: false,
      Movement: true,
      Animals: true,
      Interaction: true,
      Scenarios: true,
      Facial: true,
    },
  });

  const storedStr = localStorage.getItem('ylyo_settings_v1');
  assert(storedStr, 'Settings must be stored under ylyo_settings_v1');
  const stored = JSON.parse(storedStr);
  assert.strictEqual(stored.timerDuration, 60);
  assert.strictEqual(stored.startingTokens, 5);
  assert.strictEqual(stored.vibration, false);
  assert.strictEqual(stored.sound, false);
  assert.strictEqual(stored.skipsPerPlayer, 2);
  assert.strictEqual(stored.categories.Vocal, false);

  // Cold reload
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  app = window.__ylyo;

  const loaded = app.getSettings();
  assert.strictEqual(loaded.timerDuration, 60);
  assert.strictEqual(loaded.startingTokens, 5);
  assert.strictEqual(loaded.vibration, false);
  assert.strictEqual(loaded.sound, false);
  assert.strictEqual(loaded.skipsPerPlayer, 2);
  assert.strictEqual(loaded.categories.Vocal, false);
});

// 17. Timer Value is Used by the Countdown
test('timer value is used by the countdown', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;

  app.updateSettings({ timerDuration: 90 }); // 1:30
  app.startNewGame(['Alice', 'Bob'], 0);
  app.showDare();

  // Button and goal text
  const startBtn = document.getElementById('btn-start-timer');
  assert(startBtn.textContent.includes('1:30'), `Start button should show 1:30, was: ${startBtn.textContent}`);

  const goalText = document.getElementById('dare-timer-goal');
  if (goalText) {
    assert(goalText.textContent.includes('1:30') || goalText.textContent.includes('90'), 'Goal text must use timer duration');
  }

  app.startTimer();
  const state = app.getState();
  assert.strictEqual(state.timerRemaining, 90, 'Timer should initialize to 90 seconds');
  const timerSecElem = document.getElementById('timer-seconds');
  assert(timerSecElem.textContent.includes('1:30') || timerSecElem.textContent.includes('90'), 'Timer display should reflect 90s');
});

// 18. Token Setting Applies to a New Game
test('token setting applies to a new game', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;

  app.updateSettings({ startingTokens: 6 });
  app.startNewGame(['Alice', 'Bob'], 0);

  const state = app.getState();
  assert.strictEqual(state.startingTokens, 6);
  assert.deepStrictEqual(state.players.map((p) => p.tokens), [6, 6]);

  const ruleElem = document.getElementById('rule-token-count');
  if (ruleElem) {
    assert(ruleElem.textContent.includes('6'), 'Rule summary must reflect 6 tokens');
  }
});

// 19. Category Filter (Deck Only Yields Enabled Categories, Last Cannot be Disabled)
test('category filter (the deck only yields enabled categories, the last category cannot be disabled)', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;

  // Try to disable all categories
  const categories = ['Movement', 'Animals', 'Interaction', 'Vocal', 'Scenarios', 'Facial'];
  const allDisabled = {};
  categories.forEach((c) => { allDisabled[c] = false; });
  
  app.updateSettings({ categories: allDisabled });
  const activeCatsAfterAllOff = categories.filter((c) => app.getSettings().categories[c]);
  assert(activeCatsAfterAllOff.length >= 1, 'At least one category must stay enabled when all disabled');

  // Now enable strictly ONLY Animals
  const onlyAnimals = {};
  categories.forEach((c) => { onlyAnimals[c] = c === 'Animals'; });
  app.updateSettings({ categories: onlyAnimals });

  // Verify attempt to disable the last category (Animals) fails
  app.updateSettings({ categories: { ...onlyAnimals, Animals: false } });
  assert.strictEqual(app.getSettings().categories.Animals, true, 'Last enabled category cannot be disabled');

  // Verify all drawn dares are from Animals category, even across reshuffle (>25 draws)
  app.startNewGame(['Alice', 'Bob'], 0);
  for (let i = 0; i < 30; i++) {
    app.showDare();
    const dare = app.getState().currentDare;
    assert.strictEqual(dare.category, 'Animals', `Drawn dare must be Animals, got: ${dare.category} on draw ${i + 1}`);
  }
});

// 20. Skips Setting 0-3
test('skips setting 0–3', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  let app = window.__ylyo;

  // 0 skips
  app.updateSettings({ skipsPerPlayer: 0 });
  app.startNewGame(['Alice', 'Bob'], 0);
  assert.deepStrictEqual(app.getState().players.map((p) => p.skips), [0, 0]);
  app.showDare();
  const skipBtn = document.getElementById('btn-skip-dare');
  assert(skipBtn.classList.contains('hidden'), 'Skip button must be hidden when skips is 0');

  // 2 skips
  app.updateSettings({ skipsPerPlayer: 2 });
  app.startNewGame(['Alice', 'Bob'], 0);
  assert.deepStrictEqual(app.getState().players.map((p) => p.skips), [2, 2]);
  app.showDare();
  assert(!skipBtn.classList.contains('hidden'), 'Skip button must be visible when skips is 2');
  assert.strictEqual(skipBtn.disabled, false);
  assert(skipBtn.textContent.includes('2 left'));

  // First skip
  const dare1 = app.getState().currentDare;
  app.skipDare();
  const dare2 = app.getState().currentDare;
  assert.notStrictEqual(dare2.id, dare1.id);
  assert.strictEqual(app.getState().players[0].skips, 1);
  assert.strictEqual(skipBtn.disabled, false);
  assert(skipBtn.textContent.includes('1 left'));

  // Second skip
  app.skipDare();
  const dare3 = app.getState().currentDare;
  assert.notStrictEqual(dare3.id, dare2.id);
  assert.strictEqual(app.getState().players[0].skips, 0);
  assert.strictEqual(skipBtn.disabled, true);
  assert(skipBtn.textContent.includes('0 left'));

  // Third skip attempt does nothing
  app.skipDare();
  assert.strictEqual(app.getState().currentDare.id, dare3.id);
});

// 21. Home Screen Resume Button Shows Score and Resumes Game
test('home screen resume button shows score and resumes game', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  let app = window.__ylyo;

  app.startNewGame(['Ana', 'Ben'], 0);
  app.getState().players[1].tokens = 2;
  app.setState({ round: 2 });

  // Cold launch
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  app = window.__ylyo;

  assert.strictEqual(app.getState().screen, 'home', 'Launch screen should be home');
  const resumeBtn = document.getElementById('btn-resume-game');
  assert(!resumeBtn.classList.contains('hidden'), 'Resume button must be visible on home screen');
  const resumeText = resumeBtn.innerHTML.replace(/<[^>]*>/g, '');
  assert(resumeText.includes('Ana 3') && resumeText.includes('2 Ben'), `Resume button must show score, got: ${resumeText}`);
  assert(resumeBtn.innerHTML.includes('<span class="resume-entry">'), 'Each name and score pair sits in one unbreakable entry');

  app.resumeGame();
  assert.strictEqual(app.getState().screen, 'handoff');
});

// 22. Android Back Button Navigation
test('android back button navigation', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;

  // On home screen: returns false (exits app)
  app.switchScreen('home');
  assert.strictEqual(window.onAndroidBack(), false, 'Back from home screen should exit app (return false)');

  // On setup screen: goes to home screen
  app.switchScreen('setup');
  assert.strictEqual(window.onAndroidBack(), true, 'Back from setup should return true');
  assert.strictEqual(app.getState().screen, 'home', 'Back from setup should return to home screen');

  // On settings screen (opened from setup): goes back to setup screen
  app.openSettings('setup');
  assert.strictEqual(app.getState().screen, 'settings');
  assert.strictEqual(window.onAndroidBack(), true, 'Back from settings should return true');
  assert.strictEqual(app.getState().screen, 'setup', 'Back from settings should return to setup');

  // Mid-game: opens modal quit dialog
  app.startNewGame(['Alice', 'Bob'], 0);
  assert.strictEqual(app.getState().screen, 'handoff');
  const modalQuit = document.getElementById('modal-quit');
  assert(modalQuit.classList.contains('hidden'));
  assert.strictEqual(window.onAndroidBack(), true);
  assert(!modalQuit.classList.contains('hidden'), 'Mid-game back should show modal quit');
});

// ---- 2-4 player tests ----
function freshApp() {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  return window.__ylyo;
}

test('4 players: every laughing watcher gives 1 token to the Joker', () => {
  const ylyo = freshApp();
  ylyo.startNewGame(['A', 'B', 'C', 'D'], 0);
  ylyo.handleAnswer([1, 3]);
  const p = ylyo.getState().players;
  assert.deepStrictEqual(p.map((x) => x.tokens), [5, 2, 3, 2]);
  assert.deepStrictEqual(ylyo.getState().roundResult.laughers, [1, 3]);
});

test('3 players: nobody laughs means no transfer', () => {
  const ylyo = freshApp();
  ylyo.startNewGame(['A', 'B', 'C'], 1);
  ylyo.handleAnswer([]);
  assert.deepStrictEqual(ylyo.getState().players.map((x) => x.tokens), [3, 3, 3]);
});

test('handleAnswer ignores the Joker and out players in laughers', () => {
  const ylyo = freshApp();
  ylyo.startNewGame(['A', 'B', 'C'], 0);
  ylyo.setState({ players: [
    { name: 'A', tokens: 3, skips: 1, outRound: null },
    { name: 'B', tokens: 0, skips: 1, outRound: 1 },
    { name: 'C', tokens: 3, skips: 1, outRound: null }] });
  ylyo.handleAnswer([0, 1, 2]);
  assert.deepStrictEqual(ylyo.getState().players.map((x) => x.tokens), [4, 0, 2]);
  assert.deepStrictEqual(ylyo.getState().roundResult.laughers, [2]);
});

test('watcher at 0 is out and Joker rotation skips them, wrapping around', () => {
  const ylyo = freshApp();
  ylyo.startNewGame(['A', 'B', 'C', 'D'], 2);
  const s = ylyo.getState();
  s.players[3].tokens = 1;
  ylyo.handleAnswer([3]);          // D out in round 1
  assert.strictEqual(s.players[3].outRound, 1);
  ylyo.handleNextRound();          // next after C (2) is D (out) -> wraps to A (0)
  assert.strictEqual(s.currentJoker, 0);
  assert.deepStrictEqual(ylyo.getWatcherIndices(), [1, 2]);
  assert.deepStrictEqual(ylyo.getActivePlayerIndices(), [0, 1, 2]);
});

test('all watchers out in one round: game ends, Joker wins, losers tie in ranking', () => {
  const ylyo = freshApp();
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
  const ylyo = freshApp();
  ylyo.startNewGame(['A', 'B', 'C', 'D'], 0);
  ylyo.setState({ round: 7, players: [
    { name: 'A', tokens: 12, skips: 0, outRound: null },
    { name: 'B', tokens: 0, skips: 0, outRound: 2 },
    { name: 'C', tokens: 0, skips: 0, outRound: 6 },
    { name: 'D', tokens: 0, skips: 0, outRound: 4 }] });
  assert.deepStrictEqual(ylyo.getFinalRanking(), [0, 2, 3, 1]);
});

test('startNewGame rejects fewer than 2 or more than 4 players; blank names default', () => {
  const ylyo = freshApp();
  assert.throws(() => ylyo.startNewGame(['A'], 0));
  assert.throws(() => ylyo.startNewGame(['A', 'B', 'C', 'D', 'E'], 0));
  ylyo.startNewGame(['A', '  ', 'C'], 0);
  assert.strictEqual(ylyo.getState().players[1].name, 'Player 2');
});

test('skips are tracked per player in a 3-player game', () => {
  const ylyo = freshApp();
  ylyo.startNewGame(['A', 'B', 'C'], 0);
  ylyo.showDare();
  ylyo.skipDare();
  const dare = ylyo.getState().currentDare;
  ylyo.skipDare(); // refused
  assert.strictEqual(ylyo.getState().currentDare.id, dare.id);
  assert.deepStrictEqual(ylyo.getState().players.map((p) => p.skips), [0, 1, 1]);
});

test('old 2-player save on the question screen migrates and resumes', () => {
  localStorage.clear();
  localStorage.setItem('ylyo_game_state_v1', JSON.stringify({
    screen: 'question', round: 4, currentJoker: 2,
    p1Name: 'Alice', p2Name: 'Bob', p1Tokens: 2, p2Tokens: 4,
    p1Skips: 0, p2Skips: 1, startingTokens: 3, startingSkips: 1,
    roundResult: { laughed: true } }));
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;
  app.resumeGame();
  const s = app.getState();
  assert.strictEqual(s.roundResult, null);
  assert.deepStrictEqual(s.players, [
    { name: 'Alice', tokens: 2, skips: 0, outRound: null },
    { name: 'Bob', tokens: 4, skips: 1, outRound: null }]);
  assert.strictEqual(s.currentJoker, 1);
  assert.strictEqual(s.screen, 'question');
  assert.deepStrictEqual(app.getWatcherIndices(), [0]);
});

test('migrateSavedState converts old results and passes new or bad input', () => {
  const app = freshApp();
  const m = app.migrateSavedState({ screen: 'result', round: 3, currentJoker: 1,
    p1Name: 'A', p2Name: 'B', p1Tokens: 4, p2Tokens: 0, p1Skips: 1, p2Skips: 1,
    roundResult: { laughed: true } });
  assert.deepStrictEqual(m.roundResult, { laughers: [1] });
  assert.strictEqual(m.players[1].outRound, 3);
  assert.strictEqual(m.players[0].outRound, null);
  const fresh = { players: [{ name: 'A', tokens: 1, skips: 0, outRound: null }], currentJoker: 0 };
  assert.strictEqual(app.migrateSavedState(fresh), fresh);
  assert.strictEqual(app.migrateSavedState({ foo: 1 }), null);
  assert.strictEqual(app.migrateSavedState(null), null);
});

test('startNewGame falls back to Joker 0 for a non-integer index', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C'], 1.5);
  assert.strictEqual(app.getState().currentJoker, 0);
});

test('handleNextRound clears roundResult', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C'], 0);
  app.handleAnswer([1]);
  app.handleNextRound();
  assert.strictEqual(app.getState().roundResult, null);
});

test('3-player game saved on the question screen reloads with the same Joker and watchers', () => {
  const app0 = freshApp();
  app0.startNewGame(['A', 'B', 'C'], 2);
  app0.handleAnswer([0]);
  app0.switchScreen('question');
  const before = JSON.parse(JSON.stringify(app0.getState().players));
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;
  app.resumeGame();
  const s = app.getState();
  assert.deepStrictEqual(s.players, before);
  assert.strictEqual(s.currentJoker, 2);
  assert.strictEqual(s.screen, 'question');
  assert.deepStrictEqual(app.getWatcherIndices(), [0, 1]);
});

function el(id) { return document.getElementById(id); }

test('setup: choosing 3 players shows 3 name inputs and 3 Joker pills; Start uses them', () => {
  const app = freshApp();
  app.setPlayerCount(3);
  assert(!el('group-p3').classList.contains('hidden'));
  assert(!el('pick-joker-p3').classList.contains('hidden'));
  assert(el('group-p4').classList.contains('hidden'));
  assert(el('pick-joker-p4').classList.contains('hidden'));
  el('input-p1').value = 'Ann';
  el('input-p2').value = 'Ben';
  el('input-p3').value = 'Cat';
  el('pick-joker-p3').click();
  el('btn-start-game').click();
  const s = app.getState();
  assert.deepStrictEqual(s.players.map((p) => p.name), ['Ann', 'Ben', 'Cat']);
  assert.strictEqual(s.currentJoker, 2);
});

test('setup: lowering count from 4 to 2 while Joker pill 4 is selected resets the Joker to player 1', () => {
  const app = freshApp();
  app.setPlayerCount(4);
  el('pick-joker-p4').click();
  app.setPlayerCount(2);
  assert(el('pick-joker-p1').classList.contains('selected'));
  assert(!el('pick-joker-p4').classList.contains('selected'));
  assert(el('pick-joker-p4').classList.contains('hidden'));
  el('input-p1').value = 'A';
  el('input-p2').value = 'B';
  el('btn-start-game').click();
  assert.strictEqual(app.getState().currentJoker, 0);
  assert.strictEqual(app.getState().players.length, 2);
});

test('setup: a typed name and pill label survive lowering and raising the count', () => {
  const app = freshApp();
  app.setPlayerCount(3);
  el('input-p3').value = 'Cat';
  el('input-p3').dispatchEvent({ type: 'input' });
  app.setPlayerCount(2);
  app.setPlayerCount(3);
  assert.strictEqual(el('input-p3').value, 'Cat');
  assert.strictEqual(el('pick-joker-p3').textContent, 'Cat');
});

test('player count buttons select the count and mark themselves selected', () => {
  const app = freshApp();
  el('player-count-4').click();
  assert(el('player-count-4').classList.contains('selected'));
  assert(!el('player-count-2').classList.contains('selected'));
  assert(!el('group-p4').classList.contains('hidden'));
});

test('Play Again after a 4-player game keeps the 4 names with fresh tokens and nobody out', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C', 'D'], 0, 3);
  const s = app.getState();
  s.players[1].tokens = 0; s.players[1].outRound = 1;
  s.players[2].tokens = 0; s.players[2].outRound = 2;
  s.players[3].tokens = 0; s.players[3].outRound = 3;
  s.round = 4;
  el('btn-play-again').click();
  const n = app.getState();
  assert.strictEqual(n.players.length, 4);
  assert.deepStrictEqual(n.players.map((p) => p.name), ['A', 'B', 'C', 'D']);
  assert(n.players.every((p) => p.tokens === n.startingTokens && p.outRound === null));
  assert.strictEqual(n.round, 1);
});

test('resume button lists every player with tokens and marks out players', () => {
  let app = freshApp();
  app.startNewGame(['A', 'B', 'C'], 0, 5);
  app.setState({ players: [
    { name: 'A', tokens: 3, skips: 1, outRound: null },
    { name: 'B', tokens: 0, skips: 1, outRound: 1 },
    { name: 'C', tokens: 5, skips: 1, outRound: null }] });
  app.switchScreen('handoff');
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const resumeHtml = el('btn-resume-game').innerHTML;
  assert(resumeHtml.includes('<span class="resume-entry"><span class="resume-name">A</span> 3</span>'), resumeHtml);
  assert(resumeHtml.includes('<span class="resume-entry"><span class="resume-name">B</span> out</span>'), resumeHtml);
  assert(resumeHtml.includes('<span class="resume-entry"><span class="resume-name">C</span> 5</span>'), resumeHtml);
  app = freshApp();
  app.startNewGame(['Alice', 'Bob'], 0, 3);
  app.setState({ players: [
    { name: 'Alice', tokens: 2, skips: 1, outRound: null },
    { name: 'Bob', tokens: 4, skips: 1, outRound: null }] });
  app.switchScreen('handoff');
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  assert.strictEqual(el('btn-resume-game').innerHTML.replace(/<[^>]*>/g, ''), 'Resume: Alice 2 – 4 Bob ↩️');
});

const toggle = (i) => el('laugh-toggles').children.find((c) => c.id === 'laugh-toggle-' + i);

test('question screen: one watcher uses Yes/No, several watchers use toggles + Confirm', () => {
  let app = freshApp();
  app.startNewGame(['A', 'B'], 0, 3);
  app.finishTimer();
  assert(el('question-multi').classList.contains('hidden'));
  assert(!el('btn-answer-yes').classList.contains('hidden'));
  el('btn-answer-yes').click();
  assert.deepStrictEqual(app.getState().roundResult.laughers, [1]);

  app = freshApp();
  app.startNewGame(['A', 'B', 'C'], 0, 3);
  app.finishTimer();
  assert(!el('question-multi').classList.contains('hidden'));
  assert(el('question-binary').classList.contains('hidden'));
  assert.strictEqual(toggle(1).getAttribute('aria-pressed'), 'false');
  toggle(2).click();
  assert.strictEqual(toggle(2).getAttribute('aria-pressed'), 'true');
  assert.strictEqual(toggle(1).getAttribute('aria-pressed'), 'false');
  el('btn-confirm-laughs').click();
  assert.deepStrictEqual(app.getState().roundResult.laughers, [2]);
  assert.strictEqual(app.getState().players[2].tokens, 2);

  app = freshApp();
  app.startNewGame(['A', 'B', 'C'], 0, 3);
  app.finishTimer();
  el('btn-confirm-laughs').click();
  assert.deepStrictEqual(app.getState().roundResult.laughers, []);
  assert.deepStrictEqual(app.getState().players.map((p) => p.tokens), [3, 3, 3]);
});

test('renderTokenCoins caps coins and shows overflow count', () => {
  const app = freshApp();
  const box = createMockElement('box');
  app.renderTokenCoins(box, 12, 5);
  assert.strictEqual(box.children.length, 6);
  assert.strictEqual(box.children.filter((c) => c.textContent === '🪙').length, 5);
  assert.strictEqual(box.children[5].textContent, '+7');
  app.renderTokenCoins(box, 3, 5);
  assert.strictEqual(box.children.length, 3);
});

test('scoreboard: 2 players keep the two-card layout, 3-4 are compact with OUT cards', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B'], 1, 3);
  assert(!el('scoreboard').classList.contains('compact'));
  assert(el('score-p2').classList.contains('is-joker'));
  assert.strictEqual(el('score-name-p1').textContent, 'A');
  app.startNewGame(['A', 'B'], 0, 3);
  app.getState().players[1].tokens = 0;
  app.getState().players[1].outRound = 1;
  app.switchScreen('result');
  assert(!el('score-p2').classList.contains('is-out'));
  app.startNewGame(['A', 'B', 'C', 'D'], 0, 3);
  app.getState().players[3].tokens = 0;
  app.getState().players[3].outRound = 1;
  app.switchScreen('handoff');
  assert(el('scoreboard').classList.contains('compact'));
  assert(el('score-p1').classList.contains('is-joker'));
  assert(el('score-p4').classList.contains('is-out'));
  assert(!el('score-p3').classList.contains('is-out'));
  assert.strictEqual(el('score-name-p4').textContent, 'D');
});

const plain = (s) => s.replace(/<[^>]*>/g, '');

test('handoff names every watcher', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C', 'D'], 0, 3);
  assert.strictEqual(plain(el('handoff-target-name').innerHTML), 'B, C and D');
  app.startNewGame(['A', 'B', 'C'], 0, 3);
  assert.strictEqual(plain(el('handoff-target-name').innerHTML), 'B and C');
  app.startNewGame(['A', 'B'], 0, 3);
  assert.strictEqual(plain(el('handoff-target-name').innerHTML), 'B');
});

test('win screen lists every player in ranking order with final tokens', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C', 'D'], 0, 1);
  const s = app.getState();
  s.players[0].tokens = 6;
  s.players[1].tokens = 0; s.players[1].outRound = 3;
  s.players[2].tokens = 0; s.players[2].outRound = 2;
  s.players[3].tokens = 0; s.players[3].outRound = 1;
  s.round = 3;
  s.roundResult = { laughers: [1] };
  app.switchScreen('result');
  el('btn-next-round').click();
  const box = el('final-score-box');
  assert.deepStrictEqual(box.children.map((c) => c.children[0].children[0].textContent), ['A', 'B', 'C', 'D']);
  assert.deepStrictEqual(box.children.map((c) => c.children[1].textContent), ['6 🪙', '0 🪙', '0 🪙', '0 🪙']);
  assert.deepStrictEqual(box.children.map((c) => c.className), ['final-player winner', 'final-player loser', 'final-player loser', 'final-player loser']);
  assert.strictEqual(el('winner-name').textContent, 'A');
  assert.strictEqual(el('win-reason').textContent, 'Last one standing!');
});

test('win screen marks players who went out in the same round as tied', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C', 'D'], 0, 1);
  const s = app.getState();
  s.players[1].tokens = 0; s.players[1].outRound = 2;
  s.players[2].tokens = 0; s.players[2].outRound = 2;
  s.players[3].tokens = 0; s.players[3].outRound = 1;
  s.round = 3;
  s.roundResult = { laughers: [1] };
  app.switchScreen('result');
  el('btn-next-round').click();
  const tied = el('final-score-box').children.map((c) => c.children[0].children.length > 1);
  assert.deepStrictEqual(tied, [false, true, true, false]);
});

test('2-player scoreboard caps coins at 9 so the overflow label fits', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B'], 0, 14);
  const box = el('tokens-p1');
  assert.strictEqual(box.children.filter((c) => c.textContent === '🪙').length, 9);
  assert.strictEqual(box.children[9].textContent, '+5');
});

test('result screen names every laugher and who went out this round', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C', 'D'], 0, 3);
  app.getState().players[3].tokens = 1;
  app.handleAnswer([1, 3]);
  assert(el('transfer-from').innerHTML.includes('B'));
  assert(el('transfer-from').innerHTML.includes('D'));
  assert(el('transfer-to').innerHTML.includes('+2 🪙'));
  assert(el('result-out').innerHTML.includes('D is out!'));
  assert(!el('result-out').innerHTML.includes('B is out!'));
  app.handleAnswer([]);
  assert.strictEqual(el('result-out').innerHTML, '');
});

test('handoff after a player goes out names only the players still in', () => {
  const app = freshApp();
  app.startNewGame(['A', 'B', 'C', 'D'], 0, 1);
  app.handleAnswer([2]); // C is out
  el('btn-next-round').click();
  assert.strictEqual(el('handoff-joker-name').textContent, 'B');
  assert.strictEqual(plain(el('handoff-target-name').innerHTML), 'A and D');
  app.handleAnswer([]);
  el('btn-next-round').click(); // joker skips C and lands on D
  assert.strictEqual(el('handoff-joker-name').textContent, 'D');
  assert.strictEqual(plain(el('handoff-target-name').innerHTML), 'A and B');
});

// Deck counter must not grow when drawn dares are re-read (resume, later draws)
test('drawn dares are not re-added to the deck on reload or later draws', () => {
  localStorage.clear();
  const total = window.DARES_DATA.length;
  ylyo.startNewGame(['Alice', 'Bob'], 0);
  ylyo.showDare();
  ylyo.skipDare();
  const dare = ylyo.getState().currentDare;
  const deckKey = 'ylyo_deck_v1';
  assert.strictEqual(JSON.parse(localStorage.getItem(deckKey)).length, total - 2, 'Two draws leave total-2 dares');

  // Cold launch, then resume: the deck must still hold total-2 dares
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const app = window.__ylyo;
  app.resumeGame();
  assert.strictEqual(app.getState().currentDare.id, dare.id, 'Same dare after resume');
  assert.strictEqual(app.getDeck().length, total - 2, 'Resume must not re-add the drawn dare');
  assert(!app.getDeck().some((d) => d.id === dare.id), 'Drawn dare must stay out of the deck');
  assert.strictEqual(/(\d+) remaining/.exec(document.getElementById('deck-count').textContent)[1], String(total - 2));

  // A later draw takes exactly one more dare
  app.showDare();
  assert.strictEqual(app.getDeck().length, total - 3, 'Next draw removes exactly one dare');
});

// Question screen heading depends on how the round ended, also after a resume
test('question screen says Time\'s Up for a timeout and a different line after Done Early', () => {
  localStorage.clear();
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  const fresh = window.__ylyo;
  fresh.startNewGame(['Alice', 'Bob'], 0);
  fresh.showDare();
  fresh.startTimer();
  document.getElementById('btn-done-early').click(); // the real Done Early handler
  const icon = () => document.getElementById('question-icon').textContent;
  assert(!icon().includes("Time's Up"), 'Done Early must not say Time\'s Up, got: ' + icon());
  assert.strictEqual(fresh.getState().endedEarly, true);

  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  window.__ylyo.resumeGame();
  assert.strictEqual(window.__ylyo.getState().screen, 'question');
  assert(!icon().includes("Time's Up"), 'Resumed early finish keeps its wording, got: ' + icon());

  window.__ylyo.finishTimer();
  assert(icon().includes("Time's Up"), 'A natural timeout says Time\'s Up');
  // A click event passed as the argument is not an early finish
  window.__ylyo.finishTimer({ type: 'click' });
  assert(icon().includes("Time's Up"), 'An event argument must not count as early');

  // Old saves have no endedEarly field
  const saved = JSON.parse(localStorage.getItem('ylyo_game_state_v1'));
  delete saved.endedEarly;
  localStorage.setItem('ylyo_game_state_v1', JSON.stringify(saved));
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  window.__ylyo.resumeGame();
  assert(icon().includes("Time's Up"), 'Old saves default to Time\'s Up');
});

console.log(`\nResults: ${passedTests} / ${totalTests} tests passed.`);
if (passedTests === totalTests) {
  console.log('ALL TESTS PASSED! 🎉');
} else {
  process.exit(1);
}
