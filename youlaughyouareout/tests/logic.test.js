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
  return {
    id,
    textContent: '',
    innerHTML: '',
    value: id === 'input-p1' ? 'Player 1' : id === 'input-p2' ? 'Player 2' : '',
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
      toggle: (c) => (classListSet.has(c) ? classListSet.delete(c) : classListSet.add(c)),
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
    appendChild: () => {},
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
  ylyo.startNewGame('Alice', 'Bob', 1);
  const state = ylyo.getState();
  
  assert.strictEqual(state.p1Name, 'Alice');
  assert.strictEqual(state.p2Name, 'Bob');
  assert.strictEqual(state.p1Tokens, 3);
  assert.strictEqual(state.p2Tokens, 3);
  assert.strictEqual(state.currentJoker, 1);
  assert.strictEqual(state.round, 1);
  assert.strictEqual(state.screen, 'handoff');
});

// 5. Token Transfer on Laugh
test('when target laughs, Joker steals 1 token from target', () => {
  ylyo.startNewGame('Alice', 'Bob', 1); // Alice is Joker, Bob is Target
  
  ylyo.handleAnswer(true); // Bob laughed
  const state = ylyo.getState();
  
  assert.strictEqual(state.p1Tokens, 4, 'Alice (Joker) should gain 1 token (3 -> 4)');
  assert.strictEqual(state.p2Tokens, 2, 'Bob (Target) should lose 1 token (3 -> 2)');
  assert.strictEqual(state.screen, 'result');
  assert.strictEqual(state.roundResult.laughed, true);
});

// 6. Straight Face (No Token Transfer)
test('when target keeps a straight face, no tokens are exchanged', () => {
  ylyo.startNewGame('Alice', 'Bob', 1);
  
  ylyo.handleAnswer(false); // Bob did NOT laugh
  const state = ylyo.getState();
  
  assert.strictEqual(state.p1Tokens, 3, 'Alice tokens remain unchanged');
  assert.strictEqual(state.p2Tokens, 3, 'Bob tokens remain unchanged');
  assert.strictEqual(state.screen, 'result');
  assert.strictEqual(state.roundResult.laughed, false);
});

// 7. Role Swap (Joker Swap) between rounds
test('handleNextRound swaps Joker and advances round when game continues', () => {
  ylyo.startNewGame('Alice', 'Bob', 1);
  ylyo.handleAnswer(false); // result screen
  
  ylyo.handleNextRound();
  let state = ylyo.getState();
  
  assert.strictEqual(state.currentJoker, 2, 'Joker should swap from 1 (Alice) to 2 (Bob)');
  assert.strictEqual(state.round, 2, 'Round should advance to 2');
  assert.strictEqual(state.screen, 'handoff');
  
  // Target is now Alice; if Alice laughs, Bob steals 1 token
  ylyo.handleAnswer(true);
  state = ylyo.getState();
  assert.strictEqual(state.p2Tokens, 4, 'Bob (Joker) should have 4 tokens (3 -> 4)');
  assert.strictEqual(state.p1Tokens, 2, 'Alice (Target) should have 2 tokens (3 -> 2)');
  
  ylyo.handleNextRound();
  state = ylyo.getState();
  assert.strictEqual(state.currentJoker, 1, 'Joker should swap back to 1');
  assert.strictEqual(state.round, 3, 'Round should advance to 3');
});

// 8. Game End Condition
test('game ends when a player reaches 0 tokens and announces correct winner', () => {
  ylyo.startNewGame('Alice', 'Bob', 1);
  // Set tokens to 9 vs 1
  ylyo.setState({ p1Tokens: 9, p2Tokens: 1, currentJoker: 1 });
  
  // Bob laughs -> Alice takes Bob's last token (10 vs 0)
  ylyo.handleAnswer(true);
  let state = ylyo.getState();
  assert.strictEqual(state.p1Tokens, 10);
  assert.strictEqual(state.p2Tokens, 0);
  
  ylyo.handleNextRound();
  state = ylyo.getState();
  assert.strictEqual(state.screen, 'win', 'Screen should transition to win');
  assert.strictEqual(state.winner, 'Alice', 'Winner should be Alice');
  assert.strictEqual(localStorage.getItem('ylyo_game_state_v1'), null, 'Completed game state must be cleared from storage');
});

// 9. Game State Persistence across Sessions
test('in-progress game state saves to and reloads from localStorage', () => {
  localStorage.clear();
  ylyo.startNewGame('Charlie', 'Dana', 2);
  ylyo.setState({ p1Tokens: 7, p2Tokens: 3, round: 4, screen: 'handoff' });
  
  const savedStateStr = localStorage.getItem('ylyo_game_state_v1');
  assert(savedStateStr, 'Active game must be saved to localStorage');
  const savedState = JSON.parse(savedStateStr);
  
  assert.strictEqual(savedState.p1Name, 'Charlie');
  assert.strictEqual(savedState.p2Name, 'Dana');
  assert.strictEqual(savedState.p1Tokens, 7);
  assert.strictEqual(savedState.p2Tokens, 3);
  assert.strictEqual(savedState.round, 4);
});

// 10. Resume Bug: Setup screen at launch must not wipe saved game across multiple reloads
test('saved game survives load, reload, reload and timer resumes to dare screen', () => {
  localStorage.clear();
  ylyo.startNewGame('Alice', 'Bob', 1);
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
  ylyo.startNewGame('Alice', 'Bob', 1);
  assert.strictEqual(ylyo.getState().p1Tokens, 3, 'Default tokens for P1 should be 3');
  assert.strictEqual(ylyo.getState().p2Tokens, 3, 'Default tokens for P2 should be 3');

  // Can choose 5 tokens
  ylyo.startNewGame('Alice', 'Bob', 1, 5);
  assert.strictEqual(ylyo.getState().p1Tokens, 5, 'Explicit 5 tokens for P1');
  assert.strictEqual(ylyo.getState().p2Tokens, 5, 'Explicit 5 tokens for P2');

  // Game with 3 tokens ends properly when a player loses 3 tokens
  ylyo.startNewGame('Alice', 'Bob', 1, 3);
  ylyo.setState({ p1Tokens: 5, p2Tokens: 1, currentJoker: 1 });
  ylyo.handleAnswer(true); // Alice takes Bob's last token -> Bob hits 0
  assert.strictEqual(ylyo.getState().p2Tokens, 0);
  ylyo.handleNextRound();
  assert.strictEqual(ylyo.getState().screen, 'win');
  assert.strictEqual(ylyo.getState().winner, 'Alice');
});

// 12. Reroll: Once per player per game
test('reroll/skip dare works once per player per game, discards dare, and persists', () => {
  localStorage.clear();
  ylyo.startNewGame('Alice', 'Bob', 1); // Alice is Joker (P1)
  ylyo.showDare();
  
  const initialDare = ylyo.getState().currentDare;
  assert(initialDare, 'Initial dare must be set');
  assert.strictEqual(ylyo.getState().p1Skips, 1, 'P1 should start with 1 skip');
  assert.strictEqual(ylyo.getState().p2Skips, 1, 'P2 should start with 1 skip');
  
  const skipBtn = document.getElementById('btn-skip-dare');
  assert.strictEqual(skipBtn.disabled, false, 'Skip button should be enabled');
  assert.strictEqual(skipBtn.textContent, 'Skip this dare (1 left)');

  // Alice uses her skip
  ylyo.skipDare();
  const skippedDare = ylyo.getState().currentDare;
  assert.notStrictEqual(skippedDare.id, initialDare.id, 'New dare must be drawn');
  assert.strictEqual(ylyo.getState().p1Skips, 0, 'P1 should now have 0 skips');
  assert.strictEqual(skipBtn.disabled, true, 'Skip button must be disabled after use');
  assert.strictEqual(skipBtn.textContent, 'Skip used (0 left)');

  // Second skip attempt should do nothing
  ylyo.skipDare();
  assert.strictEqual(ylyo.getState().currentDare.id, skippedDare.id, 'Dare should not change on second skip');

  // Advance to next round: Bob becomes Joker (P2)
  ylyo.handleAnswer(false);
  ylyo.handleNextRound();
  assert.strictEqual(ylyo.getState().currentJoker, 2, 'Bob should now be Joker');
  ylyo.showDare();

  // Bob has NOT used his skip yet
  assert.strictEqual(skipBtn.disabled, false, 'Bob should still have his skip enabled');
  assert.strictEqual(skipBtn.textContent, 'Skip this dare (1 left)');
  assert.strictEqual(ylyo.getState().p2Skips, 1);

  // Bob uses his skip
  const bobDare1 = ylyo.getState().currentDare;
  ylyo.skipDare();
  const bobDare2 = ylyo.getState().currentDare;
  assert.notStrictEqual(bobDare2.id, bobDare1.id, 'Bob gets a new dare after skipping');
  assert.strictEqual(ylyo.getState().p2Skips, 0);
  assert.strictEqual(skipBtn.disabled, true);

  // Advance to round 3: Alice becomes Joker again
  ylyo.handleAnswer(false);
  ylyo.handleNextRound();
  assert.strictEqual(ylyo.getState().currentJoker, 1, 'Alice is Joker again');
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
  ylyo.startNewGame('Alice', 'Bob', 1);
  
  // When straight face: no tokens move, transfer animation hidden
  ylyo.handleAnswer(false);
  const transferAnim = document.getElementById('transfer-anim');
  assert(transferAnim.classList.contains('hidden'), 'transfer-anim must have hidden class on straight face');

  // When laughed: token transferred, transfer animation shown
  ylyo.handleAnswer(true);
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
  app.startNewGame('Alice', 'Bob', 1);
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
  app.startNewGame('Alice', 'Bob', 1);

  const state = app.getState();
  assert.strictEqual(state.startingTokens, 6);
  assert.strictEqual(state.p1Tokens, 6);
  assert.strictEqual(state.p2Tokens, 6);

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
  app.startNewGame('Alice', 'Bob', 1);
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
  app.startNewGame('Alice', 'Bob', 1);
  assert.strictEqual(app.getState().p1Skips, 0);
  assert.strictEqual(app.getState().p2Skips, 0);
  app.showDare();
  const skipBtn = document.getElementById('btn-skip-dare');
  assert(skipBtn.classList.contains('hidden'), 'Skip button must be hidden when skips is 0');

  // 2 skips
  app.updateSettings({ skipsPerPlayer: 2 });
  app.startNewGame('Alice', 'Bob', 1);
  assert.strictEqual(app.getState().p1Skips, 2);
  assert.strictEqual(app.getState().p2Skips, 2);
  app.showDare();
  assert(!skipBtn.classList.contains('hidden'), 'Skip button must be visible when skips is 2');
  assert.strictEqual(skipBtn.disabled, false);
  assert(skipBtn.textContent.includes('2 left'));

  // First skip
  const dare1 = app.getState().currentDare;
  app.skipDare();
  const dare2 = app.getState().currentDare;
  assert.notStrictEqual(dare2.id, dare1.id);
  assert.strictEqual(app.getState().p1Skips, 1);
  assert.strictEqual(skipBtn.disabled, false);
  assert(skipBtn.textContent.includes('1 left'));

  // Second skip
  app.skipDare();
  const dare3 = app.getState().currentDare;
  assert.notStrictEqual(dare3.id, dare2.id);
  assert.strictEqual(app.getState().p1Skips, 0);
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

  app.startNewGame('Ana', 'Ben', 1);
  app.setState({ p1Tokens: 3, p2Tokens: 2, round: 2 });

  // Cold launch
  delete require.cache[require.resolve('../assets/app.js')];
  require('../assets/app.js');
  app = window.__ylyo;

  assert.strictEqual(app.getState().screen, 'home', 'Launch screen should be home');
  const resumeBtn = document.getElementById('btn-resume-game');
  assert(!resumeBtn.classList.contains('hidden'), 'Resume button must be visible on home screen');
  assert(resumeBtn.textContent.includes('Ana 3') && resumeBtn.textContent.includes('2 Ben'), `Resume button must show score, got: ${resumeBtn.textContent}`);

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
  app.startNewGame('Alice', 'Bob', 1);
  assert.strictEqual(app.getState().screen, 'handoff');
  const modalQuit = document.getElementById('modal-quit');
  assert(modalQuit.classList.contains('hidden'));
  assert.strictEqual(window.onAndroidBack(), true);
  assert(!modalQuit.classList.contains('hidden'), 'Mid-game back should show modal quit');
});

console.log(`\nResults: ${passedTests} / ${totalTests} tests passed.`);
if (passedTests === totalTests) {
  console.log('ALL TESTS PASSED! 🎉');
} else {
  process.exit(1);
}
