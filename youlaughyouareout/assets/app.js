// You Laugh You're Out - Main Game Logic

(function () {
  'use strict';
  const CATEGORY_EMOJI = { Movement: "🏃", Animals: "🐱", Interaction: "🤝", Vocal: "🗣️", Scenarios: "🎬", Facial: "🤪" };
  function categoryLabel(cat) {
    return `${CATEGORY_EMOJI[cat] || "🎭"} ${cat || "Dare"}`;
  }

  // Storage Keys
  const STORAGE_KEY_DECK = 'ylyo_deck_v1';
  // Ids of every dare the deck has already accounted for (in the deck or drawn).
  // Lets getDeck() tell a newly added dare from one that was drawn and discarded.
  const STORAGE_KEY_DECK_KNOWN = 'ylyo_deck_known_v1';
  const STORAGE_KEY_GAME = 'ylyo_game_state_v1';
  const STORAGE_KEY_SETTINGS = 'ylyo_settings_v1';

  // Default Initial Settings
  const DEFAULT_SETTINGS = {
    timerDuration: 30, // 15 to 180 in 5s steps
    startingTokens: 3, // 1 to 10
    vibration: true,
    sound: true,
    categories: {
      Movement: true,
      Animals: true,
      Interaction: true,
      Vocal: true,
      Scenarios: true,
      Facial: true,
    },
    skipsPerPlayer: 1, // 0, 1, 2, 3
  };

  const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * 54; // r=54 -> ~339.292

  // Current Settings
  let settings = {
    ...DEFAULT_SETTINGS,
    categories: { ...DEFAULT_SETTINGS.categories },
  };

  // DOM Elements
  const elScoreboard = document.getElementById('scoreboard');

  // Screens
  const screens = {
    home: document.getElementById('screen-home'),
    setup: document.getElementById('screen-setup'),
    handoff: document.getElementById('screen-handoff'),
    dare: document.getElementById('screen-dare'),
    timer: document.getElementById('screen-timer'),
    question: document.getElementById('screen-question'),
    result: document.getElementById('screen-result'),
    win: document.getElementById('screen-win'),
    settings: document.getElementById('screen-settings'),
  };

  // Home buttons
  const btnHomePlay = document.getElementById('btn-home-play');
  const btnHomeSettings = document.getElementById('btn-home-settings');
  const btnResumeGame = document.getElementById('btn-resume-game');

  // Setup inputs & buttons
  const btnSetupBack = document.getElementById('btn-setup-back');
  const btnSetupSettings = document.getElementById('btn-setup-settings');
  const MAX_PLAYERS = 4;
  const setupInputs = [];
  const setupGroups = [];
  const setupPills = [];
  const countButtons = {};
  const jokerPillsEl = document.getElementById('joker-pills');
  for (let i = 1; i <= MAX_PLAYERS; i++) {
    setupInputs.push(document.getElementById(`input-p${i}`));
    setupGroups.push(document.getElementById(`group-p${i}`));
    setupPills.push(document.getElementById(`pick-joker-p${i}`));
  }
  [2, 3, 4].forEach((n) => { countButtons[n] = document.getElementById(`player-count-${n}`); });
  const ruleTokenCount = document.getElementById('rule-token-count');
  const ruleTimerDuration = document.getElementById('rule-timer-duration');
  const btnStartGame = document.getElementById('btn-start-game');

  // Handoff screen
  const roundIndicatorHandoff = document.getElementById('round-indicator-handoff');
  const handoffJokerName = document.getElementById('handoff-joker-name');
  const handoffTargetName = document.getElementById('handoff-target-name');
  const btnShowDare = document.getElementById('btn-show-dare');
  const btnHandoffSettings = document.getElementById('btn-handoff-settings');

  // Dare screen
  const dareCategory = document.getElementById('dare-category');
  const deckCount = document.getElementById('deck-count');
  const dareText = document.getElementById('dare-text');
  const dareTargetName = document.getElementById('dare-target-name');
  const dareTimerGoal = document.getElementById('dare-timer-goal');
  const dareTip = document.getElementById('dare-tip');
  const btnStartTimer = document.getElementById('btn-start-timer');
  const btnSkipDare = document.getElementById('btn-skip-dare');

  // Timer screen
  const timerProgress = document.getElementById('timer-progress');
  const timerSeconds = document.getElementById('timer-seconds');
  const timerStatus = document.getElementById('timer-status');
  const timerDareText = document.getElementById('timer-dare-text');
  const questionIcon = document.getElementById('question-icon');
  const btnDoneEarly = document.getElementById('btn-done-early');

  // Question screen
  const questionTargetName = document.getElementById('question-target-name');
  const btnAnswerYes = document.getElementById('btn-answer-yes');
  const btnAnswerNo = document.getElementById('btn-answer-no');
  const questionBinary = document.getElementById('question-binary');
  const questionMulti = document.getElementById('question-multi');
  const laughToggles = document.getElementById('laugh-toggles');
  const btnConfirmLaughs = document.getElementById('btn-confirm-laughs');
  const questionTitleBinary = document.getElementById('question-title-binary');
  const questionSubtitleBinary = document.getElementById('question-subtitle-binary');
  const questionTitleMulti = document.getElementById('question-title-multi');
  const questionSubtitleMulti = document.getElementById('question-subtitle-multi');
  const resultOut = document.getElementById('result-out');
  const resultCard = document.getElementById('result-card');
  const finalScoreBox = document.getElementById('final-score-box');

  // Result screen
  const resultIcon = document.getElementById('result-icon');
  const resultHeadline = document.getElementById('result-headline');
  const transferAnim = document.getElementById('transfer-anim');
  const transferFrom = document.getElementById('transfer-from');
  const transferTo = document.getElementById('transfer-to');
  const resultDesc = document.getElementById('result-desc');
  const btnNextRound = document.getElementById('btn-next-round');

  // Win screen
  const winnerName = document.getElementById('winner-name');
  const winReason = document.getElementById('win-reason');
  // The 2-player final score markup is kept so it can be restored after a 3-4 player game.
  const finalScoreTwoPlayerHTML = finalScoreBox ? finalScoreBox.innerHTML : '';
  const btnPlayAgain = document.getElementById('btn-play-again');
  const btnNewGame = document.getElementById('btn-new-game');
  const btnWinHome = document.getElementById('btn-win-home');

  // Settings screen elements
  const btnSettingsBack = document.getElementById('btn-settings-back');
  const settingTimer = document.getElementById('setting-timer');
  const settingTimerVal = document.getElementById('setting-timer-val');
  const settingTokens = document.getElementById('setting-tokens');
  const settingTokensVal = document.getElementById('setting-tokens-val');
  const settingVibration = document.getElementById('setting-vibration');
  const settingSound = document.getElementById('setting-sound');
  const categoryHint = document.getElementById('category-hint');
  const btnResetDeck = document.getElementById('btn-reset-deck');
  const resetDeckFeedback = document.getElementById('reset-deck-feedback');
  const skipsSelector = document.getElementById('skips-selector');

  const catCheckboxMap = {
    Movement: document.getElementById('cat-Movement'),
    Animals: document.getElementById('cat-Animals'),
    Interaction: document.getElementById('cat-Interaction'),
    Vocal: document.getElementById('cat-Vocal'),
    Scenarios: document.getElementById('cat-Scenarios'),
    Facial: document.getElementById('cat-Facial'),
  };

  // Modal
  const modalQuit = document.getElementById('modal-quit');
  const btnModalCancel = document.getElementById('btn-modal-cancel');
  const btnModalConfirm = document.getElementById('btn-modal-confirm');

  // State
  let state = {
    screen: 'home',
    // { name, tokens, skips, outRound } in setup order; outRound is null while in
    players: [
      { name: 'Player 1', tokens: DEFAULT_SETTINGS.startingTokens, skips: DEFAULT_SETTINGS.skipsPerPlayer, outRound: null },
      { name: 'Player 2', tokens: DEFAULT_SETTINGS.startingTokens, skips: DEFAULT_SETTINGS.skipsPerPlayer, outRound: null },
    ],
    startingTokens: DEFAULT_SETTINGS.startingTokens,
    currentJoker: 0, // index into players
    round: 1,
    currentDare: null,
    timerRemaining: DEFAULT_SETTINGS.timerDuration,
    roundResult: null, // { laughers: number[] } (indices of watchers who laughed)
    winner: null,
    startingSkips: DEFAULT_SETTINGS.skipsPerPlayer,
  };

  let timerInterval = null;
  let timerEndTime = null;
  let hasVibratedAt5 = false;
  let lastTickedSecond = null;
  let settingsReturnScreen = 'home';
  let resetDeckConfirmTimeout = null;

  // Web Audio Context
  let audioCtx = null;

  function ensureAudioContext() {
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          audioCtx = new AudioContextClass();
        }
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    } catch (e) {
      console.warn('AudioContext init warning', e);
    }
    return audioCtx;
  }

  function playTickSound() {
    if (!settings.sound) return;
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.05);
    } catch (e) {
      // ignore
    }
  }

  function playTimesUpChime() {
    if (!settings.sound) return;
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = ctx.currentTime + i * 0.08;
        const stopTime = startTime + 0.35;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.18, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, stopTime);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(stopTime);
      });
    } catch (e) {
      // ignore
    }
  }

  // -------------------------------------------------------------
  // Formatting Helpers
  // -------------------------------------------------------------
  function formatTimerDisplay(seconds) {
    if (seconds < 60) {
      return `${seconds} s`;
    }
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function formatTimerButton(seconds) {
    if (seconds < 60) {
      return `${seconds}s`;
    }
    return formatTimerDisplay(seconds);
  }

  function formatTimerDurationText(seconds) {
    if (seconds < 60) {
      return `${seconds} seconds`;
    }
    return formatTimerDisplay(seconds);
  }

  // -------------------------------------------------------------
  // Settings Management
  // -------------------------------------------------------------
  function loadSettings() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed) {
          if (typeof parsed.timerDuration === 'number') {
            settings.timerDuration = Math.min(180, Math.max(15, parsed.timerDuration));
          }
          if (typeof parsed.startingTokens === 'number') {
            settings.startingTokens = Math.min(10, Math.max(1, parsed.startingTokens));
          }
          if (typeof parsed.vibration === 'boolean') {
            settings.vibration = parsed.vibration;
          }
          if (typeof parsed.sound === 'boolean') {
            settings.sound = parsed.sound;
          }
          if (typeof parsed.skipsPerPlayer === 'number') {
            settings.skipsPerPlayer = Math.min(3, Math.max(0, parsed.skipsPerPlayer));
          }
          if (parsed.categories && typeof parsed.categories === 'object') {
            Object.keys(DEFAULT_SETTINGS.categories).forEach((cat) => {
              if (typeof parsed.categories[cat] === 'boolean') {
                settings.categories[cat] = parsed.categories[cat];
              }
            });
            // Guarantee at least one category remains enabled
            const anyActive = Object.values(settings.categories).some(Boolean);
            if (!anyActive) {
              settings.categories.Movement = true;
            }
          }
        }
      }
    } catch (e) {
      console.error('Error loading settings', e);
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error('Error saving settings', e);
    }
  }

  function isCategoryEnabled(cat) {
    return settings.categories[cat] !== false;
  }

  function updateSettingsUI() {
    // Round timer
    if (settingTimer) settingTimer.value = settings.timerDuration;
    if (settingTimerVal) settingTimerVal.textContent = formatTimerDisplay(settings.timerDuration);

    // Starting tokens
    if (settingTokens) settingTokens.value = settings.startingTokens;
    if (settingTokensVal) settingTokensVal.textContent = settings.startingTokens;

    // Vibration & Sound
    if (settingVibration) settingVibration.checked = settings.vibration;
    if (settingSound) settingSound.checked = settings.sound;

    // Categories toggles
    const activeCategories = Object.keys(settings.categories).filter((cat) => settings.categories[cat]);
    const onlyOneActive = activeCategories.length === 1;

    Object.keys(catCheckboxMap).forEach((cat) => {
      const el = catCheckboxMap[cat];
      if (el) {
        el.checked = !!settings.categories[cat];
        // If this is the only active category, disable unchecking it
        if (onlyOneActive && el.checked) {
          el.disabled = true;
        } else {
          el.disabled = false;
        }
      }
    });

    if (categoryHint) {
      if (onlyOneActive) {
        categoryHint.classList.remove('hidden');
      } else {
        categoryHint.classList.add('hidden');
      }
    }

    // Skips pill selector
    for (let i = 0; i <= 3; i++) {
      const btn = document.getElementById(`setting-skips-${i}`);
      if (btn) {
        if (settings.skipsPerPlayer === i) {
          btn.classList.add('selected');
        } else {
          btn.classList.remove('selected');
        }
      }
    }

    // Dynamic timer & token text on existing game views
    if (ruleTokenCount) {
      ruleTokenCount.textContent = `${settings.startingTokens} Laugh Tokens`;
    }
    if (ruleTimerDuration) {
      ruleTimerDuration.textContent = formatTimerDurationText(settings.timerDuration);
    }
    if (dareTimerGoal) {
      dareTimerGoal.textContent = formatTimerDurationText(settings.timerDuration);
    }
    if (dareTip && !dareTimerGoal) {
      dareTip.innerHTML = `🎯 Goal: Make <strong id="dare-target-name">${joinNamesHtml(getWatcherNames())}</strong> laugh within <strong id="dare-timer-goal">${formatTimerDurationText(settings.timerDuration)}</strong>!`;
    }
    if (btnStartTimer) {
      btnStartTimer.textContent = `Start ${formatTimerButton(settings.timerDuration)} ⏱️`;
    }
  }

  function updateSettings(newSettings) {
    if (!newSettings) return;

    if (typeof newSettings.timerDuration === 'number') {
      settings.timerDuration = Math.min(180, Math.max(15, newSettings.timerDuration));
    }
    if (typeof newSettings.startingTokens === 'number') {
      settings.startingTokens = Math.min(10, Math.max(1, newSettings.startingTokens));
    }
    if (typeof newSettings.vibration === 'boolean') {
      settings.vibration = newSettings.vibration;
    }
    if (typeof newSettings.sound === 'boolean') {
      settings.sound = newSettings.sound;
    }
    if (typeof newSettings.skipsPerPlayer === 'number') {
      settings.skipsPerPlayer = Math.min(3, Math.max(0, newSettings.skipsPerPlayer));
    }
    if (newSettings.categories && typeof newSettings.categories === 'object') {
      const candidate = { ...settings.categories, ...newSettings.categories };
      // Check if at least one category would be active
      const activeCount = Object.keys(DEFAULT_SETTINGS.categories).filter((cat) => candidate[cat]).length;
      if (activeCount >= 1) {
        Object.keys(DEFAULT_SETTINGS.categories).forEach((cat) => {
          if (typeof candidate[cat] === 'boolean') {
            settings.categories[cat] = candidate[cat];
          }
        });
      }
    }

    saveSettings();
    updateSettingsUI();
  }

  function openSettings(fromScreen) {
    settingsReturnScreen = fromScreen || state.screen || 'home';
    if (resetDeckConfirmTimeout) {
      clearTimeout(resetDeckConfirmTimeout);
      resetDeckConfirmTimeout = null;
      if (btnResetDeck) btnResetDeck.textContent = 'Reset Dare Deck 🔄';
    }
    updateSettingsUI();
    switchScreen('settings');
  }

  // -------------------------------------------------------------
  // Deck Management (Fisher-Yates Shuffle & LocalStorage Persistence)
  // -------------------------------------------------------------
  function getDaresSource() {
    if (window.DARES_DATA && Array.isArray(window.DARES_DATA) && window.DARES_DATA.length > 0) {
      return window.DARES_DATA;
    }
    return [
      { id: 1, category: "Movement", text: "Dance like your pants are on fire, but try to remain strictly professional." },
      { id: 2, category: "Sales Pitch", text: "Sell the other player a single sock like it is a luxury sports car." },
      { id: 3, category: "Animals", text: "Be a domestic cat that just noticed a cucumber quietly placed behind it." }
    ];
  }

  function shuffle(array) {
    const copy = [...array];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function getDeck() {
    const allDares = getDaresSource();
    const validDareMap = new Map(allDares.map((d) => [d.id, d]));

    try {
      const stored = localStorage.getItem(STORAGE_KEY_DECK);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          // Drop unknown ids from stored deck
          const existingIds = new Set();
          const migratedDeck = [];

          for (const item of parsed) {
            if (item && validDareMap.has(item.id)) {
              existingIds.add(item.id);
              migratedDeck.push(validDareMap.get(item.id));
            }
          }

          // Add dares that are new to the game. Drawn dares are missing from the deck
          // on purpose, so only ids never seen before count. A save from before the
          // known-id list existed treats every missing id as new, once.
          const known = loadKnownDareIds();
          const newDares = allDares.filter((d) => !existingIds.has(d.id) && (!known || !known.has(d.id)));
          if (newDares.length > 0) {
            migratedDeck.unshift(...shuffle(newDares));
          }

          if (migratedDeck.length > 0) {
            saveKnownDareIds(allDares);
            saveDeck(migratedDeck);
            return migratedDeck;
          }
        }
      }
    } catch (e) {
      console.error('Error reading deck from storage', e);
    }
    const freshDeck = shuffle(allDares);
    saveKnownDareIds(allDares);
    saveDeck(freshDeck);
    return freshDeck;
  }

  function loadKnownDareIds() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DECK_KNOWN);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch (e) {
      console.error('Error reading known dares from storage', e);
    }
    return null;
  }

  function saveKnownDareIds(dares) {
    try {
      localStorage.setItem(STORAGE_KEY_DECK_KNOWN, JSON.stringify(dares.map((d) => d.id)));
    } catch (e) {
      console.error('Error saving known dares to storage', e);
    }
  }

  function saveDeck(deck) {
    try {
      localStorage.setItem(STORAGE_KEY_DECK, JSON.stringify(deck));
    } catch (e) {
      console.error('Error saving deck to storage', e);
    }
  }

  function drawDare() {
    let deck = getDeck();
    // Look for the last dare with an enabled category
    let idx = -1;
    for (let i = deck.length - 1; i >= 0; i--) {
      if (deck[i] && isCategoryEnabled(deck[i].category)) {
        idx = i;
        break;
      }
    }

    if (idx === -1) {
      // No unused dares left for enabled categories: reshuffle those categories
      const activeSource = getDaresSource().filter((d) => isCategoryEnabled(d.category));
      const pool = activeSource.length > 0 ? activeSource : getDaresSource();
      const freshPool = shuffle(pool);
      // Keep any unused dares for disabled categories, and prepend freshly shuffled enabled dares
      const remainingDisabled = deck.filter((d) => !isCategoryEnabled(d.category));
      deck = [...remainingDisabled, ...freshPool];
      idx = deck.length - 1;
    }

    const [dare] = deck.splice(idx, 1);
    saveDeck(deck);
    const remainingActive = deck.filter((d) => isCategoryEnabled(d.category)).length;
    return { dare, remaining: remainingActive };
  }

  function resetDeck() {
    const freshDeck = shuffle(getDaresSource());
    saveKnownDareIds(freshDeck);
    saveDeck(freshDeck);
    return freshDeck;
  }

  // -------------------------------------------------------------
  // Hardware / Platform Bridge (Vibration)
  // -------------------------------------------------------------
  function vibrate(ms) {
    if (!settings.vibration) return;
    try {
      if (window.Android && typeof window.Android.vibrate === 'function') {
        window.Android.vibrate(ms);
      } else if (navigator.vibrate) {
        navigator.vibrate(ms);
      }
    } catch (e) {
      console.warn('Vibration failed', e);
    }
  }

  // -------------------------------------------------------------
  // State Persistence
  // -------------------------------------------------------------
  function saveGameState() {
    try {
      // Do not clear or overwrite saved game while on non-gameplay screens
      if (state.screen === 'home' || state.screen === 'setup' || state.screen === 'settings') {
        return;
      }
      if (state.screen === 'win') {
        localStorage.removeItem(STORAGE_KEY_GAME);
      } else {
        localStorage.setItem(STORAGE_KEY_GAME, JSON.stringify(state));
      }
    } catch (e) {
      console.error('Error saving game state', e);
    }
  }

  function clearSavedGame() {
    try {
      localStorage.removeItem(STORAGE_KEY_GAME);
    } catch (e) {
      console.error('Error clearing game state', e);
    }
    updateResumeButton();
  }

  // Converts the old two-player save (p1*/p2* fields) to the players array.
  // New-shape saves come back unchanged; anything unrecognised gives null.
  function migrateSavedState(parsed) {
    if (!parsed || typeof parsed !== 'object') return null;
    if (Array.isArray(parsed.players)) return parsed;
    if (parsed.p1Tokens === undefined || parsed.p2Tokens === undefined) return null;

    const round = parsed.round || 1;
    const defaultSkips = parsed.startingSkips !== undefined ? parsed.startingSkips : settings.skipsPerPlayer;
    const makePlayer = (name, tokens, skips, fallback) => ({
      name: name || fallback,
      tokens,
      skips: skips !== undefined ? skips : defaultSkips,
      outRound: tokens <= 0 ? round : null,
    });
    const jokerIndex = parsed.currentJoker === 2 ? 1 : 0;

    const migrated = Object.assign({}, parsed);
    ['p1Name', 'p2Name', 'p1Tokens', 'p2Tokens', 'p1Skips', 'p2Skips'].forEach((k) => delete migrated[k]);
    migrated.players = [
      makePlayer(parsed.p1Name, parsed.p1Tokens, parsed.p1Skips, 'Player 1'),
      makePlayer(parsed.p2Name, parsed.p2Tokens, parsed.p2Skips, 'Player 2'),
    ];
    migrated.currentJoker = jokerIndex;
    if (parsed.screen === 'result' && parsed.roundResult && parsed.roundResult.laughed !== undefined) {
      migrated.roundResult = { laughers: parsed.roundResult.laughed ? [1 - jokerIndex] : [] };
    } else {
      migrated.roundResult = null;
    }
    return migrated;
  }

  function loadGameState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_GAME);
      if (saved) {
        return migrateSavedState(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Error loading game state', e);
    }
    return null;
  }

  function updateResumeButton() {
    if (!btnResumeGame) return;
    const saved = loadGameState();
    const activeCount = saved ? saved.players.filter((p) => p.outRound === null).length : 0;
    if (saved && saved.screen && saved.screen !== 'home' && saved.screen !== 'setup' && saved.screen !== 'win' && activeCount >= 2) {
      btnResumeGame.classList.remove('hidden');
      const ps = saved.players;
      const nameHtml = (name) => `<span class="resume-name">${escapeHtml(name)}</span>`;
      if (ps.length === 2) {
        // "name score" pairs never split; the line wraps only between pairs
        const pair = (name, score, scoreFirst) => `<span class="resume-entry">${scoreFirst ? `${score} ${nameHtml(name)}` : `${nameHtml(name)} ${score}`}</span>`;
        btnResumeGame.innerHTML = `<span class="resume-line">Resume: ${pair(ps[0].name, ps[0].tokens)} – ${pair(ps[1].name, ps[1].tokens, true)} ↩️</span>`;
      } else {
        // Two lines: the title, then one unbreakable "name score" entry per player
        const entries = ps.map((p) => `<span class="resume-entry">${nameHtml(p.name)} ${p.outRound === null ? p.tokens : 'out'}</span>`).join('');
        btnResumeGame.innerHTML = `<span class="resume-title">Resume ↩️</span><span class="resume-list">${entries}</span>`;
      }
    } else {
      btnResumeGame.classList.add('hidden');
    }
  }

  // -------------------------------------------------------------
  // UI Rendering & Navigation
  // -------------------------------------------------------------
  // Fit-to-width labels: elements with class "fit" shrink their font until the text
  // fits on one line, down to data-fit-min px (default 12). Class "fit-ell" then
  // ellipsizes what still does not fit; without it the text wraps (balanced) instead.
  function fitText(el) {
    el.style.fontSize = '';
    el.classList.remove('fit-wrap');
    if (el.offsetParent === null) return;
    const cs = window.getComputedStyle(el);
    const base = parseFloat(cs.fontSize);
    const min = Math.min(base, parseFloat(el.getAttribute('data-fit-min')) || 12);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    let size = base;
    for (let pass = 0; pass < 4; pass++) {
      const avail = el.clientWidth - padX;
      const need = el.scrollWidth - padX;
      if (need <= avail + 0.5 || avail <= 0) break;
      size = Math.max(min, size * (avail / need) * 0.99);
      el.style.fontSize = size + 'px';
      if (size <= min) break;
    }
    if (el.scrollWidth > el.clientWidth + 0.5 && !el.classList.contains('fit-ell')) {
      el.classList.add('fit-wrap');
    }
  }

  function fitAll() {
    if (typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll('.fit').forEach(fitText);
  }
  if (typeof window.addEventListener === 'function') window.addEventListener('resize', fitAll);

  function switchScreen(screenName) {
    state.screen = screenName;
    saveGameState();

    // Toggle active screen
    Object.keys(screens).forEach((name) => {
      const el = screens[name];
      if (el) {
        if (name === screenName) {
          el.classList.add('active');
        } else {
          el.classList.remove('active');
        }
      }
    });

    // Scoreboard visibility: visible only on active gameplay screens
    const gameplayScreens = ['handoff', 'dare', 'timer', 'question', 'result'];
    if (gameplayScreens.includes(screenName)) {
      if (elScoreboard) elScoreboard.classList.remove('hidden');
      updateScoreboard();
    } else {
      if (elScoreboard) elScoreboard.classList.add('hidden');
    }

    if (screenName === 'home') {
      updateResumeButton();
    }
    if (screenName === 'setup' || screenName === 'dare') {
      updateSettingsUI();
    }
    fitAll();
  }

  // Draws up to maxCoins coins, then a "+N" label for the rest.
  function renderTokenCoins(container, count, maxCoins) {
    if (!container) return;
    container.innerHTML = '';
    const shown = maxCoins === undefined ? count : Math.min(count, maxCoins);
    for (let i = 0; i < shown; i++) {
      const coin = document.createElement('span');
      coin.className = 'token-icon';
      coin.textContent = '🪙';
      container.appendChild(coin);
    }
    if (shown < count) {
      const more = document.createElement('span');
      more.className = 'token-more';
      more.textContent = '+' + (count - shown);
      container.appendChild(more);
    }
  }

  let scoreboardCount = 0;

  // One card per player. The 2-player markup (ids, VS badge) is unchanged.
  function buildScoreboard(n) {
    if (!elScoreboard || scoreboardCount === n) return;
    scoreboardCount = n;
    const card = (k) => `
      <div class="score-card player-card" id="score-p${k}">
        <div class="player-header">
          <span class="player-name" id="score-name-p${k}">Player ${k}</span>
        </div>
        <div class="token-row" id="tokens-p${k}"></div>
        <div class="card-footer">
          <div class="token-count"><span id="count-p${k}">5</span> <span id="unit-p${k}">tokens</span></div>
          <span class="joker-badge" id="badge-p${k}">🎭 JOKER</span>
          <span class="out-badge" id="out-badge-p${k}">OUT</span>
        </div>
      </div>`;
    const cards = [];
    for (let k = 1; k <= n; k++) cards.push(card(k));
    elScoreboard.innerHTML = n === 2
      ? cards[0] + '\n<div class="vs-badge">VS</div>\n' + cards[1]
      : cards.join('');
    setClass(elScoreboard, 'compact', n > 2);
    setClass(elScoreboard, 'count-3', n === 3);
  }

  function updateScoreboard() {
    const n = state.players.length;
    buildScoreboard(n);
    const maxCoins = n > 2 ? 5 : 9;
    state.players.forEach((p, i) => {
      const k = i + 1;
      const name = document.getElementById('score-name-p' + k);
      const count = document.getElementById('count-p' + k);
      const unit = document.getElementById('unit-p' + k);
      const card = document.getElementById('score-p' + k);
      if (name) name.textContent = p.name;
      if (count) count.textContent = p.tokens;
      if (unit) unit.textContent = p.tokens === 1 ? 'token' : 'tokens';
      renderTokenCoins(document.getElementById('tokens-p' + k), p.tokens, maxCoins);
      setClass(card, 'is-joker', i === state.currentJoker);
      setClass(card, 'is-out', n > 2 && p.outRound !== null);
    });
  }

  function getActivePlayerIndices() {
    const indices = [];
    state.players.forEach((p, i) => { if (p.outRound === null) indices.push(i); });
    return indices;
  }

  function getWatcherIndices() {
    return getActivePlayerIndices().filter((i) => i !== state.currentJoker);
  }

  function getJokerName() {
    return state.players[state.currentJoker].name;
  }

  function getWatcherNames() {
    return getWatcherIndices().map((i) => state.players[i].name);
  }

  // Same list as joinNames, but each name is an unbreakable span so a hyphenated
  // name never splits across lines.
  // The comma sits inside the span so it never starts a line of its own.
  function joinNamesHtml(names) {
    const wrapped = names.map((n, i) => `<span class="nb">${escapeHtml(n)}${i < names.length - 2 ? ',' : ''}</span>`);
    if (wrapped.length <= 1) return wrapped.join('');
    return wrapped.slice(0, -1).join(' ') + ' and ' + wrapped[wrapped.length - 1];
  }

  // "A", "A and B", "A, B and C"
  function joinNames(names) {
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  // -------------------------------------------------------------
  // Flow Handlers
  // -------------------------------------------------------------
  function startNewGame(names, startingJokerIndex, startingTokens) {
    if (!Array.isArray(names) || names.length < 2 || names.length > 4) {
      throw new Error('A game needs 2 to 4 players');
    }
    ensureAudioContext();
    const tokens = startingTokens !== undefined ? startingTokens : settings.startingTokens;
    state.startingTokens = tokens;
    state.players = names.map((name, i) => ({
      name: String(name || '').trim() || `Player ${i + 1}`,
      tokens,
      skips: settings.skipsPerPlayer,
      outRound: null,
    }));
    state.currentJoker = Number.isInteger(startingJokerIndex) && startingJokerIndex >= 0 && startingJokerIndex < names.length ? startingJokerIndex : 0;
    state.round = 1;
    state.currentDare = null;
    state.winner = null;
    state.roundResult = null;
    state.startingSkips = settings.skipsPerPlayer;

    goToHandoff();
  }

  function goToHandoff() {
    if (roundIndicatorHandoff) roundIndicatorHandoff.textContent = `ROUND ${state.round}`;
    if (handoffJokerName) handoffJokerName.textContent = getJokerName();
    if (handoffTargetName) handoffTargetName.innerHTML = joinNamesHtml(getWatcherNames());

    switchScreen('handoff');
  }

  function updateSkipButton() {
    if (!btnSkipDare) return;
    const maxSkips = state.startingSkips !== undefined ? state.startingSkips : settings.skipsPerPlayer;
    if (maxSkips === 0) {
      btnSkipDare.classList.add('hidden');
      return;
    }
    btnSkipDare.classList.remove('hidden');

    const skipsLeft = state.players[state.currentJoker].skips;
    if (skipsLeft > 0) {
      btnSkipDare.disabled = false;
      btnSkipDare.textContent = `Skip this dare (${skipsLeft} left)`;
    } else {
      btnSkipDare.disabled = true;
      btnSkipDare.textContent = 'Skip used (0 left)';
    }
  }

  function skipDare() {
    const joker = state.players[state.currentJoker];
    if (joker.skips <= 0) return;

    joker.skips -= 1;

    // The skipped dare was already popped from the deck, so it remains discarded
    const { dare, remaining } = drawDare();
    state.currentDare = dare;

    if (dareCategory) dareCategory.textContent = categoryLabel(dare.category);
    if (deckCount) deckCount.textContent = `${remaining} remaining in deck`;
    if (dareText) dareText.textContent = dare.text;
    if (dareTargetName) dareTargetName.innerHTML = joinNamesHtml(getWatcherNames());

    updateSkipButton();
    saveGameState();
  }

  function showDare() {
    ensureAudioContext();
    const { dare, remaining } = drawDare();
    state.currentDare = dare;

    if (dareCategory) dareCategory.textContent = categoryLabel(dare.category);
    if (deckCount) deckCount.textContent = `${remaining} remaining in deck`;
    if (dareText) dareText.textContent = dare.text;
    if (dareTargetName) dareTargetName.innerHTML = joinNamesHtml(getWatcherNames());
    if (dareTimerGoal) dareTimerGoal.textContent = formatTimerDurationText(settings.timerDuration);
    if (btnStartTimer) btnStartTimer.textContent = `Start ${formatTimerButton(settings.timerDuration)} ⏱️`;

    updateSkipButton();
    switchScreen('dare');
  }

  function startTimer() {
    ensureAudioContext();
    clearInterval(timerInterval);
    const duration = settings.timerDuration;
    state.timerRemaining = duration;
    hasVibratedAt5 = false;
    lastTickedSecond = null;

    if (timerDareText) timerDareText.textContent = state.currentDare ? state.currentDare.text : '';
    if (timerSeconds) {
      timerSeconds.textContent = formatTimerRing(duration);
      timerSeconds.classList.toggle("long", duration >= 60);
      timerSeconds.classList.remove('pulsing');
    }
    if (timerProgress) {
      timerProgress.classList.remove('critical');
      timerProgress.style.strokeDashoffset = '0';
    }
    if (timerStatus) timerStatus.innerHTML = `MAKE ${joinNamesHtml(getWatcherNames().map((n) => n.toUpperCase()))} LAUGH!`;

    switchScreen('timer');

    timerEndTime = Date.now() + duration * 1000;
    timerInterval = setInterval(updateTimerTick, 100);
  }

  function formatTimerRing(seconds) {
    if (seconds >= 60) {
      return formatTimerDisplay(seconds);
    }
    return String(seconds);
  }

  function updateTimerTick() {
    const now = Date.now();
    const millisLeft = Math.max(0, timerEndTime - now);
    const secondsLeft = Math.ceil(millisLeft / 1000);
    const totalDuration = settings.timerDuration;

    state.timerRemaining = secondsLeft;
    if (timerSeconds) {
      timerSeconds.textContent = formatTimerRing(secondsLeft);
      timerSeconds.classList.toggle("long", secondsLeft >= 60);
    }

    // Progress circle
    const fraction = (totalDuration - millisLeft / 1000) / totalDuration;
    const offset = Math.min(CIRCLE_CIRCUMFERENCE, Math.max(0, fraction * CIRCLE_CIRCUMFERENCE));
    if (timerProgress) {
      timerProgress.style.strokeDashoffset = offset;
    }

    // Soft audio tick for last 5 seconds (5, 4, 3, 2, 1)
    if (secondsLeft <= 5 && secondsLeft > 0 && lastTickedSecond !== secondsLeft) {
      lastTickedSecond = secondsLeft;
      playTickSound();
    }

    // 5 seconds warning
    if (secondsLeft <= 5 && !hasVibratedAt5) {
      hasVibratedAt5 = true;
      vibrate(120);
      if (timerSeconds) timerSeconds.classList.add('pulsing');
      if (timerProgress) timerProgress.classList.add('critical');
    }

    // Time is up
    if (millisLeft <= 0) {
      clearInterval(timerInterval);
      vibrate(500);
      playTimesUpChime();
      finishTimer();
    }
  }

  // early is true only when the Joker tapped "Done Early"; the Done Early click
  // handler below passes it explicitly so a DOM event is never mistaken for it.
  function finishTimer(early) {
    clearInterval(timerInterval);
    state.endedEarly = early === true;
    renderQuestion();
    switchScreen('question');
  }

  let laughToggleButtons = {};

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // One watcher: the Yes/No question. Several watchers: a toggle per watcher plus Confirm.
  function renderQuestion() {
    const watchers = getWatcherIndices();
    const multi = watchers.length > 1;
    if (questionIcon) questionIcon.textContent = state.endedEarly === true ? '👍 Dare Done!' : "⏱️ Time's Up!";
    if (questionTargetName) questionTargetName.textContent = joinNames(getWatcherNames());
    setClass(questionBinary, 'hidden', multi);
    setClass(questionTitleBinary, 'hidden', multi);
    setClass(questionSubtitleBinary, 'hidden', multi);
    setClass(questionMulti, 'hidden', !multi);
    setClass(questionTitleMulti, 'hidden', !multi);
    setClass(questionSubtitleMulti, 'hidden', !multi);
    laughToggleButtons = {};
    if (!laughToggles) return;
    laughToggles.innerHTML = '';
    if (!multi) return;
    watchers.forEach((i) => {
      const btn = document.createElement('button');
      btn.id = 'laugh-toggle-' + i;
      btn.className = 'laugh-toggle';
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = `<span class="laugh-toggle-emoji">😂</span><span class="laugh-toggle-name fit fit-ell" data-fit-min="12">${escapeHtml(state.players[i].name)}</span>`;
      btn.addEventListener('click', () => {
        const on = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(on));
        setClass(btn, 'pressed', on);
      });
      laughToggleButtons[i] = btn;
      laughToggles.appendChild(btn);
    });
  }

  function confirmLaughs() {
    if (!laughToggles) return;
    const laughers = getWatcherIndices().filter((i) => {
      const btn = laughToggleButtons[i];
      return btn && btn.getAttribute('aria-pressed') === 'true';
    });
    handleAnswer(laughers);
  }

  // Fills the result screen from state.roundResult (also used when resuming).
  function renderResult() {
    const laughers = (state.roundResult && state.roundResult.laughers) || [];
    const jokerName = getJokerName();
    // In a 2-player game the win screen follows straight away, so no "is out" line there.
    const wentOut = state.players.length > 2
      ? laughers.filter((i) => state.players[i].outRound === state.round)
      : [];
    setClass(resultCard, 'dense', laughers.length > 1 || wentOut.length > 0);
    if (resultOut) {
      resultOut.innerHTML = wentOut
        .map((i) => `<p class="result-out-line">${escapeHtml(state.players[i].name)} is out!</p>`)
        .join('');
    }
    if (laughers.length > 0) {
      const names = laughers.map((i) => state.players[i].name);
      const laughNames = joinNames(names);
      const n = laughers.length;
      if (resultIcon) resultIcon.textContent = '😂';
      if (resultHeadline) resultHeadline.textContent = 'THEY LAUGHED!';
      if (transferAnim) transferAnim.classList.remove('hidden');
      setClass(transferAnim, 'multi', n > 1);
      if (transferFrom) {
        transferFrom.innerHTML = n > 1
          ? names.map((nm) => `<span class="transfer-name fit fit-ell">${escapeHtml(nm)}</span><div class="token-coin minus">-1 🪙</div>`).join('')
          : `<span class="fit fit-ell" id="transfer-from-name">${escapeHtml(laughNames)}</span><div class="token-coin minus">-1 🪙</div>`;
      }
      if (transferTo) transferTo.innerHTML = `<span class="fit fit-ell" id="transfer-to-name">${escapeHtml(jokerName)}</span><div class="token-coin plus">+${n} 🪙</div>`;
      if (resultDesc) resultDesc.innerHTML = `${joinNamesHtml([jokerName])} steals ${n === 1 ? '1 Laugh Token' : n + ' Laugh Tokens'} from ${joinNamesHtml(names)}!`;
    } else {
      // Straight face: no transfer, hide transfer animation
      if (resultIcon) resultIcon.textContent = '😐';
      if (resultHeadline) resultHeadline.textContent = 'POKER FACE!';
      if (transferAnim) transferAnim.classList.add('hidden');
      if (resultDesc) resultDesc.innerHTML = `${joinNamesHtml(getWatcherNames())} kept a straight face! No tokens exchanged.`;
    }
  }

  function handleAnswer(laughers) {
    const watchers = getWatcherIndices();
    const valid = [];
    (laughers || []).forEach((i) => {
      if (watchers.includes(i) && !valid.includes(i)) valid.push(i);
    });

    state.roundResult = { laughers: valid };

    // Every laughing watcher gives 1 token to the Joker
    valid.forEach((i) => {
      const watcher = state.players[i];
      watcher.tokens -= 1;
      state.players[state.currentJoker].tokens += 1;
      if (watcher.tokens <= 0) watcher.outRound = state.round;
    });

    renderResult();
    switchScreen('result');
  }

  function handleNextRound() {
    const active = getActivePlayerIndices();
    if (active.length <= 1) {
      handleGameOver();
      return;
    }

    // Joker passes to the next player still in, in setup order, wrapping
    const n = state.players.length;
    let next = state.currentJoker;
    do {
      next = (next + 1) % n;
    } while (state.players[next].outRound !== null);
    state.currentJoker = next;
    state.round += 1;
    state.roundResult = null;

    goToHandoff();
  }

  // Player indices: winner first, then by outRound descending, ties in setup order
  function getFinalRanking() {
    const order = state.players.map((_, i) => i);
    const key = (i) => (state.players[i].outRound === null ? Infinity : state.players[i].outRound);
    order.sort((a, b) => (key(b) - key(a)) || (a - b));
    return order;
  }

  function handleGameOver() {
    const ranking = getFinalRanking();
    const winnerIndex = ranking[0];
    const winner = state.players[winnerIndex].name;
    state.winner = winner;

    if (winnerName) winnerName.textContent = winner;

    if (state.players.length === 2) {
      const loser = state.players[ranking[1]].name;
      if (winReason) winReason.textContent = `${loser} ran out of Laugh Tokens!`;
      if (finalScoreBox) finalScoreBox.innerHTML = finalScoreTwoPlayerHTML;
      setClass(finalScoreBox, 'list', false);
      state.players.forEach((p, i) => {
        const k = i + 1;
        const nameEl = document.getElementById('final-name-p' + k);
        const tokensEl = document.getElementById('final-tokens-p' + k);
        const cardEl = document.getElementById('final-p' + k);
        if (nameEl) nameEl.textContent = p.name;
        if (tokensEl) tokensEl.textContent = `${p.tokens} 🪙`;
        if (cardEl) cardEl.className = winnerIndex === i ? 'final-player winner' : 'final-player loser';
      });
    } else {
      if (winReason) winReason.textContent = 'Last one standing!';
      if (finalScoreBox) {
        finalScoreBox.innerHTML = '';
        setClass(finalScoreBox, 'list', true);
        const outKey = (i) => (state.players[i].outRound === null ? Infinity : state.players[i].outRound);
        ranking.forEach((i, pos) => {
          const tied = pos > 0 && (outKey(ranking[pos - 1]) === outKey(i) || (pos + 1 < ranking.length && outKey(ranking[pos + 1]) === outKey(i)));
          const card = document.createElement('div');
          card.className = i === winnerIndex ? 'final-player winner' : 'final-player loser';
          const nm = document.createElement('div');
          nm.className = 'final-name';
          const nmText = document.createElement('span');
          nmText.className = 'final-name-text fit fit-ell';
          nmText.setAttribute('data-fit-min', '11');
          nmText.textContent = state.players[i].name;
          nm.appendChild(nmText);
          if (tied) {
            const t = document.createElement('span');
            t.className = 'final-tied';
            t.textContent = 'tied';
            nm.appendChild(t);
          }
          const tk = document.createElement('div');
          tk.className = 'final-tokens';
          tk.textContent = `${state.players[i].tokens} 🪙`;
          card.appendChild(nm);
          card.appendChild(tk);
          finalScoreBox.appendChild(card);
        });
      }
    }

    clearSavedGame();
    vibrate(600);
    switchScreen('win');
  }

  // -------------------------------------------------------------
  // Back Button Navigation / Resiliency
  // -------------------------------------------------------------
  window.onAndroidBack = function () {
    // If modal is currently open, just close it
    if (modalQuit && !modalQuit.classList.contains('hidden')) {
      modalQuit.classList.add('hidden');
      return true;
    }

    // From Home: exit the app
    if (state.screen === 'home') {
      return false; // let Android shell exit
    }

    // From Setup: go back to Home
    if (state.screen === 'setup') {
      switchScreen('home');
      return true;
    }

    // From Settings: return to wherever it was opened from
    if (state.screen === 'settings') {
      switchScreen(settingsReturnScreen || 'home');
      return true;
    }

    // From Win: go to Home
    if (state.screen === 'win') {
      switchScreen('home');
      return true;
    }

    // Mid-game: prompt user so game is not lost accidentally
    if (modalQuit) modalQuit.classList.remove('hidden');
    return true; // consumed
  };

  if (btnModalCancel) {
    btnModalCancel.addEventListener('click', () => {
      if (modalQuit) modalQuit.classList.add('hidden');
    });
  }

  if (btnModalConfirm) {
    btnModalConfirm.addEventListener('click', () => {
      if (modalQuit) modalQuit.classList.add('hidden');
      clearInterval(timerInterval);
      clearSavedGame();
      switchScreen('home');
    });
  }

  // -------------------------------------------------------------
  // Event Listeners
  // -------------------------------------------------------------
  let selectedStartingJoker = 0;
  let setupPlayerCount = 2;

  function setClass(el, cls, on) {
    if (el) el.classList[on ? 'add' : 'remove'](cls);
  }

  // Show only the name inputs and Joker pills in use. A Joker pick beyond the
  // new count falls back to player 1.
  function setPlayerCount(n) {
    if (n !== 2 && n !== 3 && n !== 4) return;
    setupPlayerCount = n;
    if (selectedStartingJoker >= n) selectedStartingJoker = 0;
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const used = i < n;
      setClass(setupGroups[i], 'hidden', !used);
      setClass(setupPills[i], 'hidden', !used);
      setClass(setupPills[i], 'selected', i === selectedStartingJoker);
    }
    Object.keys(countButtons).forEach((k) => {
      setClass(countButtons[k], 'selected', Number(k) === n);
    });
    setClass(jokerPillsEl, 'multi', n > 2);
    setClass(document.getElementById('screen-setup'), 'multi', n > 2);
    fitAll();
  }

  Object.keys(countButtons).forEach((k) => {
    if (countButtons[k]) countButtons[k].addEventListener('click', () => setPlayerCount(Number(k)));
  });

  setupPills.forEach((pill, i) => {
    if (!pill) return;
    pill.addEventListener('click', () => {
      selectedStartingJoker = i;
      setupPills.forEach((p, j) => setClass(p, 'selected', j === i));
    });
  });

  // Dynamic pill labels as players type
  setupInputs.forEach((input, i) => {
    if (!input) return;
    input.addEventListener('input', () => {
      if (setupPills[i]) setupPills[i].textContent = input.value.trim() || `Player ${i + 1}`;
      fitAll();
    });
  });

  // Home Screen Listeners
  if (btnHomePlay) {
    btnHomePlay.addEventListener('click', () => {
      switchScreen('setup');
    });
  }

  if (btnHomeSettings) {
    btnHomeSettings.addEventListener('click', () => {
      openSettings('home');
    });
  }

  // Setup Screen Navigation
  if (btnSetupBack) {
    btnSetupBack.addEventListener('click', () => {
      switchScreen('home');
    });
  }

  if (btnSetupSettings) {
    btnSetupSettings.addEventListener('click', () => {
      openSettings('setup');
    });
  }

  if (btnStartGame) {
    btnStartGame.addEventListener('click', () => {
      const names = setupInputs.slice(0, setupPlayerCount).map((input, i) => (input ? input.value : `Player ${i + 1}`));
      startNewGame(names, selectedStartingJoker, settings.startingTokens);
    });
  }

  // Handoff Screen Gear Button
  if (btnHandoffSettings) {
    btnHandoffSettings.addEventListener('click', () => {
      openSettings('handoff');
    });
  }

  // Settings Screen Listeners
  if (btnSettingsBack) {
    btnSettingsBack.addEventListener('click', () => {
      switchScreen(settingsReturnScreen || 'home');
    });
  }

  if (settingTimer) {
    settingTimer.addEventListener('input', () => {
      const val = parseInt(settingTimer.value, 10);
      settings.timerDuration = val;
      if (settingTimerVal) settingTimerVal.textContent = formatTimerDisplay(val);
      saveSettings();
      updateSettingsUI();
    });
  }

  if (settingTokens) {
    settingTokens.addEventListener('input', () => {
      const val = parseInt(settingTokens.value, 10);
      settings.startingTokens = val;
      if (settingTokensVal) settingTokensVal.textContent = val;
      saveSettings();
      updateSettingsUI();
    });
  }

  if (settingVibration) {
    settingVibration.addEventListener('change', () => {
      settings.vibration = settingVibration.checked;
      saveSettings();
    });
  }

  if (settingSound) {
    settingSound.addEventListener('change', () => {
      settings.sound = settingSound.checked;
      saveSettings();
      if (settings.sound) {
        ensureAudioContext();
      }
    });
  }

  // Category toggle checkboxes
  Object.keys(catCheckboxMap).forEach((cat) => {
    const cb = catCheckboxMap[cat];
    if (cb) {
      cb.addEventListener('change', () => {
        const activeCount = Object.keys(settings.categories).filter((c) => settings.categories[c]).length;
        if (!cb.checked && activeCount <= 1) {
          // Cannot disable the last category!
          cb.checked = true;
          settings.categories[cat] = true;
          if (categoryHint) categoryHint.classList.remove('hidden');
          return;
        }

        settings.categories[cat] = cb.checked;
        saveSettings();
        updateSettingsUI();
      });
    }
  });

  // Skips selector buttons
  for (let i = 0; i <= 3; i++) {
    const btn = document.getElementById(`setting-skips-${i}`);
    if (btn) {
      btn.addEventListener('click', () => {
        settings.skipsPerPlayer = i;
        saveSettings();
        updateSettingsUI();
      });
    }
  }

  // Reset Dare Deck Button
  if (btnResetDeck) {
    btnResetDeck.addEventListener('click', () => {
      if (btnResetDeck.dataset.confirming === 'true') {
        // Confirmed!
        clearTimeout(resetDeckConfirmTimeout);
        btnResetDeck.dataset.confirming = 'false';
        btnResetDeck.textContent = 'Reset Dare Deck 🔄';
        resetDeck();
        if (resetDeckFeedback) {
          resetDeckFeedback.textContent = `Dare deck reshuffled! (${window.DARES_DATA.length} dares ready)`;
          resetDeckFeedback.classList.remove('hidden');
          setTimeout(() => {
            resetDeckFeedback.classList.add('hidden');
          }, 3000);
        }
      } else {
        btnResetDeck.dataset.confirming = 'true';
        btnResetDeck.textContent = 'Are you sure? Tap again to confirm ⚠️';
        resetDeckConfirmTimeout = setTimeout(() => {
          btnResetDeck.dataset.confirming = 'false';
          btnResetDeck.textContent = 'Reset Dare Deck 🔄';
        }, 3000);
      }
    });
  }

  function resumeGame() {
    const saved = loadGameState();
    if (!saved) return;

    state = saved;

    // Resuming while countdown was running lands on dare screen with "Start 30s", not auto-timer
    if (state.screen === 'timer') {
      state.screen = 'dare';
    }

    // Refresh UI for resumed screen
    switch (state.screen) {
      case 'handoff':
        if (roundIndicatorHandoff) roundIndicatorHandoff.textContent = `ROUND ${state.round}`;
        if (handoffJokerName) handoffJokerName.textContent = getJokerName();
        if (handoffTargetName) handoffTargetName.innerHTML = joinNamesHtml(getWatcherNames());
        break;
      case 'dare':
        if (state.currentDare) {
          if (dareCategory) dareCategory.textContent = categoryLabel(state.currentDare.category);
          if (dareText) dareText.textContent = state.currentDare.text;
          if (dareTargetName) dareTargetName.innerHTML = joinNamesHtml(getWatcherNames());
          const deck = getDeck();
          const remainingMatching = deck.filter((d) => isCategoryEnabled(d.category)).length;
          if (deckCount) deckCount.textContent = `${remainingMatching} remaining in deck`;
          if (dareTimerGoal) dareTimerGoal.textContent = formatTimerDurationText(settings.timerDuration);
          if (btnStartTimer) btnStartTimer.textContent = `Start ${formatTimerButton(settings.timerDuration)} ⏱️`;
          updateSkipButton();
        }
        break;
      case 'question':
        renderQuestion();
        break;
      case 'result':
        if (state.roundResult) renderResult();
        break;
    }

    switchScreen(state.screen);
  }

  if (btnResumeGame) btnResumeGame.addEventListener('click', resumeGame);
  if (btnShowDare) btnShowDare.addEventListener('click', showDare);
  if (btnSkipDare) btnSkipDare.addEventListener('click', skipDare);
  if (btnStartTimer) btnStartTimer.addEventListener('click', startTimer);
  if (btnDoneEarly) btnDoneEarly.addEventListener('click', () => finishTimer(true));

  if (btnAnswerYes) btnAnswerYes.addEventListener('click', () => handleAnswer(getWatcherIndices()));
  if (btnConfirmLaughs) btnConfirmLaughs.addEventListener('click', confirmLaughs);
  if (btnAnswerNo) btnAnswerNo.addEventListener('click', () => handleAnswer([]));

  if (btnNextRound) btnNextRound.addEventListener('click', handleNextRound);

  if (btnPlayAgain) {
    btnPlayAgain.addEventListener('click', () => {
      startNewGame(state.players.map((p) => p.name), 0, state.startingTokens || settings.startingTokens);
    });
  }

  if (btnNewGame) {
    btnNewGame.addEventListener('click', () => {
      switchScreen('setup');
    });
  }

  if (btnWinHome) {
    btnWinHome.addEventListener('click', () => {
      switchScreen('home');
    });
  }

  // Initialize
  function init() {
    loadSettings();
    updateSettingsUI();
    updateResumeButton();
    setPlayerCount(setupPlayerCount);
    if (modalQuit) modalQuit.classList.add('hidden');
    switchScreen('home');
  }

  init();

  // Expose state and functions for testing
  window.__ylyo = {
    getState: () => state,
    setState: (newState) => { Object.assign(state, newState); saveGameState(); },
    getSettings: () => settings,
    updateSettings,
    openSettings,
    startNewGame,
    setPlayerCount,
    showDare,
    skipDare,
    startTimer,
    finishTimer,
    handleAnswer,
    handleNextRound,
    getActivePlayerIndices,
    renderTokenCoins,
    getWatcherIndices,
    getFinalRanking,
    migrateSavedState,
    resumeGame,
    switchScreen,
    getDeck,
    resetDeck,
    init,
  };
})();
