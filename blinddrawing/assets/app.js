// Blind Drawing - Main Game Logic
// Offline Party Game

(function () {
  'use strict';

  // -----------------------------------------------------------------
  // Storage Keys & Defaults
  // -----------------------------------------------------------------
  const STORAGE_KEY_SETTINGS = 'blinddrawing_settings_v1';
  const STORAGE_KEY_PLAYERS = 'blinddrawing_players_v1';
  const STORAGE_KEY_PREFS = 'blinddrawing_prefs_v1';

  const DEFAULT_PLAYERS = ['Alex', 'Sam', 'Taylor', 'Jordan'];
  const PLAYER_COLORS = [
    '#FF3366', '#3A86FF', '#06D6A0', '#FFD23F', 
    '#8338EC', '#FF6B35', '#FF007F', '#00C49F',
    '#4D96FF', '#6BCB77', '#FFD93D', '#FF6B6B'
  ];

  // -----------------------------------------------------------------
  // Settings Schema (persisted in localStorage, apply to the next game)
  // -----------------------------------------------------------------
  const PREF_DEFAULTS = {
    timerDuration: 60,
    hints: 'late',
    countdown: 3,
    mix: 'normal',
    twists: 'rare',
    chaos: 'some',
    skips: 1,
    halfPoint: true,
    drawerScores: true,
    sound: true,
    volume: 80,
    vibration: true,
    ticks: true,
  };

  // Challenge mix presets (percent weights)
  const MIX_PRESETS = {
    chill:  { eyes: 55, hand: 45, both: 0 },
    normal: { eyes: 45, hand: 40, both: 15 },
    brutal: { eyes: 30, hand: 30, both: 40 },
  };
  // Twist chance by challenge type
  const TWIST_CHANCE = {
    off:     { single: 0,    both: 0 },
    rare:    { single: 0.30, both: 0.10 },
    chaotic: { single: 0.60, both: 0.20 },
  };
  // Share of prompts that are Chaos combos
  const CHAOS_CHANCE = { off: 0, some: 0.20, lots: 0.40 };
  // Hint unlock points, as percent of round time left
  const HINT_STAGES = {
    off:   null,
    late:  { pack: 50, letters: 25 },
    early: { pack: 70, letters: 40 },
  };

  const SETTING_GROUPS = [
    {
      title: '⏱️ Timing',
      rows: [
        { key: 'timerDuration', type: 'slider', label: 'Round timer', min: 15, max: 180, step: 5,
          fmt: v => v + 's', desc: 'How long the artist has to draw.' },
        { key: 'hints', type: 'seg', label: 'Hints', options: [
          ['off', 'Off', 'No clues for guessers.'],
          ['late', 'Late', 'Pack + word count at 50% left, first letter at 25%.'],
          ['early', 'Early', 'Pack + word count at 70% left, first letter at 40%.'],
        ] },
        { key: 'countdown', type: 'seg', label: 'Get-ready countdown', options: [
          [3, '3 s', 'Short countdown before the timer starts.'],
          [5, '5 s', 'Longer countdown to get the crayon ready.'],
        ] },
      ],
    },
    {
      title: '🎯 Difficulty',
      rows: [
        { key: 'mix', type: 'seg', label: 'Challenge mix', options: [
          ['chill', 'Chill', 'Eyes closed 55%, wrong hand 45%, no full blind.'],
          ['normal', 'Normal', 'Eyes closed 45%, wrong hand 40%, full blind 15%.'],
          ['brutal', 'Brutal', 'Eyes closed 30%, wrong hand 30%, full blind 40%.'],
        ] },
        { key: 'twists', type: 'seg', label: 'Twists', options: [
          ['off', 'Off', 'No party twists.'],
          ['rare', 'Rare', 'Twist on 30% of single handicaps, 10% of full blind.'],
          ['chaotic', 'Chaotic', 'Twist on 60% of single handicaps, 20% of full blind.'],
        ] },
        { key: 'chaos', type: 'seg', label: 'Chaos combos', options: [
          ['off', 'Off', 'No Adjective + Noun combos.'],
          ['some', 'Some', 'About 1 in 5 prompts is a Chaos combo.'],
          ['lots', 'Lots', 'About 2 in 5 prompts are Chaos combos.'],
        ] },
      ],
    },
    {
      title: '🏆 Scoring',
      rows: [
        { key: 'skips', type: 'stepper', label: 'Free skips per player', min: 0, max: 3,
          desc: 'Re-roll the secret prompt this many times per game.' },
        { key: 'halfPoint', type: 'toggle', label: 'Half point for the noun',
          desc: 'Chaos prompts: adds a "Got the noun only" option.' },
        { key: 'drawerScores', type: 'toggle', label: 'Drawer scores when guessed',
          desc: 'Artist earns the same points as the guesser.' },
      ],
    },
    {
      title: '🔊 Sound & feel',
      rows: [
        { key: 'sound', type: 'toggle', label: 'Sound effects', desc: 'Beeps, buzzers and fanfares.' },
        { key: 'volume', type: 'slider', label: 'Volume', min: 0, max: 100, step: 1,
          fmt: v => v + '%', requires: 'sound' },
        { key: 'vibration', type: 'toggle', label: 'Vibration', desc: 'Haptic buzzes on Android.' },
        { key: 'ticks', type: 'toggle', label: 'Last-5-second ticks', desc: 'Tick and buzz in the final 5 seconds.' },
      ],
    },
  ];

  const SETTING_META = {};
  SETTING_GROUPS.forEach(g => g.rows.forEach(r => { SETTING_META[r.key] = r; }));

  function sanitizePref(key, value) {
    const meta = SETTING_META[key];
    const def = PREF_DEFAULTS[key];
    if (!meta) return def;
    if (meta.type === 'toggle') return typeof value === 'boolean' ? value : def;
    if (meta.type === 'seg') {
      const hit = meta.options.find(o => String(o[0]) === String(value));
      return hit ? hit[0] : def;
    }
    const n = Number(value);
    if (!isFinite(n)) return def;
    const step = meta.step || 1;
    const snapped = Math.round((n - meta.min) / step) * step + meta.min;
    return Math.min(meta.max, Math.max(meta.min, snapped));
  }

  function sanitizePrefs(obj) {
    const out = {};
    Object.keys(PREF_DEFAULTS).forEach((key) => {
      out[key] = sanitizePref(key, obj ? obj[key] : undefined);
    });
    return out;
  }

  // -----------------------------------------------------------------
  // Web Audio Synthesizer (No audio files needed!)
  // -----------------------------------------------------------------
  let audioCtx = null;
  let masterGain = null;

  function getAudioContext() {
    if (!state.prefs.sound) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  // Every sound routes through one master gain driven by the volume setting
  function getMasterGain(ctx) {
    if (!masterGain || masterGain.context !== ctx) {
      masterGain = ctx.createGain();
      masterGain.connect(ctx.destination);
    }
    masterGain.gain.value = state.prefs.volume / 100;
    return masterGain;
  }

  function applyVolume() {
    if (masterGain) masterGain.gain.value = state.prefs.volume / 100;
  }

  function playTone(freq, type, duration, startTime = 0, gainLevel = 0.25) {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startTime);

      gain.gain.setValueAtTime(gainLevel, ctx.currentTime + startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startTime + duration);

      osc.connect(gain);
      gain.connect(getMasterGain(ctx));

      osc.start(ctx.currentTime + startTime);
      osc.stop(ctx.currentTime + startTime + duration);
    } catch (e) {
      console.warn('Audio play failed', e);
    }
  }

  function playTapSound() {
    playTone(850, 'sine', 0.04, 0, 0.2);
  }

  function playReelTick() {
    playTone(480, 'triangle', 0.03, 0, 0.15);
  }

  function playCountdownBeep(isFinal) {
    if (isFinal) {
      playTone(880, 'sine', 0.28, 0, 0.35);
      playTone(1100, 'triangle', 0.28, 0.04, 0.3);
    } else {
      playTone(660, 'sine', 0.12, 0, 0.3);
    }
  }

  function playStartBuzzSound() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(110, ctx.currentTime + 0.35);

      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.35);

      osc.connect(gain);
      gain.connect(getMasterGain(ctx));
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.35);
    } catch (e) {
      console.warn(e);
    }
  }

  function playHalfwaySound() {
    playTone(587.33, 'sine', 0.1, 0, 0.25);
    playTone(880, 'sine', 0.18, 0.1, 0.25);
  }

  function playLastSecondsTick() {
    playTone(920, 'square', 0.05, 0, 0.2);
  }

  function playTimeUpBuzzer() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(110, ctx.currentTime);
      osc2.frequency.setValueAtTime(145, ctx.currentTime);

      gain.gain.setValueAtTime(0.35, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.75);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(getMasterGain(ctx));

      osc1.start(ctx.currentTime);
      osc2.start(ctx.currentTime);
      osc1.stop(ctx.currentTime + 0.75);
      osc2.stop(ctx.currentTime + 0.75);
    } catch (e) {
      console.warn(e);
    }
  }

  function playVictorySound() {
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      playTone(freq, 'sine', 0.18, idx * 0.08, 0.25);
    });
  }

  function playMissSound() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(260, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(90, ctx.currentTime + 0.45);

      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.45);

      osc.connect(gain);
      gain.connect(getMasterGain(ctx));
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.45);
    } catch (e) {
      console.warn(e);
    }
  }

  // -----------------------------------------------------------------
  // Hardware Vibration Bridge
  // -----------------------------------------------------------------
  function triggerVibrate(ms) {
    if (!state.prefs.vibration) return;
    try {
      if (window.Android && typeof window.Android.vibrate === 'function') {
        window.Android.vibrate(ms);
      } else if (navigator.vibrate) {
        navigator.vibrate(ms);
      }
    } catch (e) {
      console.warn('Vibration error', e);
    }
  }

  // -----------------------------------------------------------------
  // Score Formatting Helpers (Display scores with ½ nicely)
  // -----------------------------------------------------------------
  function formatScore(num) {
    if (num === null || num === undefined || isNaN(num)) return '0';
    const integerPart = Math.floor(num);
    const hasHalf = (num % 1 !== 0);
    if (num === 0) return '0';
    if (!hasHalf) return String(integerPart);
    if (integerPart === 0) return '½';
    return `${integerPart}½`;
  }

  function formatPoints(num) {
    const formatted = formatScore(num);
    return `${formatted} ${num === 1 ? 'pt' : 'pts'}`;
  }

  // -----------------------------------------------------------------
  // Word & Hint Helpers (Clues at 50% and 25%)
  // -----------------------------------------------------------------
  function getWordCount(promptText) {
    if (!promptText) return 1;
    const words = promptText.trim().split(/\s+/).filter(w => w.length > 0);
    return words.length;
  }

  // Hint 2: first letter of the FIRST word only; every other letter is "_".
  // Punctuation is kept as-is. Returns an array of words (each an array of cells).
  function buildLetterHintWords(promptText) {
    if (!promptText) return [];
    const words = promptText.trim().split(/\s+/).filter(w => w.length > 0);
    return words.map((word, wi) => {
      let shownFirst = false;
      return Array.from(word).map(ch => {
        if (/[\p{L}\p{N}]/u.test(ch)) {
          if (wi === 0 && !shownFirst) {
            shownFirst = true;
            return ch.toUpperCase();
          }
          return '_';
        }
        return ch;
      });
    });
  }

  function generateLetterHint(promptText) {
    return buildLetterHintWords(promptText)
      .map(cells => cells.join(' '))
      .join('   ');
  }

  function generateLetterHintHtml(promptText) {
    return buildLetterHintWords(promptText)
      .map(cells => '<span class="hint-word">' +
        cells.map(c => '<span class="hint-cell' + (c === '_' ? ' is-blank' : '') + '">' + escapeHtml(c) + '</span>').join('') +
        '</span>')
      .join('');
  }

  // -----------------------------------------------------------------
  // Game Configuration & State
  // -----------------------------------------------------------------
  const state = {
    screen: 'home',
    players: [],
    settings: {
      activePacks: ['classic', 'adulting', 'party', 'dating', 'desi', 'pop'],
      difficulty: 'mixed', // easy, medium, hard, mixed
      totalRounds: 3,      // 1, 2, 3, 5
    },
    // Persistent app settings (see SETTING_GROUPS)
    prefs: Object.assign({}, PREF_DEFAULTS),
    settingsFrom: 'home',
    // Prompts shown so far this app session (survives Play Again)
    sessionUsedPrompts: new Set(),
    // Runtime Game Session
    game: {
      active: false,
      round: 1,
      turnIndex: 0, // 0 .. players.length - 1
      usedPrompts: new Set(),
      currentDrawer: null,
      currentChallenge: null,
      currentTwist: null,
      currentPrompt: null,
      timerRemaining: 60,
      timerRunning: false,
      timerPaused: false,
      hasGuessed: false,
      currentGuesser: null,
      isHalfPoint: false,
      viewingScoreboardFromPass: false,
    }
  };

  let timerIntervalId = null;
  let countdownIntervalId = null;

  // -----------------------------------------------------------------
  // DOM Elements
  // -----------------------------------------------------------------
  const screens = {
    home: document.getElementById('screen-home'),
    setup: document.getElementById('screen-setup'),
    settings: document.getElementById('screen-settings'),
    pass: document.getElementById('screen-pass'),
    challenge: document.getElementById('screen-challenge'),
    prompt: document.getElementById('screen-prompt'),
    draw: document.getElementById('screen-draw'),
    result: document.getElementById('screen-result'),
    scoreboard: document.getElementById('screen-scoreboard'),
    podium: document.getElementById('screen-podium'),
  };

  // Modals
  const modalRules = document.getElementById('modal-rules');
  const modalQuit = document.getElementById('modal-quit');
  const modalAlert = document.getElementById('modal-alert');
  const modalAlertTitle = document.getElementById('modal-alert-title');
  const modalAlertMessage = document.getElementById('modal-alert-message');
  const btnModalAlertOk = document.getElementById('btn-modal-alert-ok');
  const btnCloseAlert = document.getElementById('btn-close-alert');

  // Setup Elements
  const inputPlayerName = document.getElementById('input-player-name');
  const btnAddPlayer = document.getElementById('btn-add-player');
  const playerChipsContainer = document.getElementById('player-chips');
  const playerCountDisplay = document.getElementById('player-count');
  const packsContainer = document.getElementById('packs-container');
  const setupSummaryBtn = document.getElementById('setup-summary');
  const setupSummaryText = document.getElementById('setup-summary-text');
  const diffSegmented = document.getElementById('diff-segmented');
  const settingsList = document.getElementById('settings-list');
  const modalConfirm = document.getElementById('modal-confirm');
  const modalConfirmTitle = document.getElementById('modal-confirm-title');
  const modalConfirmMessage = document.getElementById('modal-confirm-message');
  const btnConfirmOk = document.getElementById('btn-confirm-ok');
  const btnConfirmCancel = document.getElementById('btn-confirm-cancel');
  const drawTipsText = document.getElementById('draw-tips-text');
  const roundsSegmented = document.getElementById('rounds-segmented');
  const btnStartGame = document.getElementById('btn-start-game');

  // Pass Elements
  const passMeta = document.getElementById('pass-meta');
  const passDrawerName = document.getElementById('pass-drawer-name');
  const btnPassReady = document.getElementById('btn-pass-ready');
  const btnPassScores = document.getElementById('btn-pass-scores');

  // Challenge Elements
  const challengeDrawerTag = document.getElementById('challenge-drawer-tag');
  const wheelSlot = document.getElementById('wheel-slot');
  const wheelItems = document.getElementById('wheel-items');
  const challengeResultCard = document.getElementById('challenge-result-card');
  const challengeResultEmoji = document.getElementById('challenge-result-emoji');
  const challengeResultTitle = document.getElementById('challenge-result-title');
  const challengeResultDesc = document.getElementById('challenge-result-desc');
  const challengeSubtitle = document.querySelector('#screen-challenge .challenge-hint');
  const twistCard = document.getElementById('twist-card');
  const twistEmoji = document.getElementById('twist-emoji');
  const twistText = document.getElementById('twist-text');
  const btnChallengeNext = document.getElementById('btn-challenge-next');

  // Prompt Elements
  const promptDrawerTag = document.getElementById('prompt-drawer-tag');
  const promptCard = document.getElementById('prompt-card');
  const promptPackBadge = document.getElementById('prompt-pack-badge');
  const promptDiffBadge = document.getElementById('prompt-diff-badge');
  const promptWord = document.getElementById('prompt-word');
  const promptRuleRemind = document.getElementById('prompt-rule-remind');
  const btnHoldReveal = document.getElementById('btn-hold-reveal');
  const btnSkipPrompt = document.getElementById('btn-skip-prompt');
  const skipsLeftText = document.getElementById('skips-left-text');
  const btnPromptReady = document.getElementById('btn-prompt-ready');

  // Draw Elements
  const countdownOverlay = document.getElementById('countdown-overlay');
  const countdownNumber = document.getElementById('countdown-number');
  const drawDrawerName = document.getElementById('draw-drawer-name');
  const drawChallengePill = document.getElementById('draw-challenge-pill');
  const timerProgress = document.getElementById('timer-progress');
  const timerDigits = document.getElementById('timer-digits');
  const btnGotItEarly = document.getElementById('btn-got-it-early');
  const btnPauseDraw = document.getElementById('btn-pause-draw');

  // Guesser Clue Elements
  const guesserHintBox = document.getElementById('guesser-hint-box');
  const hintStageLabel = document.getElementById('hint-stage-label');
  const hintCategoryRow = document.getElementById('hint-category-row');
  const hintPackName = document.getElementById('hint-pack-name');
  const hintWordCount = document.getElementById('hint-word-count');
  const hintLettersRow = document.getElementById('hint-letters-row');
  const hintLettersText = document.getElementById('hint-letters-text');

  // Result Elements
  const resultPromptName = document.getElementById('result-prompt-name');
  const resultPromptPack = document.getElementById('result-prompt-pack');
  const resultDrawerRole = document.getElementById('result-drawer-role');
  const guesserSelectionSection = document.getElementById('guesser-selection-section');
  const guesserGrid = document.getElementById('guesser-grid');
  const btnGuessNobody = document.getElementById('btn-guess-nobody');
  const verdictCard = document.getElementById('verdict-card');
  const verdictQuote = document.getElementById('verdict-quote');
  const verdictPoints = document.getElementById('verdict-points');
  const btnResultContinue = document.getElementById('btn-result-continue');
  const resultStandingsStrip = document.getElementById('result-standings-strip');
  const standingsStripChips = document.getElementById('standings-strip-chips');

  // Scoreboard Elements
  const scoreRoundBadge = document.getElementById('score-round-badge');
  const scoreboardRows = document.getElementById('scoreboard-rows');
  const nextDrawerCard = document.getElementById('next-drawer-card');
  const nextDrawerName = document.getElementById('next-drawer-name');
  const btnScoreNext = document.getElementById('btn-score-next');
  const btnScoreBack = document.getElementById('btn-score-back');

  // Podium Elements
  const podiumPlayer1 = document.getElementById('podium-player-1');
  const podiumPlayer2 = document.getElementById('podium-player-2');
  const podiumPlayer3 = document.getElementById('podium-player-3');
  const winnerPicasso = document.getElementById('winner-picasso');
  const winnerMindreader = document.getElementById('winner-mindreader');
  const podiumFullList = document.getElementById('podium-full-list');
  const btnPodiumAgain = document.getElementById('btn-podium-again');
  const btnPodiumHome = document.getElementById('btn-podium-home');

  // Confetti Canvas
  const confettiCanvas = document.getElementById('confetti-canvas');
  let confettiCtx = null;
  let confettiParticles = [];
  let confettiAnimId = null;

  // -----------------------------------------------------------------
  // In-App Alert Modal Bridge (Replaces native alert() / confirm())
  // -----------------------------------------------------------------
  function showAppAlert(message, title = 'Notice') {
    if (modalAlertTitle) modalAlertTitle.textContent = title;
    if (modalAlertMessage) modalAlertMessage.textContent = message;
    if (modalAlert) modalAlert.classList.remove('hidden');
  }

  function hideAppAlert() {
    if (modalAlert) modalAlert.classList.add('hidden');
  }

  let confirmCallback = null;

  function showAppConfirm(title, message, confirmLabel, onConfirm) {
    modalConfirmTitle.textContent = title;
    modalConfirmMessage.textContent = message;
    btnConfirmOk.textContent = confirmLabel;
    confirmCallback = onConfirm;
    modalConfirm.classList.remove('hidden');
  }

  function hideAppConfirm() {
    modalConfirm.classList.add('hidden');
    confirmCallback = null;
  }

  // Override window.alert so no native alert dialog blocks the app
  window.alert = function (msg) {
    showAppAlert(String(msg), 'Whoops! 🙈');
  };

  // -----------------------------------------------------------------
  // Persistence Helpers
  // -----------------------------------------------------------------
  function loadPersistedData() {
    try {
      const savedPlayers = localStorage.getItem(STORAGE_KEY_PLAYERS);
      if (savedPlayers) {
        const parsed = JSON.parse(savedPlayers);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          state.players = parsed;
        }
      }
    } catch (e) {
      console.warn('Could not load players from storage', e);
    }

    if (!state.players || state.players.length === 0) {
      state.players = DEFAULT_PLAYERS.map((name, i) => ({
        id: i + 1,
        name: name,
        color: PLAYER_COLORS[i % PLAYER_COLORS.length],
        drawScore: 0,
        guessScore: 0,
        totalScore: 0,
        skipsUsed: 0,
      }));
    }

    let legacy = null;
    try {
      const savedSettings = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings);
        if (parsed && typeof parsed === 'object') {
          legacy = parsed;
          if (Array.isArray(parsed.activePacks) && parsed.activePacks.length > 0) {
            state.settings.activePacks = parsed.activePacks.filter(id => typeof id === 'string');
          }
          if (['mixed', 'easy', 'medium', 'hard'].includes(parsed.difficulty)) {
            state.settings.difficulty = parsed.difficulty;
          }
          if ([1, 2, 3, 5].includes(parsed.totalRounds)) {
            state.settings.totalRounds = parsed.totalRounds;
          }
        }
      }
    } catch (e) {
      console.warn('Could not load settings from storage', e);
    }

    try {
      const savedPrefs = localStorage.getItem(STORAGE_KEY_PREFS);
      if (savedPrefs) {
        state.prefs = sanitizePrefs(JSON.parse(savedPrefs));
      } else if (legacy) {
        // Migrate values that used to live on the Setup screen
        const migrated = {};
        if (typeof legacy.timerDuration === 'number') migrated.timerDuration = legacy.timerDuration;
        if (legacy.chaosMode === false) migrated.chaos = 'off';
        if (legacy.twistsEnabled === false) migrated.twists = 'off';
        state.prefs = sanitizePrefs(migrated);
      }
    } catch (e) {
      console.warn('Could not load preferences from storage', e);
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(state.prefs));
    } catch (e) {
      console.warn('Could not save preferences', e);
    }
  }

  function savePersistedData() {
    try {
      localStorage.setItem(STORAGE_KEY_PLAYERS, JSON.stringify(state.players.map(p => ({
        id: p.id,
        name: p.name,
        color: p.color
      }))));
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(state.settings));
      localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(state.prefs));
    } catch (e) {
      console.warn('Could not save to localStorage', e);
    }
  }

  // -----------------------------------------------------------------
  // Screen Navigation & Back Button Handling
  // -----------------------------------------------------------------
  function switchScreen(screenName) {
    // Clear any active confetti when leaving a screen
    if (confettiAnimId) {
      cancelAnimationFrame(confettiAnimId);
      confettiAnimId = null;
    }
    if (confettiCtx && confettiCanvas) {
      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }

    state.screen = screenName;
    Object.keys(screens).forEach((name) => {
      if (screens[name]) {
        if (name === screenName) {
          screens[name].classList.add('active');
        } else {
          screens[name].classList.remove('active');
        }
      }
    });

    // Reset scroll positions
    const scrollables = document.querySelectorAll('.screen-scrollable');
    scrollables.forEach(s => s.scrollTop = 0);
  }

  // Android Back Button Bridge
  window.onAndroidBack = function () {
    // 1. If in-app alert modal is open, close it
    if (modalAlert && !modalAlert.classList.contains('hidden')) {
      hideAppAlert();
      return true;
    }
    // 1b. If confirm modal is open, close it
    if (modalConfirm && !modalConfirm.classList.contains('hidden')) {
      hideAppConfirm();
      return true;
    }
    // 2. If rules modal is open, close it
    if (!modalRules.classList.contains('hidden')) {
      modalRules.classList.add('hidden');
      return true;
    }
    // 3. If quit modal is open, close it
    if (!modalQuit.classList.contains('hidden')) {
      modalQuit.classList.add('hidden');
      return true;
    }
    // 4. If viewing scoreboard from pass screen, return to pass
    if (state.screen === 'scoreboard' && state.game.viewingScoreboardFromPass) {
      state.game.viewingScoreboardFromPass = false;
      switchScreen('pass');
      return true;
    }
    // 4b. If on settings screen, return to where we came from
    if (state.screen === 'settings') {
      closeSettings();
      return true;
    }
    // 5. If on setup screen, return to home
    if (state.screen === 'setup') {
      switchScreen('home');
      return true;
    }
    // 6. If in active game, prompt quit confirmation
    if (state.game.active && state.screen !== 'home') {
      modalQuit.classList.remove('hidden');
      return true;
    }
    // 7. If on home screen, allow Android to exit
    return false;
  };

  // -----------------------------------------------------------------
  // Confetti Animation Engine
  // -----------------------------------------------------------------
  function initConfetti() {
    if (!confettiCanvas) return;
    confettiCtx = confettiCanvas.getContext('2d');
    resizeConfetti();
    window.addEventListener('resize', resizeConfetti);
  }

  // Confetti lives in a strip across the top ~30% of the screen, behind the
  // title, so it never covers cards, verdict text or buttons.
  const CONFETTI_STRIP = 0.3;

  function resizeConfetti() {
    if (!confettiCanvas) return;
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = Math.round(window.innerHeight * CONFETTI_STRIP);
  }

  function triggerConfetti(durationMs = 2500) {
    if (!confettiCtx) return;
    resizeConfetti();
    const colors = ['#FF3366', '#FFD23F', '#06D6A0', '#3A86FF', '#8338EC', '#FF6B35'];
    const count = 70;
    const stripH = confettiCanvas.height;
    confettiParticles = [];

    // Particles start above the strip at staggered heights so they keep
    // raining for the whole duration, then fade out.
    for (let i = 0; i < count; i++) {
      confettiParticles.push({
        x: Math.random() * confettiCanvas.width,
        y: -Math.random() * stripH * 2.5,
        w: 7 + Math.random() * 7,
        h: 10 + Math.random() * 7,
        color: colors[Math.floor(Math.random() * colors.length)],
        vx: (Math.random() - 0.5) * 2.5,
        vy: 1.6 + Math.random() * 2.2,
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 10,
      });
    }

    const startTime = performance.now();
    if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

    function loop(time) {
      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      const elapsed = time - startTime;
      const fade = Math.max(0, Math.min(1, (durationMs - elapsed) / 400));

      confettiParticles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        if (p.y < -20 || p.y > stripH + 20) return;

        confettiCtx.save();
        confettiCtx.globalAlpha = fade;
        confettiCtx.translate(p.x, p.y);
        confettiCtx.rotate((p.rot * Math.PI) / 180);
        confettiCtx.fillStyle = p.color;
        confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        confettiCtx.restore();
      });

      if (elapsed < durationMs) {
        confettiAnimId = requestAnimationFrame(loop);
      } else {
        confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
        confettiAnimId = null;
      }
    }
    confettiAnimId = requestAnimationFrame(loop);
  }

  // -----------------------------------------------------------------
  // Setup Screen Rendering & Management
  // -----------------------------------------------------------------
  function renderPlayerChips() {
    playerChipsContainer.innerHTML = '';
    state.players.forEach((player) => {
      const chip = document.createElement('div');
      chip.className = 'player-chip';
      chip.innerHTML = `
        <span class="chip-color-dot" style="background-color: ${player.color}"></span>
        <span>${escapeHtml(player.name)}</span>
        <button type="button" class="chip-remove-btn" data-id="${player.id}" aria-label="Remove ${escapeHtml(player.name)}">&times;</button>
      `;
      playerChipsContainer.appendChild(chip);
    });

    playerCountDisplay.textContent = state.players.length;
    btnStartGame.disabled = state.players.length < 2;
  }

  function addPlayer(name) {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    if (state.players.length >= 12) {
      showAppAlert('Maximum 12 players allowed!');
      return;
    }
    const newId = Date.now() + Math.floor(Math.random() * 100);
    const color = PLAYER_COLORS[state.players.length % PLAYER_COLORS.length];
    state.players.push({
      id: newId,
      name: cleanName,
      color: color,
      drawScore: 0,
      guessScore: 0,
      totalScore: 0,
      skipsUsed: 0,
    });
    savePersistedData();
    renderPlayerChips();
  }

  function removePlayer(id) {
    if (state.players.length <= 2) {
      showAppAlert('Minimum 2 players needed for Blind Drawing!');
      return;
    }
    state.players = state.players.filter(p => p.id !== id);
    savePersistedData();
    renderPlayerChips();
  }

  function renderPacks() {
    if (!window.BD_DATA || !Array.isArray(window.BD_DATA.packs)) return;
    packsContainer.innerHTML = '';

    window.BD_DATA.packs.forEach((pack) => {
      const isActive = state.settings.activePacks.includes(pack.id);
      const isAdult = pack.id === 'afterdark';
      const totalCount = (pack.easy ? pack.easy.length : 0) +
                         (pack.medium ? pack.medium.length : 0) +
                         (pack.hard ? pack.hard.length : 0);

      const card = document.createElement('div');
      card.className = `pack-card ${isActive ? 'active' : ''} ${isAdult ? 'pack-card-adult' : ''}`;
      card.dataset.id = pack.id;
      card.innerHTML = `
        <div class="pack-card-left">
          <span class="pack-emoji">${pack.emoji}</span>
          <div class="pack-text-col">
            <div class="pack-name-row">
              <span class="pack-name">${escapeHtml(pack.name)}</span>
              ${isAdult ? '<span class="pack-badge-18">18+</span>' : ''}
            </div>
            <span class="pack-desc">${escapeHtml(pack.desc)}</span>
          </div>
        </div>
        <div style="display: flex; align-items: center;">
          <span class="pack-count-badge">${totalCount}</span>
          <label class="switch" onclick="event.stopPropagation();">
            <input type="checkbox" ${isActive ? 'checked' : ''} data-pack-id="${pack.id}">
            <span class="slider round"></span>
          </label>
        </div>
      `;

      card.addEventListener('click', () => {
        playTapSound();
        const checkbox = card.querySelector('input[type="checkbox"]');
        checkbox.checked = !checkbox.checked;
        handlePackToggle(pack.id, checkbox.checked);
      });

      const checkbox = card.querySelector('input[type="checkbox"]');
      checkbox.addEventListener('change', (e) => {
        playTapSound();
        handlePackToggle(pack.id, e.target.checked);
      });

      packsContainer.appendChild(card);
    });
  }

  function handlePackToggle(packId, isChecked) {
    if (isChecked) {
      if (!state.settings.activePacks.includes(packId)) {
        state.settings.activePacks.push(packId);
      }
    } else {
      if (state.settings.activePacks.length <= 1) {
        showAppAlert('You must keep at least one prompt pack enabled!');
        renderPacks();
        return;
      }
      state.settings.activePacks = state.settings.activePacks.filter(id => id !== packId);
    }
    savePersistedData();
    renderPacks();
  }

  function syncSetupControls() {
    refreshSetupSummary();

    // Difficulty
    diffSegmented.querySelectorAll('.segment-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.diff === state.settings.difficulty);
    });

    // Rounds
    roundsSegmented.querySelectorAll('.segment-btn').forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.rounds, 10) === state.settings.totalRounds);
    });
  }

  // -----------------------------------------------------------------
  // Prompt Selection Engine
  // Mixed difficulty: easy 45%, medium 35%, hard 20%.
  // Chaos combos: at most ~20% of prompts when enabled (pick pack vs chaos first).
  // -----------------------------------------------------------------
  function isPromptUsed(text) {
    return state.sessionUsedPrompts.has(text) || state.game.usedPrompts.has(text);
  }

  function markPromptUsed(text) {
    state.sessionUsedPrompts.add(text);
    state.game.usedPrompts.add(text);
  }

  function pickRandomPrompt(options = {}) {
    const data = window.BD_DATA;
    if (!data) {
      return { text: 'Bicycle', packName: 'Classics', packEmoji: '🎨', packId: 'classic', difficulty: 'Easy', isChaos: false };
    }

    // 1. Chaos Mode check (~20% chance if enabled and not forbidden)
    const chaosChance = CHAOS_CHANCE[state.prefs.chaos] || 0;
    const pickChaos = chaosChance > 0 && (Math.random() < chaosChance);

    if (pickChaos && !options.forbidChaos) {
      const adjs = data.chaos.adjectives;
      const nouns = data.chaos.nouns;
      for (let attempts = 0; attempts < 40; attempts++) {
        const adj = adjs[Math.floor(Math.random() * adjs.length)];
        const noun = nouns[Math.floor(Math.random() * nouns.length)];
        const text = `${adj} ${noun}`;
        if (!isPromptUsed(text)) {
          markPromptUsed(text);
          return {
            text: text,
            packName: 'Chaos',
            packEmoji: '🌀',
            packId: 'chaos',
            difficulty: 'Chaos',
            isChaos: true,
            adjective: adj,
            noun: noun
          };
        }
      }
    }

    // 2. Normal Pack Prompt
    let activePacks = data.packs.filter(p => state.settings.activePacks.includes(p.id));
    if (options.forbidAfterDark) {
      activePacks = activePacks.filter(p => p.id !== 'afterdark');
    }
    if (activePacks.length === 0) {
      activePacks = data.packs.filter(p => p.id !== 'afterdark');
      if (activePacks.length === 0) activePacks = data.packs;
    }

    // Pick tier first: easy 45%, medium 35%, hard 20%
    let tier = state.settings.difficulty;
    if (tier === 'mixed') {
      const r = Math.random();
      if (r < 0.45) {
        tier = 'easy';
      } else if (r < 0.80) {
        tier = 'medium';
      } else {
        tier = 'hard';
      }
    }

    if (options.forbidHard && tier === 'hard') {
      tier = Math.random() < 0.55 ? 'easy' : 'medium';
    }

    // Pick an unused prompt of this tier. Unused means not seen this game
    // and not seen earlier in this app session (Play Again included).
    // In Mixed mode, fall back to the other tiers before giving up.
    const tierOrder = state.settings.difficulty === 'mixed'
      ? [tier, ...['easy', 'medium', 'hard'].filter(t => t !== tier)]
      : [tier];

    function collectCandidates() {
      for (const t of tierOrder) {
        const cands = [];
        activePacks.forEach(pack => {
          const list = pack[t] || [];
          const fresh = list.filter(text => !isPromptUsed(text));
          if (fresh.length > 0) cands.push({ pack, fresh, tier: t });
        });
        if (cands.length > 0) return cands;
      }
      return [];
    }

    let cands = collectCandidates();
    if (cands.length === 0) {
      // Pool exhausted: start a new session-wide cycle, keeping this game's picks excluded
      state.sessionUsedPrompts.clear();
      state.game.usedPrompts.forEach(t => state.sessionUsedPrompts.add(t));
      cands = collectCandidates();
    }
    if (cands.length === 0) {
      // Pool smaller than one game: allow repeats
      state.sessionUsedPrompts.clear();
      state.game.usedPrompts.clear();
      cands = collectCandidates();
    }
    if (cands.length === 0) {
      return { text: 'Heart', packName: 'Classics', packEmoji: '🎨', packId: 'classic', difficulty: 'Easy', isChaos: false };
    }
    const pick = cands[Math.floor(Math.random() * cands.length)];
    const text = pick.fresh[Math.floor(Math.random() * pick.fresh.length)];
    markPromptUsed(text);
    return {
      text: text,
      packName: pick.pack.name,
      packEmoji: pick.pack.emoji,
      packId: pick.pack.id,
      difficulty: pick.tier.charAt(0).toUpperCase() + pick.tier.slice(1),
      isChaos: false,
    };
  }

  // -----------------------------------------------------------------
  // Challenge & Twist Roll Engine
  // Handicap weights: eyes closed 45%, wrong hand 40%, both 15%.
  // Twist chance: 30% single handicap, 10% both.
  // Never pair twist with Hard or After Dark prompt.
  // Drop twists that conflict with challenge / player count.
  // -----------------------------------------------------------------
  function getTwistPool() {
    let pool = [];
    if (window.BD_DATA && Array.isArray(window.BD_DATA.twists)) {
      pool = pool.concat(window.BD_DATA.twists);
    }
    if (window.BD_DATA && Array.isArray(window.BD_DATA.packs)) {
      window.BD_DATA.packs.forEach((pack) => {
        if (state.settings.activePacks.includes(pack.id) && Array.isArray(pack.twists)) {
          pool = pool.concat(pack.twists);
        }
      });
    }
    return pool;
  }

  function getValidTwists(challengeId) {
    let pool = getTwistPool();
    const hasEyesClosed = challengeId === 'eyes' || challengeId === 'both';
    return pool.filter(twist => {
      const textLower = twist.text.toLowerCase();
      // Drop twists about covering eyes / blindfold when challenge includes eyes closed
      if (hasEyesClosed) {
        if (textLower.includes('eyes') || textLower.includes('blindfold')) {
          return false;
        }
      }
      return true;
    });
  }

  function rollChallenge(prompt = null) {
    // Challenge weights come from the Challenge mix preset (default 45 / 40 / 15)
    const mix = MIX_PRESETS[state.prefs.mix] || MIX_PRESETS.normal;
    const r = Math.random() * (mix.eyes + mix.hand + mix.both);
    let challengeId = 'eyes';
    if (r < mix.eyes) {
      challengeId = 'eyes';
    } else if (r < mix.eyes + mix.hand) {
      challengeId = 'hand';
    } else {
      challengeId = 'both';
    }

    const challenges = (window.BD_DATA && window.BD_DATA.challenges) || [
      { id: 'eyes', emoji: '🙈', title: 'Eyes Closed', text: 'Close your eyes and keep them shut!' },
      { id: 'hand', emoji: '✋', title: 'Wrong Hand', text: 'Use your non-dominant hand. No cheating.' },
      { id: 'both', emoji: '💀', title: 'Full Blind', text: 'Eyes closed AND wrong hand. Good luck.' }
    ];

    const chosen = challenges.find(c => c.id === challengeId) || challenges[0];

    // Twist chance depends on challenge:
    // 30% when single handicap ('eyes' or 'hand'), 10% when both ('both')
    // Never pair a twist with a Hard or After Dark prompt
    let twist = null;
    const isHardOrAfterDark = prompt && (
      (prompt.difficulty && prompt.difficulty.toLowerCase() === 'hard') ||
      prompt.packId === 'afterdark' ||
      (prompt.packName && prompt.packName.toLowerCase().includes('after dark'))
    );

    const twistOdds = TWIST_CHANCE[state.prefs.twists] || TWIST_CHANCE.off;
    if (twistOdds.single > 0 && !isHardOrAfterDark) {
      const twistChance = (challengeId === 'both') ? twistOdds.both : twistOdds.single;
      if (Math.random() < twistChance) {
        const validTwists = getValidTwists(challengeId);
        if (validTwists.length > 0) {
          twist = validTwists[Math.floor(Math.random() * validTwists.length)];
        }
      }
    }

    return { challenge: chosen, twist: twist };
  }

  // -----------------------------------------------------------------
  // Game Flow Steps
  // -----------------------------------------------------------------
  function startNewGame() {
    if (state.players.length < 2) return;

    // Reset player scores & skips
    state.players.forEach(p => {
      p.drawScore = 0;
      p.guessScore = 0;
      p.totalScore = 0;
      p.skipsUsed = 0;
    });

    state.game = {
      active: true,
      round: 1,
      turnIndex: 0,
      usedPrompts: new Set(),
      currentDrawer: null,
      currentChallenge: null,
      currentTwist: null,
      currentPrompt: null,
      timerRemaining: state.prefs.timerDuration,
      timerRunning: false,
      timerPaused: false,
      hasGuessed: false,
      currentGuesser: null,
      isHalfPoint: false,
      viewingScoreboardFromPass: false,
    };

    preparePassScreen();
  }

  function preparePassScreen() {
    state.game.viewingScoreboardFromPass = false;
    const drawer = state.players[state.game.turnIndex];
    state.game.currentDrawer = drawer;

    const totalTurnsInRound = state.players.length;
    passMeta.textContent = `Round ${state.game.round} of ${state.settings.totalRounds} • Turn ${state.game.turnIndex + 1} of ${totalTurnsInRound}`;
    passDrawerName.textContent = drawer.name;
    passDrawerName.style.color = drawer.color || 'var(--crayon-purple)';

    switchScreen('pass');
  }

  function startChallengeRoll() {
    challengeDrawerTag.textContent = `Turn: ${state.game.currentDrawer.name}`;

    // Pick prompt first so challenge/twist knows if prompt is Hard or After Dark
    state.game.currentPrompt = pickRandomPrompt();

    // Roll challenge & twist with rules
    const { challenge, twist } = rollChallenge(state.game.currentPrompt);
    state.game.currentChallenge = challenge;
    state.game.currentTwist = twist;

    // Reset UI visibility
    wheelSlot.parentElement.classList.remove('hidden');
    challengeResultCard.classList.add('hidden');
    twistCard.classList.add('hidden');
    btnChallengeNext.classList.add('hidden');
    if (challengeSubtitle) challengeSubtitle.textContent = 'Spinning the challenge wheel...';

    switchScreen('challenge');

    // Animate slot reel
    let ticks = 0;
    const maxTicks = 12;
    const items = ['eyes', 'hand', 'both'];
    const targetIdx = items.indexOf(challenge.id);

    const interval = setInterval(() => {
      ticks++;
      playReelTick();
      triggerVibrate(20);
      const randomOffset = -(Math.floor(Math.random() * 3)) * 110;
      wheelItems.style.transform = `translateY(${randomOffset}px)`;

      if (ticks >= maxTicks) {
        clearInterval(interval);
        // Land on target
        wheelItems.style.transform = `translateY(-${targetIdx * 110}px)`;
        setTimeout(() => {
          playCountdownBeep(true);
          triggerVibrate(60);

          wheelSlot.parentElement.classList.add('hidden');
          challengeResultEmoji.textContent = challenge.emoji;
          challengeResultTitle.textContent = challenge.title;
          challengeResultDesc.textContent = challenge.text;
          challengeResultCard.classList.remove('hidden');
          if (challengeSubtitle) challengeSubtitle.textContent = 'Your challenge:';

          if (twist) {
            twistEmoji.textContent = twist.emoji;
            twistText.textContent = twist.text;
            twistCard.classList.remove('hidden');
          }

          btnChallengeNext.classList.remove('hidden');
        }, 300);
      }
    }, 120);
  }

  function prepareSecretPrompt() {
    const drawer = state.game.currentDrawer;
    promptDrawerTag.textContent = drawer.name;

    // If prompt not yet rolled, roll now
    if (!state.game.currentPrompt) {
      state.game.currentPrompt = pickRandomPrompt();
    }

    // Populate Prompt UI
    const isChaos = state.game.currentPrompt.isChaos || state.game.currentPrompt.packId === 'chaos';
    const packDisplay = isChaos ? '🌀 Chaos' : `${state.game.currentPrompt.packEmoji} ${state.game.currentPrompt.packName}`;
    promptPackBadge.textContent = packDisplay;
    promptDiffBadge.textContent = state.game.currentPrompt.difficulty;
    promptWord.textContent = state.game.currentPrompt.text.toUpperCase();
    
    let ruleText = `Challenge: ${state.game.currentChallenge.emoji} ${state.game.currentChallenge.title}`;
    if (state.game.currentTwist) {
      ruleText += ` + ${state.game.currentTwist.emoji} Twist`;
    }
    promptRuleRemind.textContent = ruleText;

    updateSkipUi();

    // Ensure hidden overlay is visible
    promptCard.classList.remove('revealed');

    switchScreen('prompt');
  }

  function skipsLeftFor(player) {
    return Math.max(0, state.prefs.skips - (player.skipsUsed || 0));
  }

  function updateSkipUi() {
    const left = skipsLeftFor(state.game.currentDrawer);
    // No free skips configured: hide the skip button entirely
    btnSkipPrompt.parentElement.classList.toggle('hidden', state.prefs.skips === 0);
    btnSkipPrompt.disabled = left === 0;
    skipsLeftText.textContent = left > 0 ? `Skip (${left} free)` : 'Skip (used)';
  }

  function skipPrompt() {
    if (skipsLeftFor(state.game.currentDrawer) === 0) return;
    playTapSound();
    triggerVibrate(40);
    state.game.currentDrawer.skipsUsed = (state.game.currentDrawer.skipsUsed || 0) + 1;

    // If twist is active, replacement prompt must NOT be Hard and NOT After Dark
    if (state.game.currentTwist) {
      state.game.currentPrompt = pickRandomPrompt({ forbidHard: true, forbidAfterDark: true });
    } else {
      state.game.currentPrompt = pickRandomPrompt();
    }

    const isChaos = state.game.currentPrompt.isChaos || state.game.currentPrompt.packId === 'chaos';
    const packDisplay = isChaos ? '🌀 Chaos' : `${state.game.currentPrompt.packEmoji} ${state.game.currentPrompt.packName}`;
    promptPackBadge.textContent = packDisplay;
    promptDiffBadge.textContent = state.game.currentPrompt.difficulty;
    promptWord.textContent = state.game.currentPrompt.text.toUpperCase();

    updateSkipUi();
  }

  // -----------------------------------------------------------------
  // Draw Screen & Timer Logic (Hints at 50% and 25%)
  // -----------------------------------------------------------------
  // Seconds-left thresholds at which each clue unlocks (null when hints are off)
  function getHintThresholds(total = state.prefs.timerDuration) {
    const stages = HINT_STAGES[state.prefs.hints];
    if (!stages) return null;
    return {
      pack: Math.floor(total * stages.pack / 100),
      letters: Math.floor(total * stages.letters / 100),
      packPct: stages.pack,
      lettersPct: stages.letters,
    };
  }

  function updateHints(currentSeconds) {
    if (!guesserHintBox || !state.game.currentPrompt) return;
    const thresholds = getHintThresholds();
    guesserHintBox.classList.toggle('hidden', !thresholds);
    if (!thresholds) return;
    const halfway = thresholds.pack;
    const quarter = thresholds.letters;

    const isChaos = state.game.currentPrompt.isChaos ||
                    state.game.currentPrompt.packId === 'chaos' ||
                    state.game.currentPrompt.difficulty === 'Chaos';

    const packNameStr = isChaos ? '🌀 Chaos' : `${state.game.currentPrompt.packEmoji} ${state.game.currentPrompt.packName}`;
    if (hintPackName) hintPackName.textContent = packNameStr;

    const count = getWordCount(state.game.currentPrompt.text);
    if (hintWordCount) hintWordCount.textContent = `${count} ${count === 1 ? 'word' : 'words'}`;

    if (hintLettersText) {
      hintLettersText.innerHTML = generateLetterHintHtml(state.game.currentPrompt.text);
    }

    if (currentSeconds <= quarter) {
      if (hintStageLabel) hintStageLabel.textContent = 'Clue: First letter';
      if (hintCategoryRow) hintCategoryRow.classList.remove('hidden');
      if (hintLettersRow) hintLettersRow.classList.remove('hidden');
    } else if (currentSeconds <= halfway) {
      if (hintStageLabel) hintStageLabel.textContent = 'Clue: Pack & words';
      if (hintCategoryRow) hintCategoryRow.classList.remove('hidden');
      if (hintLettersRow) hintLettersRow.classList.add('hidden');
    } else {
      if (hintStageLabel) hintStageLabel.textContent = `Clues unlock at ${thresholds.packPct}%`;
      if (hintCategoryRow) hintCategoryRow.classList.add('hidden');
      if (hintLettersRow) hintLettersRow.classList.add('hidden');
    }
  }

  function startDrawPhase() {
    switchScreen('draw');

    const drawer = state.game.currentDrawer;
    drawDrawerName.textContent = `Drawing: ${drawer.name}`;
    drawDrawerName.style.borderColor = drawer.color || 'var(--ink-black)';

    let challengePillText = `${state.game.currentChallenge.emoji} ${state.game.currentChallenge.title}`;
    if (state.game.currentTwist) {
      challengePillText += ` + ${state.game.currentTwist.emoji}`;
    }
    drawChallengePill.textContent = challengePillText;

    // Initialize timer variables
    state.game.timerRemaining = state.prefs.timerDuration;
    state.game.timerRunning = false;
    state.game.timerPaused = false;
    state.game.hasGuessed = false;
    state.game.currentGuesser = null;
    state.game.isHalfPoint = false;

    updateDrawTips();
    updateTimerDisplay();
    updateHints(state.game.timerRemaining);

    // Start the get-ready countdown overlay
    runCountdown(() => {
      startTimerLoop();
    });
  }

  function updateDrawTips() {
    if (!drawTipsText) return;
    const { sound, vibration, ticks } = state.prefs;
    const what = sound && vibration ? 'Audio & vibration' : (sound ? 'Audio' : 'Vibration');
    drawTipsText.parentElement.classList.toggle('hidden', !sound && !vibration);
    drawTipsText.textContent = `${sound ? '🔊' : '📳'} ${what} will alert you at halfway${ticks ? ' & last 5s' : ''}!`;
  }

  function runCountdown(onFinish) {
    countdownOverlay.classList.remove('hidden');
    let count = state.prefs.countdown;
    countdownNumber.classList.remove('draw-word');
    countdownNumber.textContent = count;
    playCountdownBeep(false);
    triggerVibrate(40);

    if (countdownIntervalId) clearInterval(countdownIntervalId);
    const cInterval = setInterval(() => {
      count--;
      if (count > 0) {
        countdownNumber.classList.remove('draw-word');
        countdownNumber.textContent = count;
        playCountdownBeep(false);
        triggerVibrate(40);
      } else if (count === 0) {
        countdownNumber.classList.add('draw-word');
        countdownNumber.textContent = 'DRAW!';
        playCountdownBeep(true);
        triggerVibrate(350);
        playStartBuzzSound();
      } else {
        clearInterval(cInterval);
        countdownIntervalId = null;
        countdownOverlay.classList.add('hidden');
        if (onFinish) onFinish();
      }
    }, 850);
    countdownIntervalId = cInterval;
  }

  function startTimerLoop() {
    state.game.timerRunning = true;
    state.game.timerPaused = false;
    btnPauseDraw.textContent = '⏸️ Pause';

    if (timerIntervalId) clearInterval(timerIntervalId);

    const halfwayMark = Math.floor(state.prefs.timerDuration / 2);

    timerIntervalId = setInterval(() => {
      if (state.game.timerPaused || !state.game.timerRunning) return;

      state.game.timerRemaining--;
      updateTimerDisplay();
      updateHints(state.game.timerRemaining);

      // Halfway audio + vibration cue
      if (state.game.timerRemaining === halfwayMark) {
        playHalfwaySound();
        triggerVibrate(150);
      }

      // Last 5 seconds audio + vibration cue
      if (state.prefs.ticks && state.game.timerRemaining <= 5 && state.game.timerRemaining > 0) {
        playLastSecondsTick();
        triggerVibrate(60);
      }

      // Time's up!
      if (state.game.timerRemaining <= 0) {
        clearInterval(timerIntervalId);
        state.game.timerRunning = false;
        playTimeUpBuzzer();
        triggerVibrate(800);

        setTimeout(() => {
          showResultScreen(null);
        }, 700);
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    const total = state.prefs.timerDuration;
    const current = Math.max(0, state.game.timerRemaining);
    timerDigits.textContent = current;

    // Circumference = 2 * PI * 85 ~= 534.07
    const circumference = 534.07;
    const progressFrac = current / total;
    const offset = circumference * (1 - progressFrac);
    timerProgress.style.strokeDashoffset = offset;

    // Color alert states
    if (current <= 5) {
      timerDigits.className = 'timer-digits danger';
      timerProgress.setAttribute('class', 'timer-progress danger');
    } else if (current <= Math.floor(total / 3)) {
      timerDigits.className = 'timer-digits warning';
      timerProgress.setAttribute('class', 'timer-progress warning');
    } else {
      timerDigits.className = 'timer-digits';
      timerProgress.setAttribute('class', 'timer-progress');
    }
  }

  function pauseOrResumeTimer() {
    playTapSound();
    if (!state.game.timerRunning) return;
    state.game.timerPaused = !state.game.timerPaused;
    btnPauseDraw.textContent = state.game.timerPaused ? '▶️ Resume' : '⏸️ Pause';
  }

  function stopTimerEarly() {
    playTapSound();
    triggerVibrate(40);
    if (timerIntervalId) clearInterval(timerIntervalId);
    state.game.timerRunning = false;
    showResultScreen(null);
  }

  // -----------------------------------------------------------------
  // Result & Scoring Screen (Half point for Chaos + Standings Strip)
  // -----------------------------------------------------------------
  function showResultScreen(preSelectedGuesser = null) {
    if (timerIntervalId) clearInterval(timerIntervalId);

    const isChaos = state.game.currentPrompt.isChaos ||
                    state.game.currentPrompt.packId === 'chaos' ||
                    state.game.currentPrompt.difficulty === 'Chaos';

    resultPromptName.textContent = state.game.currentPrompt.text;
    resultPromptPack.textContent = isChaos ? '🌀 Chaos' : `${state.game.currentPrompt.packEmoji} ${state.game.currentPrompt.packName}`;
    resultDrawerRole.textContent = `Artist: ${state.game.currentDrawer.name}`;

    // Populate guesser buttons for all other players
    guesserGrid.innerHTML = '';
    const otherPlayers = state.players.filter(p => p.id !== state.game.currentDrawer.id);

    // Half-point option only exists for Chaos prompts when enabled in Settings
    if (isChaos && state.prefs.halfPoint) {
      guesserGrid.classList.add('is-chaos');
      otherPlayers.forEach(p => {
        const card = document.createElement('div');
        card.className = 'guesser-chaos-card';
        card.dataset.playerId = p.id;

        const btnFull = document.createElement('button');
        btnFull.type = 'button';
        btnFull.className = 'btn btn-guesser btn-guesser-full';
        btnFull.textContent = `${p.name} ✓`;
        btnFull.dataset.id = p.id;
        btnFull.dataset.scoreType = 'full';
        btnFull.addEventListener('click', () => {
          handleGuesserChosen(p, 'full');
        });

        const btnHalf = document.createElement('button');
        btnHalf.type = 'button';
        btnHalf.className = 'btn btn-guesser btn-guesser-half';
        btnHalf.textContent = '½ noun only';
        btnHalf.dataset.id = p.id;
        btnHalf.dataset.scoreType = 'half';
        btnHalf.addEventListener('click', () => {
          handleGuesserChosen(p, 'half');
        });

        card.appendChild(btnFull);
        card.appendChild(btnHalf);
        guesserGrid.appendChild(card);
      });
    } else {
      guesserGrid.classList.remove('is-chaos');
      otherPlayers.forEach(p => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-guesser';
        btn.textContent = p.name;
        btn.dataset.id = p.id;
        btn.dataset.scoreType = 'full';
        btn.addEventListener('click', () => {
          handleGuesserChosen(p, 'full');
        });
        guesserGrid.appendChild(btn);
      });
    }

    // Reset verdict & continue button visibility
    verdictCard.classList.add('hidden');
    btnResultContinue.classList.add('hidden');
    btnGuessNobody.classList.remove('selected', 'dimmed');
    guesserSelectionSection.classList.remove('has-guesser');

    // Render compact standings strip
    renderStandingsStrip();

    switchScreen('result');
  }

  function handleGuesserChosen(guesser, scoreType = 'full') {
    playTapSound();
    state.game.hasGuessed = true;
    state.game.currentGuesser = guesser;
    state.game.isHalfPoint = (scoreType === 'half');

    const points = (scoreType === 'half') ? 0.5 : 1.0;

    // Highlight selected button
    guesserGrid.querySelectorAll('.btn-guesser').forEach(b => {
      const isTarget = parseInt(b.dataset.id, 10) === guesser.id && b.dataset.scoreType === scoreType;
      b.classList.toggle('selected', isTarget);
    });

    // Nobody button looks clearly unselected
    guesserSelectionSection.classList.add('has-guesser');
    btnGuessNobody.classList.remove('selected');
    btnGuessNobody.classList.add('dimmed');

    // Update Scores (the artist only scores when enabled in Settings)
    const drawerScores = state.prefs.drawerScores;
    if (drawerScores) {
      state.game.currentDrawer.drawScore += points;
      state.game.currentDrawer.totalScore += points;
    }
    guesser.guessScore += points;
    guesser.totalScore += points;

    // Victory audio & confetti
    playVictorySound();
    triggerVibrate(60);
    triggerConfetti(2500);

    // Pick random verdict
    const verdicts = (window.BD_DATA && window.BD_DATA.verdicts && window.BD_DATA.verdicts.guessed) || [
      'The art world is shaking.', 'Picasso would be proud.'
    ];
    const verdict = verdicts[Math.floor(Math.random() * verdicts.length)];

    verdictQuote.textContent = `"${verdict}"`;
    const ptLabel = (scoreType === 'half') ? '½ pt' : '1 pt';
    const guesserRole = (scoreType === 'half') ? 'Guesser - Noun' : 'Guesser';
    verdictPoints.textContent = drawerScores
      ? `🎉 +${ptLabel}: ${state.game.currentDrawer.name} (Artist) • +${ptLabel}: ${guesser.name} (${guesserRole})`
      : `🎉 +${ptLabel}: ${guesser.name} (${guesserRole})`;
    verdictCard.classList.remove('hidden');

    // Update compact standings strip with new scores
    renderStandingsStrip();

    // Set Continue button text and show it
    updateContinueButton();
    btnResultContinue.classList.remove('hidden');
  }

  function handleNobodyGuessed() {
    playTapSound();
    playMissSound();
    triggerVibrate(80);

    state.game.hasGuessed = false;
    state.game.currentGuesser = null;
    state.game.isHalfPoint = false;

    guesserGrid.querySelectorAll('.btn-guesser').forEach(b => b.classList.remove('selected'));
    guesserSelectionSection.classList.remove('has-guesser');
    btnGuessNobody.classList.remove('dimmed');
    btnGuessNobody.classList.add('selected');

    const verdicts = (window.BD_DATA && window.BD_DATA.verdicts && window.BD_DATA.verdicts.missed) || [
      'Your crayon deserves an apology.', 'Picasso is crying.'
    ];
    const verdict = verdicts[Math.floor(Math.random() * verdicts.length)];

    verdictQuote.textContent = `"${verdict}"`;
    verdictPoints.textContent = 'No points awarded this turn. Better luck next time!';
    verdictCard.classList.remove('hidden');

    // Update compact standings strip
    renderStandingsStrip();

    // Set Continue button text and show it
    updateContinueButton();
    btnResultContinue.classList.remove('hidden');
  }

  function updateContinueButton() {
    const nextTurnIndex = state.game.turnIndex + 1;
    if (nextTurnIndex < state.players.length) {
      const nextPlayer = state.players[nextTurnIndex];
      btnResultContinue.textContent = `Next: ${nextPlayer.name} ➡️`;
    } else if (state.game.round < state.settings.totalRounds) {
      btnResultContinue.textContent = `Start Round ${state.game.round + 1} 🚀`;
    } else {
      btnResultContinue.textContent = 'View Final Results 🏆';
    }
  }

  function renderStandingsStrip() {
    if (!standingsStripChips) return;
    standingsStripChips.innerHTML = '';
    const sorted = [...state.players].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.drawScore - a.drawScore;
    });

    sorted.forEach(p => {
      const chip = document.createElement('div');
      const isDrawer = state.game.currentDrawer && p.id === state.game.currentDrawer.id;
      chip.className = `standings-strip-chip ${isDrawer ? 'highlight' : ''}`;
      chip.innerHTML = `
        <span class="chip-color-dot" style="background-color: ${p.color}"></span>
        <span>${escapeHtml(p.name)}: <strong>${formatScore(p.totalScore)}</strong></span>
      `;
      standingsStripChips.appendChild(chip);
    });
  }

  // -----------------------------------------------------------------
  // Scoreboard Screen (Accessible on-demand from Pass screen)
  // -----------------------------------------------------------------
  function showScoreboard(fromPass = false) {
    state.game.viewingScoreboardFromPass = fromPass;
    scoreRoundBadge.textContent = `Round ${state.game.round} of ${state.settings.totalRounds}`;

    // Sort players by totalScore desc, then drawScore desc
    const sorted = [...state.players].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.drawScore - a.drawScore;
    });

    scoreboardRows.innerHTML = '';
    const ranks = [];
    sorted.forEach((p, idx) => {
      ranks.push(idx > 0 && p.totalScore === sorted[idx - 1].totalScore ? ranks[idx - 1] : idx + 1);
    });
    sorted.forEach((p, idx) => {
      const rank = ranks[idx] - 1;
      const row = document.createElement('div');
      const isCurrentDrawer = state.game.currentDrawer && p.id === state.game.currentDrawer.id;
      row.className = `scoreboard-row ${isCurrentDrawer ? 'highlight' : ''}`;
      row.innerHTML = `
        <span class="score-rank">${rank + 1}</span>
        <span class="score-player">
          <span class="chip-color-dot" style="background-color: ${p.color}"></span>
          ${escapeHtml(p.name)}
        </span>
        <span class="text-center">${formatScore(p.drawScore)}</span>
        <span class="text-center">${formatScore(p.guessScore)}</span>
        <span class="score-total text-right">${formatScore(p.totalScore)}</span>
      `;
      scoreboardRows.appendChild(row);
    });

    if (fromPass) {
      if (state.game.currentDrawer) {
        nextDrawerName.textContent = `${state.game.currentDrawer.name} 🖍️`;
        nextDrawerCard.classList.remove('hidden');
      }
      btnScoreNext.textContent = 'Back to Game ⬅️';
    } else {
      const nextTurnIndex = state.game.turnIndex + 1;
      if (nextTurnIndex < state.players.length) {
        const nextPlayer = state.players[nextTurnIndex];
        nextDrawerName.textContent = `${nextPlayer.name} 🖍️`;
        nextDrawerCard.classList.remove('hidden');
        btnScoreNext.textContent = 'Next Turn ➡️';
      } else if (state.game.round < state.settings.totalRounds) {
        nextDrawerName.textContent = `Round ${state.game.round + 1} Starting!`;
        nextDrawerCard.classList.remove('hidden');
        btnScoreNext.textContent = `Start Round ${state.game.round + 1} 🚀`;
      } else {
        nextDrawerCard.classList.add('hidden');
        btnScoreNext.textContent = 'View Final Results 🏆';
      }
    }

    switchScreen('scoreboard');
  }

  function advanceFromScoreboard() {
    playTapSound();
    if (state.game.viewingScoreboardFromPass) {
      state.game.viewingScoreboardFromPass = false;
      switchScreen('pass');
      return;
    }

    const nextTurnIndex = state.game.turnIndex + 1;
    if (nextTurnIndex < state.players.length) {
      state.game.turnIndex = nextTurnIndex;
      preparePassScreen();
    } else {
      if (state.game.round < state.settings.totalRounds) {
        state.game.round += 1;
        state.game.turnIndex = 0;
        preparePassScreen();
      } else {
        showPodium();
      }
    }
  }

  // -----------------------------------------------------------------
  // Podium & Final Awards Screen
  // Ties: shared rank, shared/tie-broken awards.
  // Players with 0 points don't get a medal.
  // -----------------------------------------------------------------
  function showPodium() {
    playVictorySound();
    triggerVibrate(150);
    triggerConfetti(2500);

    const sorted = [...state.players].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.drawScore - a.drawScore;
    });

    // Calculate ranks with ties (1224 competition rank)
    const ranked = [];
    sorted.forEach((p, idx) => {
      let rank = 1;
      if (idx > 0) {
        if (p.totalScore === sorted[idx - 1].totalScore) {
          rank = ranked[idx - 1].rank;
        } else {
          rank = idx + 1;
        }
      }
      ranked.push({ ...p, rank });
    });

    function getMedalForRank(rank, score) {
      if (score === 0) return '';
      if (rank === 1) return '🥇';
      if (rank === 2) return '🥈';
      if (rank === 3) return '🥉';
      return '';
    }

    // 1st column (Center) -> sorted[0]
    const p1 = ranked[0];
    if (p1) {
      podiumPlayer1.querySelector('.podium-name').textContent = p1.name;
      podiumPlayer1.querySelector('.podium-score').textContent = formatPoints(p1.totalScore);
      podiumPlayer1.querySelector('.podium-medal').textContent = getMedalForRank(p1.rank, p1.totalScore);
      const pillar1 = document.querySelector('#podium-col-1 .podium-pillar');
      if (pillar1) pillar1.textContent = p1.rank;
    }

    // 2nd column (Left) -> sorted[1]
    const p2 = ranked[1];
    if (p2) {
      podiumPlayer2.querySelector('.podium-name').textContent = p2.name;
      podiumPlayer2.querySelector('.podium-score').textContent = formatPoints(p2.totalScore);
      podiumPlayer2.querySelector('.podium-medal').textContent = getMedalForRank(p2.rank, p2.totalScore);
      const pillar2 = document.querySelector('#podium-col-2 .podium-pillar');
      if (pillar2) {
        pillar2.textContent = p2.rank;
        if (p2.rank === 1) {
          pillar2.style.background = 'var(--crayon-yellow)';
          pillar2.style.height = '110px';
        } else {
          pillar2.style.background = '';
          pillar2.style.height = '';
        }
      }
    }

    // 3rd column (Right) -> sorted[2]
    const p3 = ranked[2];
    if (p3) {
      podiumPlayer3.querySelector('.podium-name').textContent = p3.name;
      podiumPlayer3.querySelector('.podium-score').textContent = formatPoints(p3.totalScore);
      podiumPlayer3.querySelector('.podium-medal').textContent = getMedalForRank(p3.rank, p3.totalScore);
      const pillar3 = document.querySelector('#podium-col-3 .podium-pillar');
      if (pillar3) {
        pillar3.textContent = p3.rank;
        if (p3.rank === 1) {
          pillar3.style.background = 'var(--crayon-yellow)';
          pillar3.style.height = '110px';
        } else if (p3.rank === 2) {
          pillar3.style.background = '#E8ECEF';
          pillar3.style.height = '80px';
        } else {
          pillar3.style.background = '';
          pillar3.style.height = '';
        }
      }
    }

    // Calculate Special Awards
    // 1. Blind Picasso: highest drawScore
    const maxDraw = Math.max(...state.players.map(p => p.drawScore));
    const topDrawers = state.players.filter(p => p.drawScore === maxDraw);
    if (maxDraw > 0) {
      if (topDrawers.length === 1) {
        winnerPicasso.textContent = `${topDrawers[0].name} (${formatScore(maxDraw)} draw pts)`;
      } else {
        winnerPicasso.textContent = `${topDrawers.map(p => p.name).join(' & ')} (Tie - ${formatScore(maxDraw)} draw pts)`;
      }
    } else {
      winnerPicasso.textContent = state.prefs.drawerScores ? 'None yet (0 draw pts)' : 'Off (artist scoring disabled)';
    }

    // 2. Mind Reader: highest guessScore
    const maxGuess = Math.max(...state.players.map(p => p.guessScore));
    const topGuessers = state.players.filter(p => p.guessScore === maxGuess);
    if (maxGuess > 0) {
      if (topGuessers.length === 1) {
        winnerMindreader.textContent = `${topGuessers[0].name} (${formatScore(maxGuess)} guess pts)`;
      } else {
        winnerMindreader.textContent = `${topGuessers.map(p => p.name).join(' & ')} (Tie - ${formatScore(maxGuess)} guess pts)`;
      }
    } else {
      winnerMindreader.textContent = 'None yet (0 guess pts)';
    }

    // Full rankings list
    podiumFullList.innerHTML = '';
    ranked.forEach((p) => {
      const isTie = ranked.filter(x => x.rank === p.rank).length > 1;
      const row = document.createElement('div');
      row.className = 'podium-full-row';
      const rankLabel = isTie ? `#${p.rank} (Tie)` : `#${p.rank}`;
      row.innerHTML = `
        <span>${rankLabel} ${escapeHtml(p.name)}</span>
        <span>${formatPoints(p.totalScore)} (${formatScore(p.drawScore)} draw, ${formatScore(p.guessScore)} guess)</span>
      `;
      podiumFullList.appendChild(row);
    });

    switchScreen('podium');
  }

  // -----------------------------------------------------------------
  // Utility Functions
  // -----------------------------------------------------------------
  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, function (m) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[m];
    });
  }

  // -----------------------------------------------------------------
  // Settings Screen
  // -----------------------------------------------------------------
  function prefOptionLabel(key, value) {
    const hit = SETTING_META[key].options.find(o => String(o[0]) === String(value));
    return hit ? hit[1] : String(value);
  }

  function refreshSetupSummary() {
    if (!setupSummaryText) return;
    const p = state.prefs;
    setupSummaryText.textContent = [
      `⏱ ${p.timerDuration}s`,
      prefOptionLabel('mix', p.mix),
      `Twists: ${prefOptionLabel('twists', p.twists)}`,
      `Chaos: ${prefOptionLabel('chaos', p.chaos)}`,
    ].map(seg => seg.replace(/ /g, '\u00A0')).join(' · ') + '\u00A0—\u00A0';
  }

  function buildSettingRow(row) {
    const el = document.createElement('div');
    el.className = `setting-row setting-${row.type}`;
    el.dataset.setting = row.key;
    let control = '';
    let head = '';
    const label = `<div class="setting-label"><span class="setting-label-text">${escapeHtml(row.label)}</span> <span class="default-tag">Default</span></div>`;

    if (row.type === 'toggle') {
      head = `<div class="setting-head">${label}<label class="switch"><input type="checkbox" data-pref="${row.key}" aria-label="${escapeHtml(row.label)}"><span class="slider round"></span></label></div>`;
    } else if (row.type === 'slider') {
      head = `<div class="setting-head">${label}<div class="setting-value"></div></div>`;
      control = `<input type="range" class="range-input" data-pref="${row.key}" min="${row.min}" max="${row.max}" step="${row.step}" aria-label="${escapeHtml(row.label)}">
        <div class="range-ends"><span>${row.fmt(row.min)}</span><span>${row.fmt(row.max)}</span></div>`;
    } else if (row.type === 'stepper') {
      head = `<div class="setting-head">${label}<div class="stepper">
          <button type="button" class="stepper-btn" data-step="-1" aria-label="Fewer">−</button>
          <span class="stepper-value"></span>
          <button type="button" class="stepper-btn" data-step="1" aria-label="More">+</button>
        </div></div>`;
    } else if (row.type === 'seg') {
      head = `<div class="setting-head">${label}</div>`;
      control = '<div class="segmented-control">' + row.options.map(o =>
        `<button type="button" class="segment-btn" data-pref="${row.key}" data-value="${o[0]}">${escapeHtml(o[1])}</button>`
      ).join('') + '</div>';
    }
    el.innerHTML = head + control + '<div class="setting-desc"></div>';
    return el;
  }

  function renderSettings() {
    if (!settingsList) return;
    settingsList.innerHTML = '';
    SETTING_GROUPS.forEach((group) => {
      const card = document.createElement('div');
      card.className = 'sketch-card setup-section settings-group';
      const title = document.createElement('div');
      title.className = 'section-header';
      title.innerHTML = `<h3>${group.title}</h3>`;
      card.appendChild(title);
      group.rows.forEach(row => card.appendChild(buildSettingRow(row)));
      settingsList.appendChild(card);
    });

    // Data group (not stored settings)
    const data = document.createElement('div');
    data.className = 'sketch-card setup-section settings-group';
    data.innerHTML = `
      <div class="section-header"><h3>🗂️ Data</h3></div>
      <div class="setting-desc setting-desc-block">Settings apply to the next game you start.</div>
      <div class="data-buttons">
        <button type="button" id="btn-reset-settings" class="btn btn-secondary btn-block">Reset to defaults</button>
        <button type="button" id="btn-clear-players" class="btn btn-danger btn-block">Clear saved players</button>
      </div>`;
    settingsList.appendChild(data);
    refreshSettings();
  }

  function refreshSettings() {
    if (!settingsList) return;
    settingsList.querySelectorAll('.setting-row').forEach((el) => {
      const key = el.dataset.setting;
      const meta = SETTING_META[key];
      const value = state.prefs[key];
      const isDefault = value === PREF_DEFAULTS[key];
      el.querySelector('.default-tag').classList.toggle('hidden', !isDefault);
      const desc = el.querySelector('.setting-desc');
      desc.textContent = meta.desc || '';
      desc.classList.toggle('hidden', !meta.desc && meta.type !== 'seg');

      if (meta.type === 'toggle') {
        el.querySelector('input[type="checkbox"]').checked = value;
      } else if (meta.type === 'slider') {
        const input = el.querySelector('input[type="range"]');
        input.value = value;
        input.style.setProperty('--pct', ((value - meta.min) / (meta.max - meta.min) * 100) + '%');
        el.querySelector('.setting-value').textContent = meta.fmt(value);
        const disabled = !!meta.requires && !state.prefs[meta.requires];
        input.disabled = disabled;
        el.classList.toggle('is-disabled', disabled);
      } else if (meta.type === 'stepper') {
        el.querySelector('.stepper-value').textContent = value;
        el.querySelector('[data-step="-1"]').disabled = value <= meta.min;
        el.querySelector('[data-step="1"]').disabled = value >= meta.max;
      } else if (meta.type === 'seg') {
        el.querySelectorAll('.segment-btn').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.value === String(value));
        });
        const opt = meta.options.find(o => String(o[0]) === String(value));
        desc.textContent = opt ? opt[2] : '';
      }
    });
  }

  function setPref(key, value) {
    state.prefs[key] = sanitizePref(key, value);
    savePrefs();
    if (key === 'volume' || key === 'sound') applyVolume();
    refreshSettings();
    refreshSetupSummary();
  }

  function resetPrefs() {
    state.prefs = Object.assign({}, PREF_DEFAULTS);
    savePrefs();
    applyVolume();
    refreshSettings();
    refreshSetupSummary();
  }

  function clearSavedPlayers() {
    try {
      localStorage.removeItem(STORAGE_KEY_PLAYERS);
    } catch (e) {
      console.warn('Could not clear saved players', e);
    }
    state.players = DEFAULT_PLAYERS.map((name, i) => ({
      id: i + 1,
      name: name,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      drawScore: 0,
      guessScore: 0,
      totalScore: 0,
      skipsUsed: 0,
    }));
    renderPlayerChips();
  }

  function openSettings(from) {
    state.settingsFrom = from === 'setup' ? 'setup' : 'home';
    if (!settingsList.children.length) renderSettings();
    else refreshSettings();
    switchScreen('settings');
  }

  function closeSettings() {
    const to = state.settingsFrom || 'home';
    if (to === 'setup') {
      renderPlayerChips();
      syncSetupControls();
    }
    switchScreen(to);
  }

  function initSettingsListeners() {
    document.getElementById('btn-home-settings').addEventListener('click', () => {
      playTapSound();
      openSettings('home');
    });
    document.getElementById('btn-setup-settings').addEventListener('click', () => {
      playTapSound();
      openSettings('setup');
    });
    setupSummaryBtn.addEventListener('click', () => {
      playTapSound();
      openSettings('setup');
    });
    document.getElementById('btn-settings-back').addEventListener('click', () => {
      playTapSound();
      closeSettings();
    });

    settingsList.addEventListener('click', (e) => {
      const seg = e.target.closest('.segment-btn');
      if (seg && seg.dataset.pref) {
        setPref(seg.dataset.pref, seg.dataset.value);
        playTapSound();
        return;
      }
      const stepBtn = e.target.closest('.stepper-btn');
      if (stepBtn && !stepBtn.disabled) {
        const key = stepBtn.closest('.setting-row').dataset.setting;
        setPref(key, state.prefs[key] + parseInt(stepBtn.dataset.step, 10));
        playTapSound();
        return;
      }
      if (e.target.closest('#btn-reset-settings')) {
        playTapSound();
        showAppConfirm('Reset settings?', 'Every setting goes back to its default. Players and packs are kept.', 'Reset', () => {
          resetPrefs();
        });
        return;
      }
      if (e.target.closest('#btn-clear-players')) {
        playTapSound();
        showAppConfirm('Clear saved players?', 'The saved player list is deleted and the default four come back.', 'Clear', () => {
          clearSavedPlayers();
          showAppAlert('Saved players cleared.', 'Done');
        });
      }
    });

    settingsList.addEventListener('input', (e) => {
      const input = e.target;
      if (input.matches('input[type="range"]')) {
        setPref(input.dataset.pref, input.value);
      }
    });

    settingsList.addEventListener('change', (e) => {
      const input = e.target;
      if (input.matches('input[type="range"]')) {
        playTapSound(); // audible preview at the new volume
      } else if (input.matches('input[type="checkbox"]')) {
        setPref(input.dataset.pref, input.checked);
        playTapSound();
      }
    });

    btnConfirmOk.addEventListener('click', () => {
      const cb = confirmCallback;
      hideAppConfirm();
      if (cb) cb();
    });
    btnConfirmCancel.addEventListener('click', () => {
      playTapSound();
      hideAppConfirm();
    });
  }

  // -----------------------------------------------------------------
  // Event Listeners Initialization
  // -----------------------------------------------------------------
  function initEventListeners() {
    // Audio context unlock on first tap
    document.addEventListener('pointerdown', () => {
      getAudioContext();
    }, { once: true });

    // Home Screen
    document.getElementById('btn-home-play').addEventListener('click', () => {
      playTapSound();
      renderPlayerChips();
      renderPacks();
      syncSetupControls();
      switchScreen('setup');
    });

    document.getElementById('btn-home-rules').addEventListener('click', () => {
      playTapSound();
      modalRules.classList.remove('hidden');
    });

    // Rules Modal
    document.getElementById('btn-close-rules').addEventListener('click', () => {
      playTapSound();
      modalRules.classList.add('hidden');
    });
    document.getElementById('btn-ok-rules').addEventListener('click', () => {
      playTapSound();
      modalRules.classList.add('hidden');
    });

    // Alert Modal Listeners
    if (btnModalAlertOk) {
      btnModalAlertOk.addEventListener('click', () => {
        playTapSound();
        hideAppAlert();
      });
    }
    if (btnCloseAlert) {
      btnCloseAlert.addEventListener('click', () => {
        playTapSound();
        hideAppAlert();
      });
    }

    // Setup Back
    document.getElementById('btn-setup-back').addEventListener('click', () => {
      playTapSound();
      switchScreen('home');
    });

    // Add Player Form
    btnAddPlayer.addEventListener('click', () => {
      playTapSound();
      addPlayer(inputPlayerName.value);
      inputPlayerName.value = '';
    });
    inputPlayerName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        playTapSound();
        addPlayer(inputPlayerName.value);
        inputPlayerName.value = '';
      }
    });

    // Remove Player Chip delegate
    playerChipsContainer.addEventListener('click', (e) => {
      if (e.target.classList.contains('chip-remove-btn')) {
        playTapSound();
        const id = parseInt(e.target.dataset.id, 10);
        removePlayer(id);
      }
    });

    initSettingsListeners();

    // Difficulty Segmented Control
    diffSegmented.addEventListener('click', (e) => {
      const btn = e.target.closest('.segment-btn');
      if (!btn) return;
      playTapSound();
      diffSegmented.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.settings.difficulty = btn.dataset.diff;
      savePersistedData();
    });

    // Rounds Segmented Control
    roundsSegmented.addEventListener('click', (e) => {
      const btn = e.target.closest('.segment-btn');
      if (!btn) return;
      playTapSound();
      roundsSegmented.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.settings.totalRounds = parseInt(btn.dataset.rounds, 10);
      savePersistedData();
    });

    // Start Game Button
    btnStartGame.addEventListener('click', () => {
      playTapSound();
      startNewGame();
    });

    // Pass Screen Ready Button
    btnPassReady.addEventListener('click', () => {
      playTapSound();
      startChallengeRoll();
    });

    // Pass Screen Scores Button
    if (btnPassScores) {
      btnPassScores.addEventListener('click', () => {
        playTapSound();
        showScoreboard(true);
      });
    }

    // Challenge Screen Next Button
    btnChallengeNext.addEventListener('click', () => {
      playTapSound();
      prepareSecretPrompt();
    });

    // Secret Prompt Hold to Reveal
    const startHold = (e) => {
      e.preventDefault();
      triggerVibrate(25);
      btnHoldReveal.classList.add('holding');
      promptCard.classList.add('revealed');
    };
    const endHold = (e) => {
      btnHoldReveal.classList.remove('holding');
      promptCard.classList.remove('revealed');
    };

    btnHoldReveal.addEventListener('pointerdown', startHold);
    btnHoldReveal.addEventListener('pointerup', endHold);
    btnHoldReveal.addEventListener('pointercancel', endHold);
    btnHoldReveal.addEventListener('pointerleave', endHold);
    btnHoldReveal.addEventListener('contextmenu', (e) => e.preventDefault());

    // Skip Prompt Button
    btnSkipPrompt.addEventListener('click', skipPrompt);

    // Prompt Ready to Draw Button
    btnPromptReady.addEventListener('click', () => {
      playTapSound();
      startDrawPhase();
    });

    // Draw Screen Actions
    btnGotItEarly.addEventListener('click', stopTimerEarly);
    btnPauseDraw.addEventListener('click', pauseOrResumeTimer);

    // Result Screen Actions
    btnGuessNobody.addEventListener('click', handleNobodyGuessed);
    btnResultContinue.addEventListener('click', () => {
      playTapSound();
      const nextTurnIndex = state.game.turnIndex + 1;
      if (nextTurnIndex < state.players.length) {
        state.game.turnIndex = nextTurnIndex;
        preparePassScreen();
      } else if (state.game.round < state.settings.totalRounds) {
        state.game.round += 1;
        state.game.turnIndex = 0;
        preparePassScreen();
      } else {
        showPodium();
      }
    });

    // Scoreboard Screen Buttons
    btnScoreNext.addEventListener('click', advanceFromScoreboard);
    if (btnScoreBack) {
      btnScoreBack.addEventListener('click', () => {
        playTapSound();
        state.game.viewingScoreboardFromPass = false;
        switchScreen('pass');
      });
    }

    // Podium Screen Actions
    btnPodiumAgain.addEventListener('click', () => {
      playTapSound();
      startNewGame();
    });
    btnPodiumHome.addEventListener('click', () => {
      playTapSound();
      renderPlayerChips();
      renderPacks();
      syncSetupControls();
      switchScreen('setup');
    });

    // Quit Modal Actions
    document.getElementById('btn-modal-cancel').addEventListener('click', () => {
      playTapSound();
      modalQuit.classList.add('hidden');
    });
    document.getElementById('btn-modal-confirm').addEventListener('click', () => {
      playTapSound();
      modalQuit.classList.add('hidden');
      if (timerIntervalId) clearInterval(timerIntervalId);
      if (countdownIntervalId) {
        clearInterval(countdownIntervalId);
        countdownIntervalId = null;
        countdownOverlay.classList.add('hidden');
      }
      state.game.active = false;
      switchScreen('home');
    });

    // Debug URL Hash Support (e.g. #debug=draw or #debug=podium)
    window.addEventListener('hashchange', checkDebugHash);
  }

  // -----------------------------------------------------------------
  // Debug Helpers for Testing & Headless Verification
  // -----------------------------------------------------------------
  function checkDebugHash() {
    const hash = window.location.hash;
    const match = hash.match(/debug=([a-z0-9_-]+)/i);
    if (match && match[1]) {
      const opts = {};
      if (hash.includes('hint=50')) opts.hint = 50;
      if (hash.includes('hint=25')) opts.hint = 25;
      if (hash.includes('chaos=true')) opts.chaos = true;
      if (hash.includes('half=true')) opts.half = true;
      if (hash.includes('tie=true')) opts.tie = true;
      window.debugJump(match[1], opts);
    }
  }

  window.getTwistPool = getTwistPool;
  window.getValidTwists = getValidTwists;
  window.rollChallenge = rollChallenge;
  window.pickRandomPrompt = pickRandomPrompt;
  window.formatScore = formatScore;
  window.formatPoints = formatPoints;
  window.generateLetterHint = generateLetterHint;
  window.getWordCount = getWordCount;
  window.showAppAlert = showAppAlert;
  window.hideAppAlert = hideAppAlert;
  window.state = state;
  window.updateHints = updateHints;
  window.getHintThresholds = getHintThresholds;
  window.PREF_DEFAULTS = PREF_DEFAULTS;
  window.getMasterGainValue = () => (masterGain ? masterGain.gain.value : null);

  window.forceAfterDarkTwist = function () {
    const afterDarkPack = window.BD_DATA && window.BD_DATA.packs ? window.BD_DATA.packs.find(p => p.id === 'afterdark') : null;
    const twist = (afterDarkPack && afterDarkPack.twists && afterDarkPack.twists[0]) || { emoji: "🎷", text: "Everyone hums sexy saxophone music while you draw." };
    state.game.currentTwist = twist;
    if (twistEmoji && twistText && twistCard) {
      twistEmoji.textContent = twist.emoji;
      twistText.textContent = twist.text;
      twistCard.classList.remove('hidden');
    }
    return twist;
  };

  window.debugJump = function (screenName, options = {}) {
    console.log('[DEBUG] Jumping to screen:', screenName, options);

    // Ensure mock state is set up for realistic rendering
    if (!state.game.currentDrawer) {
      state.game.currentDrawer = state.players[0] || { id: 1, name: 'Alex', color: '#FF3366', drawScore: 2, guessScore: 3, totalScore: 5 };
    }
    if (!state.game.currentChallenge) {
      state.game.currentChallenge = { id: 'eyes', emoji: '🙈', title: 'Eyes Closed', text: 'Close your eyes and keep them shut!' };
    }
    if (options.twist) {
      state.game.currentTwist = options.twist;
    } else if (options.afterDarkTwist || window.location.hash.includes('twist=afterdark')) {
      const afterDarkPack = window.BD_DATA && window.BD_DATA.packs ? window.BD_DATA.packs.find(p => p.id === 'afterdark') : null;
      state.game.currentTwist = (afterDarkPack && afterDarkPack.twists && afterDarkPack.twists[0]) || { emoji: "🎷", text: "Everyone hums sexy saxophone music while you draw." };
    } else if (!state.game.currentTwist) {
      state.game.currentTwist = { emoji: '〰️', text: 'Don\'t lift the crayon. One continuous line.' };
    }

    if (options.chaos || window.location.hash.includes('chaos=true')) {
      state.game.currentPrompt = {
        text: 'MUSCULAR CLOUD',
        packName: 'Chaos',
        packEmoji: '🌀',
        packId: 'chaos',
        difficulty: 'Chaos',
        isChaos: true,
        adjective: 'Muscular',
        noun: 'Cloud'
      };
    } else if (!state.game.currentPrompt) {
      state.game.currentPrompt = { text: 'ROLLER COASTER', packName: 'Classics', packEmoji: '🎨', packId: 'classic', difficulty: 'Medium', isChaos: false };
    }

    if (screenName === 'setup') {
      renderPlayerChips();
      renderPacks();
      syncSetupControls();
    } else if (screenName === 'settings') {
      openSettings(options.from || 'home');
    } else if (screenName === 'pass') {
      preparePassScreen();
    } else if (screenName === 'challenge') {
      if (challengeSubtitle) challengeSubtitle.textContent = 'Your challenge:';
      wheelSlot.parentElement.classList.add('hidden');
      challengeDrawerTag.textContent = `Turn: ${state.game.currentDrawer.name}`;
      challengeResultEmoji.textContent = state.game.currentChallenge.emoji;
      challengeResultTitle.textContent = state.game.currentChallenge.title;
      challengeResultDesc.textContent = state.game.currentChallenge.text;
      challengeResultCard.classList.remove('hidden');
      twistEmoji.textContent = state.game.currentTwist.emoji;
      twistText.textContent = state.game.currentTwist.text;
      twistCard.classList.remove('hidden');
      btnChallengeNext.classList.remove('hidden');
    } else if (screenName === 'prompt') {
      prepareSecretPrompt();
      if (options.reveal || window.location.hash.includes('reveal=true')) {
        promptCard.classList.add('revealed');
      }
    } else if (screenName === 'draw') {
      drawDrawerName.textContent = `Drawing: ${state.game.currentDrawer.name}`;
      drawChallengePill.textContent = `${state.game.currentChallenge.emoji} ${state.game.currentChallenge.title}`;
      const thresholds = getHintThresholds() || {
        pack: Math.floor(state.prefs.timerDuration * 0.5),
        letters: Math.floor(state.prefs.timerDuration * 0.25),
      };
      if (options.hint === 25 || window.location.hash.includes('hint=25')) {
        state.game.timerRemaining = thresholds.letters;
      } else if (options.hint === 50 || window.location.hash.includes('hint=50')) {
        state.game.timerRemaining = thresholds.pack;
      } else {
        state.game.timerRemaining = 45;
      }
      updateTimerDisplay();
      updateHints(state.game.timerRemaining);
    } else if (screenName === 'result') {
      showResultScreen();
      if (options.half || window.location.hash.includes('half=true')) {
        if (state.players.length > 1) {
          handleGuesserChosen(state.players[1], 'half');
        }
      } else if (state.players.length > 1) {
        handleGuesserChosen(state.players[1], 'full');
      }
    } else if (screenName === 'scoreboard') {
      state.players[0].drawScore = 3; state.players[0].guessScore = 2; state.players[0].totalScore = 5;
      state.players[1].drawScore = 2; state.players[1].guessScore = 4; state.players[1].totalScore = 6;
      state.players[2].drawScore = 1; state.players[2].guessScore = 2; state.players[2].totalScore = 3;
      state.players[3].drawScore = 2; state.players[3].guessScore = 1; state.players[3].totalScore = 3;
      showScoreboard();
    } else if (screenName === 'podium') {
      if (options.tie || window.location.hash.includes('tie=true')) {
        // Tied podium scenario: Alex and Sam tied for 1st with 4 pts, Bob has 0 pts
        state.players[0].drawScore = 2; state.players[0].guessScore = 2; state.players[0].totalScore = 4;
        state.players[1].drawScore = 2; state.players[1].guessScore = 2; state.players[1].totalScore = 4;
        state.players[2].drawScore = 1; state.players[2].guessScore = 1; state.players[2].totalScore = 2;
        state.players[3].drawScore = 0; state.players[3].guessScore = 0; state.players[3].totalScore = 0;
      } else {
        state.players[0].drawScore = 3; state.players[0].guessScore = 3; state.players[0].totalScore = 6;
        state.players[1].drawScore = 2; state.players[1].guessScore = 2; state.players[1].totalScore = 4;
        state.players[2].drawScore = 1; state.players[2].guessScore = 2; state.players[2].totalScore = 3;
        state.players[3].drawScore = 1; state.players[3].guessScore = 1; state.players[3].totalScore = 2;
      }
      showPodium();
    }

    if (screenName !== 'settings') switchScreen(screenName);
  };

  // -----------------------------------------------------------------
  // Initialization
  // -----------------------------------------------------------------
  function init() {
    loadPersistedData();
    initConfetti();
    initEventListeners();

    if (window.location.hash) {
      checkDebugHash();
    } else {
      switchScreen('home');
    }
  }

  // Run when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
