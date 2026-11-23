// You Laugh You're Out - Main Game Logic

(function () {
  'use strict';
  const CATEGORY_EMOJI = { Movement: "🏃", Animals: "🐱", Interaction: "🤝", Vocal: "🗣️", Scenarios: "🎬", Facial: "🤪" };
  function categoryLabel(cat) {
    return `${CATEGORY_EMOJI[cat] || "🎭"} ${cat || "Dare"}`;
  }

  // Storage Keys
  const STORAGE_KEY_DECK = 'ylyo_deck_v1';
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
  const elScoreP1 = document.getElementById('score-p1');
  const elScoreP2 = document.getElementById('score-p2');
  const elScoreNameP1 = document.getElementById('score-name-p1');
  const elScoreNameP2 = document.getElementById('score-name-p2');
  const elCountP1 = document.getElementById('count-p1');
  const elCountP2 = document.getElementById('count-p2');
  const elTokensP1 = document.getElementById('tokens-p1');
  const elTokensP2 = document.getElementById('tokens-p2');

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
  const inputP1 = document.getElementById('input-p1');
  const inputP2 = document.getElementById('input-p2');
  const pickJokerP1 = document.getElementById('pick-joker-p1');
  const pickJokerP2 = document.getElementById('pick-joker-p2');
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
  const btnDoneEarly = document.getElementById('btn-done-early');

  // Question screen
  const questionTargetName = document.getElementById('question-target-name');
  const btnAnswerYes = document.getElementById('btn-answer-yes');
  const btnAnswerNo = document.getElementById('btn-answer-no');

  // Result screen
  const resultIcon = document.getElementById('result-icon');
  const resultHeadline = document.getElementById('result-headline');
  const transferAnim = document.getElementById('transfer-anim');
  const transferFrom = document.getElementById('transfer-from');
  const transferFromName = document.getElementById('transfer-from-name');
  const transferTo = document.getElementById('transfer-to');
  const transferToName = document.getElementById('transfer-to-name');
  const resultDesc = document.getElementById('result-desc');
  const btnNextRound = document.getElementById('btn-next-round');

  // Win screen
  const winnerName = document.getElementById('winner-name');
  const winReason = document.getElementById('win-reason');
  const finalNameP1 = document.getElementById('final-name-p1');
  const finalNameP2 = document.getElementById('final-name-p2');
  const finalTokensP1 = document.getElementById('final-tokens-p1');
  const finalTokensP2 = document.getElementById('final-tokens-p2');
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
    p1Name: 'Player 1',
    p2Name: 'Player 2',
    startingTokens: DEFAULT_SETTINGS.startingTokens,
    p1Tokens: DEFAULT_SETTINGS.startingTokens,
    p2Tokens: DEFAULT_SETTINGS.startingTokens,
    currentJoker: 1, // 1 or 2
    round: 1,
    currentDare: null,
    timerRemaining: DEFAULT_SETTINGS.timerDuration,
    roundResult: null, // { laughed: boolean }
    winner: null,
    p1Skips: DEFAULT_SETTINGS.skipsPerPlayer,
    p2Skips: DEFAULT_SETTINGS.skipsPerPlayer,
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
      dareTip.innerHTML = `🎯 Goal: Make <strong id="dare-target-name">${getTargetName()}</strong> laugh within <strong id="dare-timer-goal">${formatTimerDurationText(settings.timerDuration)}</strong>!`;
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

          // Add new dares that are not yet in the deck
          const newDares = allDares.filter((d) => !existingIds.has(d.id));
          if (newDares.length > 0) {
            migratedDeck.unshift(...shuffle(newDares));
          }

          if (migratedDeck.length > 0) {
            saveDeck(migratedDeck);
            return migratedDeck;
          }
        }
      }
    } catch (e) {
      console.error('Error reading deck from storage', e);
    }
    const freshDeck = shuffle(allDares);
    saveDeck(freshDeck);
    return freshDeck;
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

  function loadGameState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_GAME);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.p1Tokens !== undefined && parsed.p2Tokens !== undefined) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Error loading game state', e);
    }
    return null;
  }

  function updateResumeButton() {
    if (!btnResumeGame) return;
    const saved = loadGameState();
    if (saved && saved.screen && saved.screen !== 'home' && saved.screen !== 'setup' && saved.screen !== 'win' && saved.p1Tokens > 0 && saved.p2Tokens > 0) {
      btnResumeGame.classList.remove('hidden');
      const p1 = saved.p1Name || 'Player 1';
      const p2 = saved.p2Name || 'Player 2';
      btnResumeGame.textContent = `Resume: ${p1} ${saved.p1Tokens} – ${saved.p2Tokens} ${p2} ↩️`;
    } else {
      btnResumeGame.classList.add('hidden');
    }
  }

  // -------------------------------------------------------------
  // UI Rendering & Navigation
  // -------------------------------------------------------------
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
  }

  function renderTokenCoins(container, count) {
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const coin = document.createElement('span');
      coin.className = 'token-icon';
      coin.textContent = '🪙';
      container.appendChild(coin);
    }
  }

  function updateScoreboard() {
    if (elScoreNameP1) elScoreNameP1.textContent = state.p1Name;
    if (elScoreNameP2) elScoreNameP2.textContent = state.p2Name;
    if (elCountP1) elCountP1.textContent = state.p1Tokens;
    if (elCountP2) elCountP2.textContent = state.p2Tokens;

    const unitP1 = document.getElementById('unit-p1');
    const unitP2 = document.getElementById('unit-p2');
    if (unitP1) unitP1.textContent = state.p1Tokens === 1 ? 'token' : 'tokens';
    if (unitP2) unitP2.textContent = state.p2Tokens === 1 ? 'token' : 'tokens';

    renderTokenCoins(elTokensP1, state.p1Tokens);
    renderTokenCoins(elTokensP2, state.p2Tokens);

    if (state.currentJoker === 1) {
      if (elScoreP1) elScoreP1.classList.add('is-joker');
      if (elScoreP2) elScoreP2.classList.remove('is-joker');
    } else {
      if (elScoreP1) elScoreP1.classList.remove('is-joker');
      if (elScoreP2) elScoreP2.classList.add('is-joker');
    }
  }

  function getJokerName() {
    return state.currentJoker === 1 ? state.p1Name : state.p2Name;
  }

  function getTargetName() {
    return state.currentJoker === 1 ? state.p2Name : state.p1Name;
  }

  // -------------------------------------------------------------
  // Flow Handlers
  // -------------------------------------------------------------
  function startNewGame(p1, p2, startingJoker, startingTokens) {
    ensureAudioContext();
    state.p1Name = (p1 || 'Player 1').trim() || 'Player 1';
    state.p2Name = (p2 || 'Player 2').trim() || 'Player 2';
    const tokens = startingTokens !== undefined ? startingTokens : settings.startingTokens;
    state.startingTokens = tokens;
    state.p1Tokens = tokens;
    state.p2Tokens = tokens;
    state.currentJoker = startingJoker || 1;
    state.round = 1;
    state.currentDare = null;
    state.winner = null;
    state.roundResult = null;
    state.p1Skips = settings.skipsPerPlayer;
    state.p2Skips = settings.skipsPerPlayer;
    state.startingSkips = settings.skipsPerPlayer;

    goToHandoff();
  }

  function goToHandoff() {
    if (roundIndicatorHandoff) roundIndicatorHandoff.textContent = `ROUND ${state.round}`;
    if (handoffJokerName) handoffJokerName.textContent = getJokerName();
    if (handoffTargetName) handoffTargetName.textContent = getTargetName();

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

    const skipsLeft = state.currentJoker === 1 ? state.p1Skips : state.p2Skips;
    if (skipsLeft > 0) {
      btnSkipDare.disabled = false;
      btnSkipDare.textContent = `Skip this dare (${skipsLeft} left)`;
    } else {
      btnSkipDare.disabled = true;
      btnSkipDare.textContent = 'Skip used (0 left)';
    }
  }

  function skipDare() {
    const skipsLeft = state.currentJoker === 1 ? state.p1Skips : state.p2Skips;
    if (skipsLeft <= 0) return;

    if (state.currentJoker === 1) {
      state.p1Skips -= 1;
    } else {
      state.p2Skips -= 1;
    }

    // The skipped dare was already popped from the deck, so it remains discarded
    const { dare, remaining } = drawDare();
    state.currentDare = dare;

    if (dareCategory) dareCategory.textContent = categoryLabel(dare.category);
    if (deckCount) deckCount.textContent = `${remaining} remaining in deck`;
    if (dareText) dareText.textContent = dare.text;
    if (dareTargetName) dareTargetName.textContent = getTargetName();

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
    if (dareTargetName) dareTargetName.textContent = getTargetName();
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
    if (timerStatus) timerStatus.textContent = `MAKE ${getTargetName().toUpperCase()} LAUGH!`;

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

  function finishTimer() {
    clearInterval(timerInterval);
    if (questionTargetName) questionTargetName.textContent = getTargetName();
    switchScreen('question');
  }

  function handleAnswer(laughed) {
    const jokerNum = state.currentJoker;
    const targetNum = jokerNum === 1 ? 2 : 1;
    const jokerName = getJokerName();
    const targetName = getTargetName();

    state.roundResult = { laughed };

    if (laughed) {
      // Transfer 1 token from Target to Joker
      if (jokerNum === 1) {
        state.p1Tokens += 1;
        state.p2Tokens -= 1;
      } else {
        state.p2Tokens += 1;
        state.p1Tokens -= 1;
      }

      if (resultIcon) resultIcon.textContent = '😂';
      if (resultHeadline) resultHeadline.textContent = 'THEY LAUGHED!';
      if (transferAnim) transferAnim.classList.remove('hidden');
      if (transferFromName) transferFromName.textContent = targetName;
      if (transferToName) transferToName.textContent = jokerName;
      if (transferFrom) transferFrom.innerHTML = `<span id="transfer-from-name">${targetName}</span><div class="token-coin minus">-1 🪙</div>`;
      if (transferTo) transferTo.innerHTML = `<span id="transfer-to-name">${jokerName}</span><div class="token-coin plus">+1 🪙</div>`;
      if (resultDesc) resultDesc.textContent = `${jokerName} steals 1 Laugh Token from ${targetName}!`;
    } else {
      // Straight face: no transfer, hide transfer animation
      if (resultIcon) resultIcon.textContent = '😐';
      if (resultHeadline) resultHeadline.textContent = 'POKER FACE!';
      if (transferAnim) transferAnim.classList.add('hidden');
      if (resultDesc) resultDesc.textContent = `${targetName} kept a straight face! No tokens exchanged.`;
    }

    switchScreen('result');
  }

  function handleNextRound() {
    // Check win condition: game ends when a player hits 0 tokens
    if (state.p1Tokens <= 0 || state.p2Tokens <= 0) {
      handleGameOver();
      return;
    }

    // Roles swap: the other player becomes Joker
    state.currentJoker = state.currentJoker === 1 ? 2 : 1;
    state.round += 1;

    goToHandoff();
  }

  function handleGameOver() {
    const p1Won = state.p1Tokens > state.p2Tokens;
    const winner = p1Won ? state.p1Name : state.p2Name;
    const loser = p1Won ? state.p2Name : state.p1Name;

    state.winner = winner;

    if (winnerName) winnerName.textContent = winner;
    if (winReason) winReason.textContent = `${loser} ran out of Laugh Tokens!`;

    if (finalNameP1) finalNameP1.textContent = state.p1Name;
    if (finalNameP2) finalNameP2.textContent = state.p2Name;
    if (finalTokensP1) finalTokensP1.textContent = `${state.p1Tokens} 🪙`;
    if (finalTokensP2) finalTokensP2.textContent = `${state.p2Tokens} 🪙`;

    const elP1Card = document.getElementById('final-p1');
    const elP2Card = document.getElementById('final-p2');
    if (elP1Card && elP2Card) {
      if (p1Won) {
        elP1Card.className = 'final-player winner';
        elP2Card.className = 'final-player loser';
      } else {
        elP1Card.className = 'final-player loser';
        elP2Card.className = 'final-player winner';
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
  let selectedStartingJoker = 1;

  if (pickJokerP1) {
    pickJokerP1.addEventListener('click', () => {
      selectedStartingJoker = 1;
      pickJokerP1.classList.add('selected');
      if (pickJokerP2) pickJokerP2.classList.remove('selected');
    });
  }

  if (pickJokerP2) {
    pickJokerP2.addEventListener('click', () => {
      selectedStartingJoker = 2;
      pickJokerP2.classList.add('selected');
      if (pickJokerP1) pickJokerP1.classList.remove('selected');
    });
  }

  // Dynamic pill labels as player types
  if (inputP1) {
    inputP1.addEventListener('input', () => {
      const val = inputP1.value.trim() || 'Player 1';
      if (pickJokerP1) pickJokerP1.textContent = val;
    });
  }

  if (inputP2) {
    inputP2.addEventListener('input', () => {
      const val = inputP2.value.trim() || 'Player 2';
      if (pickJokerP2) pickJokerP2.textContent = val;
    });
  }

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
      const p1 = inputP1 ? inputP1.value : 'Player 1';
      const p2 = inputP2 ? inputP2.value : 'Player 2';
      startNewGame(p1, p2, selectedStartingJoker, settings.startingTokens);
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
        if (handoffTargetName) handoffTargetName.textContent = getTargetName();
        break;
      case 'dare':
        if (state.currentDare) {
          if (dareCategory) dareCategory.textContent = categoryLabel(state.currentDare.category);
          if (dareText) dareText.textContent = state.currentDare.text;
          if (dareTargetName) dareTargetName.textContent = getTargetName();
          const deck = getDeck();
          const remainingMatching = deck.filter((d) => isCategoryEnabled(d.category)).length;
          if (deckCount) deckCount.textContent = `${remainingMatching} remaining in deck`;
          if (dareTimerGoal) dareTimerGoal.textContent = formatTimerDurationText(settings.timerDuration);
          if (btnStartTimer) btnStartTimer.textContent = `Start ${formatTimerButton(settings.timerDuration)} ⏱️`;
          updateSkipButton();
        }
        break;
      case 'question':
        if (questionTargetName) questionTargetName.textContent = getTargetName();
        break;
      case 'result':
        if (state.roundResult) {
          const targetName = getTargetName();
          const jokerName = getJokerName();
          if (state.roundResult.laughed) {
            if (resultIcon) resultIcon.textContent = '😂';
            if (resultHeadline) resultHeadline.textContent = 'THEY LAUGHED!';
            if (transferAnim) transferAnim.classList.remove('hidden');
            if (transferFrom) transferFrom.innerHTML = `<span id="transfer-from-name">${targetName}</span><div class="token-coin minus">-1 🪙</div>`;
            if (transferTo) transferTo.innerHTML = `<span id="transfer-to-name">${jokerName}</span><div class="token-coin plus">+1 🪙</div>`;
            if (resultDesc) resultDesc.textContent = `${jokerName} steals 1 Laugh Token from ${targetName}!`;
          } else {
            if (resultIcon) resultIcon.textContent = '😐';
            if (resultHeadline) resultHeadline.textContent = 'POKER FACE!';
            if (transferAnim) transferAnim.classList.add('hidden');
            if (resultDesc) resultDesc.textContent = `${targetName} kept a straight face! No tokens exchanged.`;
          }
        }
        break;
    }

    switchScreen(state.screen);
  }

  if (btnResumeGame) btnResumeGame.addEventListener('click', resumeGame);
  if (btnShowDare) btnShowDare.addEventListener('click', showDare);
  if (btnSkipDare) btnSkipDare.addEventListener('click', skipDare);
  if (btnStartTimer) btnStartTimer.addEventListener('click', startTimer);
  if (btnDoneEarly) btnDoneEarly.addEventListener('click', finishTimer);

  if (btnAnswerYes) btnAnswerYes.addEventListener('click', () => handleAnswer(true));
  if (btnAnswerNo) btnAnswerNo.addEventListener('click', () => handleAnswer(false));

  if (btnNextRound) btnNextRound.addEventListener('click', handleNextRound);

  if (btnPlayAgain) {
    btnPlayAgain.addEventListener('click', () => {
      startNewGame(state.p1Name, state.p2Name, 1, state.startingTokens || settings.startingTokens);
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
    showDare,
    skipDare,
    startTimer,
    finishTimer,
    handleAnswer,
    handleNextRound,
    resumeGame,
    switchScreen,
    getDeck,
    resetDeck,
    init,
  };
})();
