// Full automated verification test for Blind Drawing game logic

const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.callbacks = new Map();
    this.errors = [];

    this.ready = new Promise(resolve => {
      this.ws.onopen = () => resolve();
    });

    this.ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        console.error('[CONSOLE ERROR]', msg.params.args);
        this.errors.push(msg.params);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        console.error('[EXCEPTION THROWN]', msg.params.exceptionDetails);
        this.errors.push(msg.params.exceptionDetails);
      }
      if (msg.id && this.callbacks.has(msg.id)) {
        const { resolve, reject } = this.callbacks.get(msg.id);
        this.callbacks.delete(msg.id);
        if (msg.error) reject(msg.error);
        else resolve(msg.result);
      }
    };
  }

  async send(method, params = {}) {
    await this.ready;
    const msgId = this.id++;
    return new Promise((resolve, reject) => {
      this.callbacks.set(msgId, { resolve, reject });
      this.ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval failed: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : null;
  }
}

async function run() {
  const port = 9555;
  console.log('Starting headless chromium for end-to-end game logic verification...');
  const proc = spawn('chromium', [
    '--headless',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    'about:blank'
  ]);

  try {
    let list = null;
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      try {
        list = await fetchJson(`http://127.0.0.1:${port}/json/list`);
        if (list && list.length > 0) break;
      } catch (e) {}
    }
    if (!list) throw new Error('Could not connect to CDP');

    const cdp = new CDPClient(list[0].webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const indexPath = path.resolve(__dirname, '../assets/index.html');
    await cdp.send('Page.navigate', { url: `file://${indexPath}` });
    await sleep(600);

    console.log('Test 1: Check initial home screen...');
    const homeActive = await cdp.eval('document.getElementById("screen-home").classList.contains("active")');
    if (!homeActive) throw new Error('Home screen should be active on load');
    console.log('  PASS: Home screen is active.');

    console.log('Test 2: Click Play button -> Setup screen...');
    await cdp.eval('document.getElementById("btn-home-play").click()');
    await sleep(200);
    const setupActive = await cdp.eval('document.getElementById("screen-setup").classList.contains("active")');
    if (!setupActive) throw new Error('Setup screen should be active after Play click');
    console.log('  PASS: Setup screen is active.');

    console.log('Test 3: Verify players & prompt packs loaded...');
    const playerCount = await cdp.eval('document.querySelectorAll(".player-chip").length');
    const packCount = await cdp.eval('document.querySelectorAll(".pack-card").length');
    if (playerCount < 2) throw new Error(`Expected at least 2 players, got ${playerCount}`);
    if (packCount < 5) throw new Error(`Expected prompt packs loaded, got ${packCount}`);
    console.log(`  PASS: ${playerCount} players and ${packCount} packs loaded.`);

    console.log('Test 4: Start game -> Pass screen (copy & grammar)...');
    await cdp.eval('document.getElementById("btn-start-game").click()');
    await sleep(200);
    const passActive = await cdp.eval('document.getElementById("screen-pass").classList.contains("active")');
    if (!passActive) throw new Error('Pass screen should be active after Start Game click');
    const passBtnText = await cdp.eval('document.getElementById("btn-pass-ready").textContent.trim()');
    if (passBtnText.includes("I'm") || passBtnText.includes("I'M")) {
      throw new Error(`Pass button should not use "I'm": got "${passBtnText}"`);
    }
    const hasScoresBtn = await cdp.eval('!document.getElementById("btn-pass-scores").classList.contains("hidden")');
    if (!hasScoresBtn) throw new Error('Pass screen must have accessible Scores button');
    console.log(`  PASS: Pass screen active with button text "${passBtnText}" and Scores button.`);

    console.log('Test 5: Ready to roll challenge...');
    await cdp.eval('document.getElementById("btn-pass-ready").click()');
    await sleep(200);
    const challengeActive = await cdp.eval('document.getElementById("screen-challenge").classList.contains("active")');
    if (!challengeActive) throw new Error('Challenge screen should be active');
    const challengeTag = await cdp.eval('document.getElementById("challenge-drawer-tag").textContent');
    if (challengeTag.includes("'s Turn")) throw new Error(`Challenge tag should use "Turn: Name", got "${challengeTag}"`);
    console.log('  Waiting for wheel spin to land...');
    await sleep(2000);
    const challengeTitle = await cdp.eval('document.getElementById("challenge-result-title").textContent');
    if (!challengeTitle) throw new Error('Challenge title should be populated');
    console.log(`  PASS: Challenge landed on "${challengeTitle}" with tag "${challengeTag}".`);

    console.log('Test 6: Advance to secret prompt...');
    await cdp.eval('document.getElementById("btn-challenge-next").click()');
    await sleep(200);
    const promptActive = await cdp.eval('document.getElementById("screen-prompt").classList.contains("active")');
    if (!promptActive) throw new Error('Prompt screen should be active');
    const promptWord = await cdp.eval('document.getElementById("prompt-word").textContent');
    if (!promptWord) throw new Error('Prompt word should not be empty');
    const skipBtnText = await cdp.eval('document.getElementById("btn-skip-prompt").textContent.trim()');
    if (skipBtnText.includes("Skip Prompt ( 1 FREE )")) {
      throw new Error(`Skip button text should be cleanly formatted: got "${skipBtnText}"`);
    }
    console.log(`  PASS: Secret prompt rolled: "${promptWord}", skip: "${skipBtnText}".`);

    console.log('Test 7: Advance to draw phase (Countdown -> Peek removed -> Hints)...');
    await cdp.eval('document.getElementById("btn-prompt-ready").click()');
    await sleep(200);
    const drawActive = await cdp.eval('document.getElementById("screen-draw").classList.contains("active")');
    if (!drawActive) throw new Error('Draw screen should be active');
    const peekExists = await cdp.eval('document.getElementById("btn-peek-prompt") !== null');
    if (peekExists) throw new Error('Peek prompt button must be removed from the draw screen');
    const drawerPill = await cdp.eval('document.getElementById("draw-drawer-name").textContent');
    if (drawerPill.includes("is Drawing")) throw new Error(`Drawer pill should use "Drawing: Name", got "${drawerPill}"`);
    console.log('  Waiting through 3-2-1 countdown...');
    await sleep(3500);
    console.log('  PASS: Countdown finished, peek button removed, drawer pill: ' + drawerPill);

    console.log('Test 8: Verify Guesser hints timing (50% and 25%)...');
    // Test hint at 50%
    await cdp.eval('window.debugJump("draw", { hint: 50 })');
    await sleep(150);
    const hint50 = await cdp.eval('(() => ({ categoryHidden: document.getElementById("hint-category-row").classList.contains("hidden"), lettersHidden: document.getElementById("hint-letters-row").classList.contains("hidden"), packName: document.getElementById("hint-pack-name").textContent, wordCount: document.getElementById("hint-word-count").textContent }))()');
    if (hint50.categoryHidden) throw new Error('Category row should be visible at 50% time');
    if (!hint50.lettersHidden) throw new Error('Letters row should be hidden at 50% time');
    if (!hint50.packName || !hint50.wordCount) throw new Error('Pack name and word count must be populated at 50%');
    console.log(`  PASS: At 50% time: "${hint50.packName} • ${hint50.wordCount}", letters hidden.`);

    // Test hint at 25%
    await cdp.eval('window.debugJump("draw", { hint: 25 })');
    await sleep(150);
    const hint25 = await cdp.eval('(() => ({ categoryHidden: document.getElementById("hint-category-row").classList.contains("hidden"), lettersHidden: document.getElementById("hint-letters-row").classList.contains("hidden"), letters: document.getElementById("hint-letters-text").textContent }))()');
    if (hint25.categoryHidden || hint25.lettersHidden) throw new Error('Both category and letters should be visible at 25%');
    if (!hint25.letters.includes('_')) throw new Error(`Letters hint should contain underscores: got "${hint25.letters}"`);
    console.log(`  PASS: At 25% time: letters revealed "${hint25.letters}".`);

    console.log('Test 9: Guesser hints for Chaos prompt show "🌀 Chaos"...');
    await cdp.eval('window.debugJump("draw", { hint: 50, chaos: true })');
    await sleep(150);
    const chaosPackName = await cdp.eval('document.getElementById("hint-pack-name").textContent');
    if (!chaosPackName.includes('Chaos') || !chaosPackName.includes('🌀')) {
      throw new Error(`Chaos prompt hint should show "🌀 Chaos", got "${chaosPackName}"`);
    }
    console.log(`  PASS: Chaos hint pack shows "${chaosPackName}".`);

    console.log('Test 10: Result screen with compact standings strip & unselected Nobody button...');
    await cdp.eval('window.debugJump("result")');
    await sleep(200);
    const standingsRendered = await cdp.eval('document.querySelectorAll(".standings-strip-chip").length');
    if (standingsRendered < 2) throw new Error(`Standings strip should show player chips, found ${standingsRendered}`);
    const nobodyDimmed = await cdp.eval('document.getElementById("btn-guess-nobody").classList.contains("dimmed")');
    if (!nobodyDimmed) throw new Error('Nobody button should be dimmed/unselected after picking a guesser');
    console.log(`  PASS: Result screen shows ${standingsRendered} standings chips, Nobody button is dimmed.`);

    console.log('Test 11: Fewer taps per turn (Result advances straight to Next Pass screen)...');
    const continueBtnText = await cdp.eval('document.getElementById("btn-result-continue").textContent.trim()');
    if (!continueBtnText.includes('Next')) {
      throw new Error(`Continue button should advance to next turn directly, got "${continueBtnText}"`);
    }
    await cdp.eval('document.getElementById("btn-result-continue").click()');
    await sleep(200);
    const passScreenDirect = await cdp.eval('document.getElementById("screen-pass").classList.contains("active")');
    if (!passScreenDirect) throw new Error('Result button should advance straight to Pass screen, skipping scoreboard stop');
    console.log('  PASS: Result screen advanced directly to Pass screen (<= 4 taps per turn achieved).');

    console.log('Test 12: Pass screen "Scores" button opens on-demand Scoreboard and returns...');
    await cdp.eval('document.getElementById("btn-pass-scores").click()');
    await sleep(200);
    const scoreActive = await cdp.eval('document.getElementById("screen-scoreboard").classList.contains("active")');
    if (!scoreActive) throw new Error('Scores button should open scoreboard');
    const backBtnText = await cdp.eval('document.getElementById("btn-score-next").textContent.trim()');
    if (!backBtnText.includes('Back')) throw new Error(`Scoreboard button should say Back to Game, got "${backBtnText}"`);
    await cdp.eval('document.getElementById("btn-score-next").click()');
    await sleep(200);
    const passRestored = await cdp.eval('document.getElementById("screen-pass").classList.contains("active")');
    if (!passRestored) throw new Error('Back to Game should return to pass screen');
    console.log('  PASS: Scores button opens on-demand scoreboard and returns cleanly to Pass screen.');

    console.log('Test 13: Half-point scoring for Chaos prompt...');
    await cdp.eval('window.debugJump("result", { chaos: true })');
    await sleep(200);
    const halfBtnCount = await cdp.eval('document.querySelectorAll(".btn-guesser-half").length');
    if (halfBtnCount === 0) throw new Error('Chaos prompt result screen must show "½ noun only" option');
    // Tap half-point option
    await cdp.eval('document.querySelector(".btn-guesser-half").click()');
    await sleep(200);
    const verdictPtsText = await cdp.eval('document.getElementById("verdict-points").textContent');
    if (!verdictPtsText.includes('½ pt')) {
      throw new Error(`Half point verdict text must mention +½ pt: got "${verdictPtsText}"`);
    }
    // Verify formatScore
    const scoreFormatCheck = await cdp.eval('(() => [window.formatScore(0), window.formatScore(0.5), window.formatScore(1), window.formatScore(1.5), window.formatScore(2)])()');
    if (scoreFormatCheck[1] !== '½' || scoreFormatCheck[3] !== '1½') {
      throw new Error(`Score format error: expected ['0','½','1','1½','2'], got ${JSON.stringify(scoreFormatCheck)}`);
    }
    console.log(`  PASS: Half-point option works, scores format correctly: ${JSON.stringify(scoreFormatCheck)}.`);

    console.log('Test 14: Podium handling ties and 0-point players...');
    await cdp.eval('window.debugJump("podium", { tie: true })');
    await sleep(200);
    const podiumRanks = await cdp.eval('(() => ({ p1Rank: document.querySelector("#podium-col-1 .podium-pillar").textContent.trim(), p2Rank: document.querySelector("#podium-col-2 .podium-pillar").textContent.trim(), p1Medal: document.getElementById("podium-player-1").querySelector(".podium-medal").textContent.trim(), p2Medal: document.getElementById("podium-player-2").querySelector(".podium-medal").textContent.trim(), p4Medal: (() => { const rows = Array.from(document.querySelectorAll(".podium-full-row")); const last = rows[rows.length - 1]; return last ? last.textContent : ""; })() }))()');
    if (podiumRanks.p1Rank !== '1' || podiumRanks.p2Rank !== '1') {
      throw new Error(`Tied players for 1st must both display rank 1: got p1=${podiumRanks.p1Rank}, p2=${podiumRanks.p2Rank}`);
    }
    if (podiumRanks.p1Medal !== '🥇' || podiumRanks.p2Medal !== '🥇') {
      throw new Error(`Tied players for 1st must both receive 🥇 medal: got p1=${podiumRanks.p1Medal}, p2=${podiumRanks.p2Medal}`);
    }
    console.log(`  PASS: Tied podium verified (both Rank 1 with 🥇).`);

    console.log('Test 15: In-App Alert replaces native alert()...');
    await cdp.eval('window.showAppAlert("Test Alert Message", "Notice")');
    await sleep(200);
    const alertVisible = await cdp.eval('!document.getElementById("modal-alert").classList.contains("hidden")');
    if (!alertVisible) throw new Error('In-app modal alert should be visible');
    const alertMsg = await cdp.eval('document.getElementById("modal-alert-message").textContent');
    if (alertMsg !== 'Test Alert Message') throw new Error(`Alert message mismatch: got "${alertMsg}"`);
    await cdp.eval('document.getElementById("btn-modal-alert-ok").click()');
    await sleep(200);
    const alertClosed = await cdp.eval('document.getElementById("modal-alert").classList.contains("hidden")');
    if (!alertClosed) throw new Error('In-app alert should close on OK click');
    console.log('  PASS: In-app alert modal displays and closes properly without native alert().');

    console.log('Test 16: Statistical verification of probabilities (5,000 simulated rolls)...');
    const stats = await cdp.eval(`(() => {
      const N = 5000;
      let eyesCount = 0, handCount = 0, bothCount = 0;
      let singleTwistCount = 0, singleCount = 0, singleEligibleCount = 0;
      let bothTwistCount = 0, bothTotalCount = 0, bothEligibleCount = 0;
      let hardTwistCount = 0, afterDarkTwistCount = 0;
      let chaosCount = 0;
      let easyCount = 0, medCount = 0, hardCount = 0, packPromptCount = 0;

      window.state.prefs.chaos = 'some';
      window.state.prefs.mix = 'normal';
      window.state.prefs.twists = 'rare';
      window.state.settings.difficulty = 'mixed';

      for (let i = 0; i < N; i++) {
        const prompt = (window.state.sessionUsedPrompts.clear(), window.state.game.usedPrompts.clear(), window.pickRandomPrompt());
        if (prompt.isChaos) chaosCount++;
        else {
          packPromptCount++;
          const d = prompt.difficulty.toLowerCase();
          if (d === 'easy') easyCount++;
          else if (d === 'medium') medCount++;
          else if (d === 'hard') hardCount++;
        }

        const res = window.rollChallenge(prompt);
        if (res.challenge.id === 'eyes') eyesCount++;
        else if (res.challenge.id === 'hand') handCount++;
        else if (res.challenge.id === 'both') bothCount++;

        const isSingle = (res.challenge.id === 'eyes' || res.challenge.id === 'hand');
        const isHardOrAD = prompt.difficulty.toLowerCase() === 'hard' || prompt.packId === 'afterdark';

        if (isSingle) {
          singleCount++;
          if (!isHardOrAD) {
            singleEligibleCount++;
            if (res.twist) singleTwistCount++;
          }
        } else {
          bothTotalCount++;
          if (!isHardOrAD) {
            bothEligibleCount++;
            if (res.twist) bothTwistCount++;
          }
        }

        if (isHardOrAD && res.twist) {
          if (prompt.difficulty.toLowerCase() === 'hard') hardTwistCount++;
          if (prompt.packId === 'afterdark') afterDarkTwistCount++;
        }
      }

      return {
        N,
        eyesPct: eyesCount / N,
        handPct: handCount / N,
        bothPct: bothCount / N,
        singleTwistPct: singleTwistCount / singleEligibleCount,
        bothTwistPct: bothTwistCount / bothEligibleCount,
        hardTwistCount,
        afterDarkTwistCount,
        chaosPct: chaosCount / N,
        easyPct: easyCount / packPromptCount,
        medPct: medCount / packPromptCount,
        hardPct: hardCount / packPromptCount
      };
    })()`);

    console.log('  Simulation Results (5,000 rolls):');
    console.log(`    Challenge: Eyes = ${(stats.eyesPct * 100).toFixed(1)}% (target ~45%), Hand = ${(stats.handPct * 100).toFixed(1)}% (target ~40%), Both = ${(stats.bothPct * 100).toFixed(1)}% (target ~15%)`);
    console.log(`    Twists: Single handicap = ${(stats.singleTwistPct * 100).toFixed(1)}% (target ~30%), Both = ${(stats.bothTwistPct * 100).toFixed(1)}% (target ~10%)`);
    console.log(`    Twists on Hard/AfterDark: Hard = ${stats.hardTwistCount}, AfterDark = ${stats.afterDarkTwistCount} (target 0)`);
    console.log(`    Chaos share: ${(stats.chaosPct * 100).toFixed(1)}% (target <= 20%)`);
    console.log(`    Mixed Difficulty: Easy = ${(stats.easyPct * 100).toFixed(1)}% (target ~45%), Med = ${(stats.medPct * 100).toFixed(1)}% (target ~35%), Hard = ${(stats.hardPct * 100).toFixed(1)}% (target ~20%)`);

    // Verify tolerances
    if (Math.abs(stats.eyesPct - 0.45) > 0.04) throw new Error(`Eyes percentage out of range: ${stats.eyesPct}`);
    if (Math.abs(stats.handPct - 0.40) > 0.04) throw new Error(`Hand percentage out of range: ${stats.handPct}`);
    if (Math.abs(stats.bothPct - 0.15) > 0.03) throw new Error(`Both percentage out of range: ${stats.bothPct}`);
    if (stats.hardTwistCount > 0) throw new Error(`Never pair twist with Hard prompt: found ${stats.hardTwistCount}`);
    if (stats.afterDarkTwistCount > 0) throw new Error(`Never pair twist with After Dark prompt: found ${stats.afterDarkTwistCount}`);
    if (stats.chaosPct > 0.23) throw new Error(`Chaos percentage must be at most ~20%: got ${stats.chaosPct}`);
    if (Math.abs(stats.easyPct - 0.45) > 0.05) throw new Error(`Easy percentage out of range: ${stats.easyPct}`);
    if (Math.abs(stats.medPct - 0.35) > 0.05) throw new Error(`Medium percentage out of range: ${stats.medPct}`);
    if (Math.abs(stats.hardPct - 0.20) > 0.04) throw new Error(`Hard percentage out of range: ${stats.hardPct}`);

    console.log('  PASS: All simulated probabilities verified within tight statistical thresholds.');

    console.log('Test 17: Twist conflicts filtering...');
    const twistConflicts = await cdp.eval('(() => { const eyesTwists = window.getValidTwists("eyes", 4); return { eyesHasBlindfold: eyesTwists.some(t => t.text.toLowerCase().includes("eyes") || t.text.toLowerCase().includes("blindfold")), anyVoice: window.getTwistPool().some(t => /voice|narrate|partner guides/i.test(t.text)) }; })()');
    if (twistConflicts.eyesHasBlindfold) throw new Error('Cover eyes twist must be excluded when challenge includes eyes closed');
    if (twistConflicts.anyVoice) throw new Error('Voice-guide twist must no longer exist in the twist pool');
    console.log('  PASS: Eyes-closed conflicts excluded; no voice-guide twist in the pool.');

    console.log('Test 18: Layout & Confetti verification...');
    const confettiH = await cdp.eval('(() => document.getElementById("confetti-canvas").getBoundingClientRect().height / window.innerHeight)()');
    if (confettiH > 0.31) throw new Error('Confetti must stay in the top ~30% of the screen, got ' + confettiH);
    const zIndexes = await cdp.eval('(() => ({ confettiZ: parseInt(window.getComputedStyle(document.getElementById("confetti-canvas")).zIndex, 10), cardZ: parseInt(window.getComputedStyle(document.querySelector(".sketch-card")).zIndex, 10) }))()');
    if (zIndexes.confettiZ >= zIndexes.cardZ) {
      throw new Error(`Confetti z-index (${zIndexes.confettiZ}) must be behind cards (${zIndexes.cardZ})`);
    }
    console.log(`  PASS: Confetti z-index (${zIndexes.confettiZ}) is behind content cards (${zIndexes.cardZ}).`);


    // ------------------------------------------------------------------
    // Settings tests
    // ------------------------------------------------------------------
    const $ = (expr) => cdp.eval(expr);
    const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
    const near = (v, target, tol, what) => assert(Math.abs(v - target) <= tol, what + ' out of range: got ' + v.toFixed(3) + ', want ' + target + ' +/- ' + tol);
    const reload = async () => { await cdp.send('Page.reload'); await sleep(700); };
    const setSlider = (key, value) => $('(() => { const i = document.querySelector("input[data-pref=\\"' + key + '\\"]"); i.value = ' + value + '; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); })()');
    const clickSeg = (key, value) => $('document.querySelector(".segment-btn[data-pref=\\"' + key + '\\"][data-value=\\"' + value + '\\"]").click()');
    const clickToggle = (key) => $('document.querySelector("input[data-pref=\\"' + key + '\\"]").click()');
    const tagHidden = (key) => $('document.querySelector("[data-setting=\\"' + key + '\\"] .default-tag").classList.contains("hidden")');

    // Stop any timer/countdown left over from the earlier flow tests
    await $('document.getElementById("btn-modal-confirm").click()');
    await $('window.localStorage.clear()');
    await reload();

    console.log('Test 19: Settings defaults, Home button and Setup cleanup...');
    const defaults = await $('JSON.stringify(window.state.prefs)');
    const expected = await $('JSON.stringify(window.PREF_DEFAULTS)');
    assert(defaults === expected, 'Fresh prefs must equal defaults: ' + defaults);
    const d = JSON.parse(defaults);
    assert(d.timerDuration === 60 && d.hints === 'late' && d.countdown === 3 && d.mix === 'normal' && d.twists === 'rare' && d.chaos === 'some' && d.skips === 1 && d.halfPoint === true && d.drawerScores === true && d.sound === true && d.volume === 80 && d.vibration === true && d.ticks === true, 'Unexpected default values ' + defaults);
    await $('document.getElementById("btn-home-settings").click()');
    await sleep(200);
    assert(await $('document.getElementById("screen-settings").classList.contains("active")'), 'Home Settings button must open Settings');
    const rowCount = await $('document.querySelectorAll(".setting-row").length');
    const visibleTags = await $('document.querySelectorAll(".default-tag:not(.hidden)").length');
    assert(rowCount === 13 && visibleTags === 13, 'Expected 13 rows each with a visible Default tag, got ' + rowCount + '/' + visibleTags);
    await $('document.getElementById("btn-settings-back").click()');
    await sleep(150);
    assert(await $('document.getElementById("screen-home").classList.contains("active")'), 'Back from Settings must return to Home');
    await $('document.getElementById("btn-home-play").click()');
    await sleep(150);
    const gone = await $('["toggle-chaos", "toggle-twists", "timer-segmented"].every(id => document.getElementById(id) === null)');
    assert(gone, 'Chaos toggle, twists toggle and timer picker must be removed from Setup');
    const summary = await $('document.getElementById("setup-summary").textContent.replace(/ /g, " ").replace(/\\s+/g, " ").trim()');
    assert(summary === '⏱ 60s · Normal · Twists: Rare · Chaos: Some — Change', 'Unexpected summary: "' + summary + '"');
    console.log('  PASS: Defaults correct, 13 Default tags, Setup cleaned up, summary "' + summary + '".');

    console.log('Test 20: Settings navigation (gear, summary, Back, Android back)...');
    await $('document.getElementById("btn-setup-settings").click()');
    await sleep(150);
    assert(await $('document.getElementById("screen-settings").classList.contains("active")'), 'Setup gear must open Settings');
    await $('document.getElementById("btn-settings-back").click()');
    await sleep(150);
    assert(await $('document.getElementById("screen-setup").classList.contains("active")'), 'Back must return to Setup when opened from Setup');
    await $('document.getElementById("setup-summary").click()');
    await sleep(150);
    assert(await $('document.getElementById("screen-settings").classList.contains("active")'), 'Summary line must open Settings');
    assert(await $('window.onAndroidBack()') === true, 'Android back must be handled on Settings');
    await sleep(100);
    assert(await $('document.getElementById("screen-setup").classList.contains("active")'), 'Android back must return to Setup');
    await $('window.onAndroidBack()');
    await sleep(100);
    await $('document.getElementById("btn-home-settings").click()');
    await sleep(100);
    await $('window.onAndroidBack()');
    await sleep(100);
    assert(await $('document.getElementById("screen-home").classList.contains("active")'), 'Android back from Home-opened Settings must return Home');
    console.log('  PASS: Gear, summary, Back and Android back all return to the right screen.');

    console.log('Test 21: Settings persistence (localStorage) and Default tags...');
    await $('document.getElementById("btn-home-settings").click()');
    await sleep(100);
    await setSlider('timerDuration', 90);
    await clickSeg('hints', 'early');
    await clickSeg('countdown', 5);
    await clickSeg('mix', 'brutal');
    await clickSeg('twists', 'chaotic');
    await clickSeg('chaos', 'lots');
    await $('document.querySelector("[data-setting=\\"skips\\"] [data-step=\\"1\\"]").click()');
    await clickToggle('halfPoint');
    await clickToggle('drawerScores');
    await clickToggle('vibration');
    await clickToggle('ticks');
    await setSlider('volume', 35);
    assert(await tagHidden('timerDuration') && await tagHidden('hints') && await tagHidden('mix') && await tagHidden('skips') && await tagHidden('volume'), 'Default tag must hide on changed rows');
    const stored = JSON.parse(await $('window.localStorage.getItem("blinddrawing_prefs_v1")'));
    assert(stored.timerDuration === 90 && stored.volume === 35 && stored.skips === 2, 'Prefs must be written to localStorage: ' + JSON.stringify(stored));
    await reload();
    const after = await $('JSON.stringify(window.state.prefs)');
    const exp = JSON.stringify({ timerDuration: 90, hints: 'early', countdown: 5, mix: 'brutal', twists: 'chaotic', chaos: 'lots', skips: 2, halfPoint: false, drawerScores: false, sound: true, volume: 35, vibration: false, ticks: false });
    assert(JSON.stringify(JSON.parse(after), Object.keys(JSON.parse(exp)).sort()) === JSON.stringify(JSON.parse(exp), Object.keys(JSON.parse(exp)).sort()), 'Prefs must survive a reload: ' + after);
    await $('document.getElementById("btn-home-settings").click()');
    await sleep(100);
    assert(await $('document.querySelector("[data-setting=\\"hints\\"] .segment-btn.active").dataset.value') === 'early', 'Hints control must show Early after reload');
    assert(await $('document.querySelector("[data-setting=\\"sound\\"] .default-tag").classList.contains("hidden") === false'), 'Unchanged Sound row must keep its Default tag');
    await $('document.getElementById("btn-settings-back").click()');
    await $('document.getElementById("btn-home-play").click()');
    await sleep(100);
    const summary2 = await $('document.getElementById("setup-summary").textContent.replace(/ /g, " ").trim()');
    assert(summary2 === '⏱ 90s · Brutal · Twists: Chaotic · Chaos: Lots — Change', 'Summary must reflect settings: "' + summary2 + '"');
    // Corrupt/out-of-range stored values fall back safely
    await $('window.localStorage.setItem("blinddrawing_prefs_v1", JSON.stringify({ timerDuration: 999, hints: "bogus", volume: 55, skips: "x", sound: "yes" }))');
    await reload();
    const sane = await $('JSON.stringify(window.state.prefs)');
    const sp = JSON.parse(sane);
    assert(sp.timerDuration === 180 && sp.hints === 'late' && sp.volume === 55 && sp.skips === 1 && sp.sound === true, 'Invalid stored prefs must be sanitised: ' + sane);
    console.log('  PASS: Settings persist across reload, tags track defaults, invalid data sanitised.');

    console.log('Test 22: Reset to defaults and Clear saved players (confirm modal)...');
    await $('window.localStorage.setItem("blinddrawing_prefs_v1", JSON.stringify({ timerDuration: 120, mix: "brutal" }))');
    await reload();
    await $('document.getElementById("btn-home-settings").click()');
    await sleep(100);
    await $('document.getElementById("btn-reset-settings").click()');
    await sleep(150);
    assert(await $('!document.getElementById("modal-confirm").classList.contains("hidden")'), 'Reset must open the confirm modal');
    await $('document.getElementById("btn-confirm-cancel").click()');
    assert(await $('window.state.prefs.timerDuration') === 120, 'Cancel must keep settings');
    await $('document.getElementById("btn-reset-settings").click()');
    await $('document.getElementById("btn-confirm-ok").click()');
    await sleep(150);
    assert(await $('JSON.stringify(window.state.prefs) === JSON.stringify(window.PREF_DEFAULTS)'), 'Reset must restore defaults');
    assert(await $('document.querySelectorAll(".default-tag:not(.hidden)").length') === 13, 'All Default tags return after reset');
    // Clear saved players
    await $('window.localStorage.setItem("blinddrawing_players_v1", JSON.stringify([{id:1,name:"Zed",color:"#FF3366"},{id:2,name:"Yan",color:"#3A86FF"}]))');
    await reload();
    assert(await $('window.state.players.length') === 2, 'Saved players should load');
    await $('document.getElementById("btn-home-settings").click()');
    await $('document.getElementById("btn-clear-players").click()');
    await $('document.getElementById("btn-confirm-ok").click()');
    await sleep(150);
    assert(await $('window.localStorage.getItem("blinddrawing_players_v1")') === null, 'Saved players must be removed from storage');
    assert(await $('window.state.players.length') === 4, 'Default four players return');
    await $('document.getElementById("btn-modal-alert-ok").click()');
    console.log('  PASS: Reset and Clear saved players work behind the confirm modal.');

    console.log('Test 23: Challenge mix presets (simulated rolls)...');
    const mixStats = async (mix) => $('(() => { const p = window.state.prefs; p.mix = "' + mix + '"; p.chaos = "off"; p.twists = "off"; const N = 6000; const c = { eyes: 0, hand: 0, both: 0 }; for (let i = 0; i < N; i++) { c[window.rollChallenge((window.state.sessionUsedPrompts.clear(), window.state.game.usedPrompts.clear(), window.pickRandomPrompt())).challenge.id]++; } return { eyes: c.eyes / N, hand: c.hand / N, both: c.both / N }; })()');
    for (const [mix, e, h, b] of [['chill', 0.55, 0.45, 0], ['normal', 0.45, 0.40, 0.15], ['brutal', 0.30, 0.30, 0.40]]) {
      const m = await mixStats(mix);
      near(m.eyes, e, 0.035, mix + ' eyes'); near(m.hand, h, 0.035, mix + ' hand'); near(m.both, b, 0.03, mix + ' both');
      if (mix === 'chill') assert(m.both === 0, 'Chill must never roll Full Blind');
      console.log('    ' + mix + ': eyes ' + (m.eyes * 100).toFixed(1) + '%, hand ' + (m.hand * 100).toFixed(1) + '%, both ' + (m.both * 100).toFixed(1) + '%');
    }
    console.log('  PASS: Chill / Normal / Brutal match their weights.');

    console.log('Test 24: Twist presets (simulated rolls)...');
    const twistStats = async (level) => $('(() => { const p = window.state.prefs; p.mix = "brutal"; p.chaos = "off"; p.twists = "' + level + '"; let sOk = 0, sTw = 0, bOk = 0, bTw = 0, bad = 0; for (let i = 0; i < 12000; i++) { const pr = (window.state.sessionUsedPrompts.clear(), window.state.game.usedPrompts.clear(), window.pickRandomPrompt()); const r = window.rollChallenge(pr); const ok = !(pr.difficulty.toLowerCase() === "hard" || pr.packId === "afterdark"); if (r.twist && !ok) bad++; if (!ok) continue; if (r.challenge.id === "both") { bOk++; if (r.twist) bTw++; } else { sOk++; if (r.twist) sTw++; } } return { single: sTw / sOk, both: bTw / bOk, bad }; })()');
    for (const [lvl, single, both] of [['off', 0, 0], ['rare', 0.30, 0.10], ['chaotic', 0.60, 0.20]]) {
      const t = await twistStats(lvl);
      near(t.single, single, 0.04, lvl + ' single twist'); near(t.both, both, 0.04, lvl + ' both twist');
      assert(t.bad === 0, 'Twists must never land on Hard/After Dark prompts');
      console.log('    ' + lvl + ': single ' + (t.single * 100).toFixed(1) + '%, both ' + (t.both * 100).toFixed(1) + '%');
    }
    console.log('  PASS: Twists Off/Rare/Chaotic hit their rates and still skip Hard/After Dark.');

    console.log('Test 25: Chaos combo presets (simulated prompts)...');
    for (const [lvl, share] of [['off', 0], ['some', 0.20], ['lots', 0.40]]) {
      const c = await $('(() => { window.state.prefs.chaos = "' + lvl + '"; window.state.settings.difficulty = "mixed"; let n = 0; const N = 5000; for (let i = 0; i < N; i++) { if ((window.state.sessionUsedPrompts.clear(), window.state.game.usedPrompts.clear(), window.pickRandomPrompt()).isChaos) n++; } return n / N; })()');
      near(c, share, 0.035, 'chaos ' + lvl);
      console.log('    ' + lvl + ': ' + (c * 100).toFixed(1) + '% chaos prompts');
    }
    console.log('  PASS: Chaos Off/Some/Lots match ~0/20/40%.');

    console.log('Test 26: Timer slider drives round length, countdown length...');
    await $('window.localStorage.clear()');
    await reload();
    await $('document.getElementById("btn-home-settings").click()');
    await setSlider('timerDuration', 15);
    await clickSeg('countdown', 5);
    assert(await $('document.querySelector("[data-setting=\\"timerDuration\\"] .setting-value").textContent') === '15s', 'Slider value label must show 15s');
    await $('document.getElementById("btn-settings-back").click()');
    await $('document.getElementById("btn-home-play").click()');
    await $('document.getElementById("btn-start-game").click()');
    await $('document.getElementById("btn-pass-ready").click()');
    await sleep(2200);
    await $('document.getElementById("btn-challenge-next").click()');
    await $('document.getElementById("btn-prompt-ready").click()');
    await sleep(100);
    assert(await $('document.getElementById("timer-digits").textContent') === '15', 'Round timer must start at the slider value (15)');
    assert(await $('document.getElementById("countdown-number").textContent') === '5', 'Countdown must start from 5');
    // quit so no timers keep running
    await $('window.onAndroidBack()');
    await $('document.getElementById("btn-modal-confirm").click()');
    console.log('  PASS: 15 s slider value gives a 15 s round and a 5 s countdown.');

    console.log('Test 27: Hints Off / Late / Early timing...');
    await $('window.debugJump("draw")');
    const hintState = (sec) => $('(() => { window.updateHints(' + sec + '); return { boxHidden: document.getElementById("guesser-hint-box").classList.contains("hidden"), cat: !document.getElementById("hint-category-row").classList.contains("hidden"), letters: !document.getElementById("hint-letters-row").classList.contains("hidden") }; })()');
    await $('window.state.prefs.timerDuration = 60; window.state.prefs.hints = "early"');
    let hs = await hintState(43); assert(!hs.cat && !hs.letters, 'Early: nothing at 43s');
    hs = await hintState(42); assert(hs.cat && !hs.letters, 'Early: pack + words at 42s (70%)');
    hs = await hintState(25); assert(hs.cat && !hs.letters, 'Early: no letters at 25s');
    hs = await hintState(24); assert(hs.cat && hs.letters, 'Early: letters at 24s (40%)');
    await $('window.state.prefs.hints = "late"');
    hs = await hintState(31); assert(!hs.cat, 'Late: nothing at 31s');
    hs = await hintState(30); assert(hs.cat && !hs.letters, 'Late: pack at 30s (50%)');
    hs = await hintState(15); assert(hs.cat && hs.letters, 'Late: letters at 15s (25%)');
    await $('window.state.prefs.hints = "off"');
    hs = await hintState(10); assert(hs.boxHidden, 'Off: hint box hidden');
    await $('window.state.prefs.hints = "late"');
    hs = await hintState(40); assert(!hs.boxHidden, 'Late: hint box visible again');
    console.log('  PASS: Early unlocks at 42s/24s, Late at 30s/15s, Off hides the clue box.');

    console.log('Test 28: Free skips per player...');
    const skipFlow = async (n) => {
      await $('window.state.prefs.skips = ' + n);
      await $('window.debugJump("setup")');
      await $('document.getElementById("btn-start-game").click()');
      await $('document.getElementById("btn-pass-ready").click()');
      await sleep(2200);
      assert(await $('document.querySelector("#screen-challenge .challenge-hint").textContent') === 'Your challenge:', 'Challenge subtitle must change after the wheel lands');
      await $('document.getElementById("btn-challenge-next").click()');
      await sleep(100);
    };
    await skipFlow(3);
    assert(await $('document.getElementById("skips-left-text").textContent') === 'Skip (3 free)', 'Three skips should show "Skip (3 free)"');
    for (let i = 0; i < 3; i++) await $('document.getElementById("btn-skip-prompt").click()');
    assert(await $('document.getElementById("btn-skip-prompt").disabled') === true, 'Skip must disable after 3 skips');
    assert(await $('document.getElementById("skips-left-text").textContent') === 'Skip (used)', 'Label should read "Skip (used)"');
    await $('window.onAndroidBack()'); await $('document.getElementById("btn-modal-confirm").click()');
    await skipFlow(0);
    assert(await $('document.getElementById("btn-skip-prompt").parentElement.classList.contains("hidden")'), 'Skips = 0 must hide the skip button');
    await $('window.onAndroidBack()'); await $('document.getElementById("btn-modal-confirm").click()');
    await skipFlow(1);
    await $('document.getElementById("btn-skip-prompt").click()');
    assert(await $('document.getElementById("btn-skip-prompt").disabled') === true, 'Default one skip disables after use');
    await $('window.onAndroidBack()'); await $('document.getElementById("btn-modal-confirm").click()');
    console.log('  PASS: 3 skips, 0 skips (hidden) and default 1 skip behave.');

    console.log('Test 29: Half-point toggle and drawer scoring toggle...');
    await $('window.state.prefs.halfPoint = false');
    await $('window.debugJump("result", { chaos: true })');
    assert(await $('document.querySelectorAll(".btn-guesser-half").length') === 0, 'Half-point off must hide the half-point option');
    assert(await $('document.getElementById("guesser-grid").classList.contains("is-chaos")') === false, 'Chaos grid layout not used when half-point is off');
    await $('window.state.prefs.halfPoint = true');
    await $('window.debugJump("result", { chaos: true })');
    assert(await $('document.querySelectorAll(".btn-guesser-half").length') > 0, 'Half-point on must show the noun option');
    const scoreDelta = (drawerScores) => $('(() => { window.state.prefs.drawerScores = ' + drawerScores + '; const s = window.state; s.players.forEach(p => { p.drawScore = 0; p.guessScore = 0; p.totalScore = 0; }); s.game.currentDrawer = s.players[0]; window.debugJump("result"); return { drawer: s.players[0].totalScore, drawPts: s.players[0].drawScore, guesser: s.players[1].totalScore, text: document.getElementById("verdict-points").textContent }; })()');
    let sc = await scoreDelta(false);
    assert(sc.drawer === 0 && sc.drawPts === 0 && sc.guesser === 1, 'Drawer scoring off: artist 0, guesser 1, got ' + JSON.stringify(sc));
    assert(!sc.text.includes('Artist'), 'Verdict must not mention artist points when off: ' + sc.text);
    sc = await scoreDelta(true);
    assert(sc.drawer === 1 && sc.guesser === 1 && sc.text.includes('Artist'), 'Drawer scoring on: both score, got ' + JSON.stringify(sc));
    console.log('  PASS: Half-point option and artist scoring toggles work.');

    console.log('Test 30: Vibration gating, sound toggle and volume...');
    await $('window.__vib = 0; window.Android = { vibrate: () => { window.__vib++; } }');
    await $('window.state.prefs.vibration = false');
    await $('window.debugJump("result"); document.getElementById("btn-guess-nobody").click()');
    assert(await $('window.__vib') === 0, 'Vibration off: Android.vibrate must not be called');
    await $('window.state.prefs.vibration = true');
    await $('window.debugJump("result"); document.getElementById("btn-guess-nobody").click()');
    assert(await $('window.__vib') > 0, 'Vibration on: Android.vibrate must be called');
    await $('window.__osc = 0; const orig = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window.__osc++; return orig.call(this); };');
    await $('window.debugJump("settings")');
    await clickSeg('hints', 'late');
    assert(await $('window.__osc') > 0, 'Sound on: taps must create oscillators');
    await setSlider('volume', 30);
    near(await $('window.getMasterGainValue()'), 0.3, 0.001, 'master gain at volume 30');
    await clickToggle('sound');
    assert(await $('document.querySelector("[data-setting=\\"volume\\"]").classList.contains("is-disabled")'), 'Volume row dims when sound is off');
    await $('window.__osc = 0');
    await clickSeg('hints', 'early');
    await clickSeg('hints', 'late');
    assert(await $('window.__osc') === 0, 'Sound off: no oscillators may be created');
    console.log('  PASS: Vibration gated, volume drives master gain, sound off is silent.');

    console.log('Test 31: Hint 2 format (first letter of first word only)...');
    const hintFmt = await $('(() => [window.generateLetterHint("Green Monster Truck"), window.generateLetterHint("Ice-cream"), window.generateLetterHint("Rock")])()');
    assert(hintFmt[0] === 'G _ _ _ _   _ _ _ _ _ _ _   _ _ _ _ _', 'Hint 2 format wrong: ' + JSON.stringify(hintFmt[0]));
    assert(hintFmt[1] === 'I _ _ - _ _ _ _ _', 'Hyphen must be kept as-is: ' + JSON.stringify(hintFmt[1]));
    assert(hintFmt[2] === 'R _ _ _', 'Single word hint wrong: ' + JSON.stringify(hintFmt[2]));
    await $('window.debugJump("draw")');
    await $('window.state.game.currentPrompt = { text: "Green Monster Truck", packName: "Classics", packEmoji: "🎨", packId: "classic", difficulty: "Easy", isChaos: false }; window.state.prefs.hints = "late"; window.updateHints(1)');
    const hintDom = await $('(() => { const words = Array.from(document.querySelectorAll("#hint-letters-text .hint-word")); return { n: words.length, shown: Array.from(document.querySelectorAll("#hint-letters-text .hint-cell:not(.is-blank)")).map(e => e.textContent).join("") }; })()');
    assert(hintDom.n === 3 && hintDom.shown === 'G', 'Hint DOM: 3 words, only G revealed; got ' + JSON.stringify(hintDom));
    await $('document.getElementById("btn-modal-confirm") && document.getElementById("btn-modal-confirm").click()');
    console.log('  PASS: Hint 2 shows only the first letter of the first word.');

    console.log('Test 32: No repeated prompts across Play Again (session-wide)...');
    const noRepeat = await $('(() => { window.state.sessionUsedPrompts.clear(); window.state.prefs.chaos = "off"; window.state.settings.difficulty = "mixed"; const seen = new Set(); let dup = 0; for (let g = 0; g < 4; g++) { window.state.game.usedPrompts = new Set(); for (let i = 0; i < 30; i++) { const p = window.pickRandomPrompt(); if (seen.has(p.text)) dup++; seen.add(p.text); } } return { dup, total: seen.size }; })()');
    assert(noRepeat.dup === 0, 'Prompts repeated across games within a session: ' + noRepeat.dup);
    const exhaust = await $('(() => { window.state.sessionUsedPrompts.clear(); window.state.game.usedPrompts = new Set(); window.state.settings.activePacks = ["classic"]; window.state.settings.difficulty = "easy"; const n = window.BD_DATA.packs.find(p => p.id === "classic").easy.length; const seen = new Set(); for (let i = 0; i < n; i++) seen.add(window.pickRandomPrompt().text); const afterReset = window.pickRandomPrompt(); return { n, unique: seen.size, ok: !!afterReset.text }; })()');
    assert(exhaust.unique === exhaust.n && exhaust.ok, 'Pool must be fully used before any repeat, then reset: ' + JSON.stringify(exhaust));
    await reload();
    console.log('  PASS: ' + noRepeat.total + ' prompts across 4 games with no repeats; pool resets only when exhausted.');

    console.log('Test 33: Scoreboard shows tied ranks...');
    await $('window.debugJump("scoreboard")');
    const sbRanks = await $('Array.from(document.querySelectorAll("#scoreboard-rows .score-rank")).map(e => e.textContent.trim())');
    assert(JSON.stringify(sbRanks) === JSON.stringify(['1','2','3','3']), 'Scoreboard ranks should be 1,2,3,3: ' + JSON.stringify(sbRanks));
    console.log('  PASS: Scoreboard ranks ' + sbRanks.join(', ') + '.');

    if (cdp.errors.length > 0) {
      throw new Error(`Encountered ${cdp.errors.length} console/runtime errors!`);
    }

    console.log('\n========================================');
    console.log('ALL VERIFICATION TESTS PASSED PERFECTLY!');
    console.log('========================================\n');
  } finally {
    proc.kill();
  }
}

run().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
