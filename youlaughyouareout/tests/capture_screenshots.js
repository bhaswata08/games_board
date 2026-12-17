// tests/capture_screenshots.js
// Automated screenshot capture using headless Chromium DevTools Protocol (CDP)

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const OUTPUT_DIR = process.argv[2] || path.join(__dirname, "..", "build", "screenshots");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const SIZES = [
  { name: '412x915', width: 412, height: 915 },
  { name: '360x780', width: 360, height: 780 },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    return new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        }
      };
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const msgId = this.id++;
      this.pending.set(msgId, { resolve, reject });
      this.ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error('Eval exception: ' + ((d.exception && d.exception.description) || d.text));
    }
    return res.result ? res.result.value : null;
  }

  async captureScreenshot(outputPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(outputPath, buffer);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function run() {
  console.log('==> Starting Chromium for screenshots...');
  const htmlPath = path.resolve(__dirname, '../assets/index.html');
  const fileUrl = `file://${htmlPath}`;

  const port = 9333;
  const browserProc = spawn('chromium', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    '--window-size=412,915',
    fileUrl,
  ], {
    stdio: 'ignore',
  });

  browserProc.on('error', (err) => {
    console.error('Failed to spawn Chromium:', err);
    process.exit(1);
  });

  // Wait for debug port to be ready
  let versionData = null;
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    try {
      versionData = await getJson(`http://127.0.0.1:${port}/json/version`);
      if (versionData) break;
    } catch (e) {
      // retry
    }
  }

  if (!versionData) {
    console.error('Chromium debug port did not open');
    browserProc.kill();
    process.exit(1);
  }

  const list = await getJson(`http://127.0.0.1:${port}/json/list`);
  const pageTarget = list.find((t) => t.type === 'page') || list[0];
  const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();

  console.log('==> Connected to Chromium DevTools Protocol.');
  await cdp.send('Page.enable');
  await cdp.send('DOM.enable');

  for (const size of SIZES) {
    console.log(`\nCapturing screens at ${size.name} (${size.width}x${size.height})...`);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: size.width,
      height: size.height,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Emulation.setVisibleSize', { width: size.width, height: size.height }).catch(() => {});

    // Helper to setup and capture
    async function snap(name, setupScript) {
      await cdp.eval(setupScript);
      await sleep(200); // allow layout & animation frame
      const outPath = path.join(OUTPUT_DIR, `${name}_${size.name}.png`);
      await cdp.captureScreenshot(outPath);
      console.log(`  Saved: ${path.basename(outPath)}`);
    }

    // 1. Home screen (without resumable game)
    await snap('1_home_no_resume', `
      localStorage.clear();
      window.__ylyo.init();
      window.__ylyo.switchScreen('home');
    `);

    // 2. Home screen (with resumable game)
    await snap('2_home_with_resume', `
      localStorage.clear();
      window.__ylyo.startNewGame(['Ana', 'Ben'], 1);
      window.__ylyo.getState().players[0].tokens = 3;
      window.__ylyo.getState().players[1].tokens = 2;
      window.__ylyo.setState({ round: 2 });
      window.__ylyo.switchScreen('home');
    `);

    // 3. Setup screen
    await snap('3_setup', `
      window.__ylyo.switchScreen('setup');
    `);

    // 4. Handoff screen with gear
    await snap('4_handoff_with_gear', `
      window.__ylyo.startNewGame(['Ana', 'Ben'], 1);
    `);

    // 5. Dare screen with 1:30 timer
    await snap('5_dare_1m30', `
      window.__ylyo.updateSettings({ timerDuration: 90 });
      window.__ylyo.showDare();
    `);

    // 6. Settings screen (top)
    await snap('6_settings_top', `
      (() => {
        window.__ylyo.openSettings('home');
        const scr = document.getElementById('screen-settings');
        if (scr) scr.scrollTop = 0;
      })();
    `);

    // 7. Settings screen (scrolled to bottom)
    await snap('7_settings_bottom', `
      (() => {
        window.__ylyo.openSettings('home');
        const resetBtn = document.getElementById('btn-reset-deck');
        if (resetBtn) resetBtn.scrollIntoView();
      })();
    `);

    // 8. Countdown screen
    await snap('8_countdown', `
      window.__ylyo.startTimer();
    `);

    // 9. Question screen
    await snap('9_question', `
      window.__ylyo.finishTimer();
    `);

    // 10. Result screen (laughed)
    await snap('10_result_laughed', `
      window.__ylyo.handleAnswer([0]);
    `);

    // 11. Win screen (player 1 has 3 tokens after the transfer; the real flow
    // would take a few more rounds, so give Ben a single token first)
    await snap('11_win', `
      (() => {
        const st = window.__ylyo.getState();
        st.players[0].tokens = 6;
        st.players[1].tokens = 1;
        window.__ylyo.setState({ screen: 'result', currentJoker: 0 });
        window.__ylyo.handleAnswer([1]);
        window.__ylyo.handleNextRound();
      })();
    `);

    // 3- and 4-player games, driven through the real UI: setup, start, dare,
    // timer, question, result, next round.
    const click = (id) => `document.getElementById('${id}').click();`;
    const setNames = (names) => names.map((n, i) => `
      (() => { const el = document.getElementById('input-p${i + 1}'); el.value = ${JSON.stringify(n)}; el.dispatchEvent(new Event('input')); })();`).join('');

    // Click laugh-toggle-N for each index; a missing toggle fails the run
    async function clickToggles(indices) {
      for (const i of indices) {
        const ok = await cdp.eval("(() => { const b = document.getElementById('laugh-toggle-" + i + "'); if (!b) return false; b.click(); return true; })()");
        if (!ok) throw new Error('laugh-toggle-' + i + ' is missing');
      }
    }

    async function playMulti(count, names, tokens) {
      const tag = count + 'p';
      await cdp.eval("localStorage.clear(); window.__ylyo.init(); window.__ylyo.updateSettings({ timerDuration: 30, startingTokens: " + tokens + " });");
      await cdp.eval("window.__ylyo.switchScreen('setup');" + click('player-count-' + count));
      await snap(tag + '_setup', setNames(names));
      await cdp.eval(click('btn-start-game'));
      // Round 1: first Joker; the other players are watchers
      await snap(tag + '_handoff', `0;`);
      await cdp.eval(click('btn-show-dare'));
      await snap(tag + '_dare', `0;`);
      await cdp.eval(click('btn-start-timer'));
      await snap(tag + '_countdown', `0;`);
      await cdp.eval(click('btn-done-early'));
      await snap(tag + '_question', `0;`);
      await clickToggles([1, 2]);
      await snap(tag + '_question_toggled', `0;`);
      await cdp.eval(click('btn-confirm-laughs'));
      await snap(tag + '_result_round1', `0;`);
      await cdp.eval(click('btn-next-round'));
      // Round 2: joker is player 2; players 1 and 3 laugh and player 3 goes out
      await cdp.eval(click('btn-show-dare'));
      await cdp.eval(click('btn-start-timer'));
      await cdp.eval(click('btn-done-early'));
      await clickToggles([0, 2]);
      await cdp.eval(click('btn-confirm-laughs'));
      await snap(tag + '_result_out', `0;`);
      await cdp.eval(click('btn-next-round'));
      await snap(tag + '_handoff_one_out', `0;`);
      await cdp.eval(click('btn-show-dare'));
      await snap(tag + '_dare_one_out', `0;`);
      await cdp.eval(click('btn-start-timer'));
      await cdp.eval(click('btn-done-early'));
      await snap(tag + '_question_one_out', `0;`);
      // Play on until someone wins
      for (let r = 0; r < 400; r++) {
        const onWin = await cdp.eval("window.__ylyo.getState().screen");
        if (onWin === 'win') break;
        const scr = await cdp.eval("window.__ylyo.getState().screen");
        if (scr === 'question') {
          // Watchers after the Joker in setup order laugh; the others keep a
          // straight face. The first player never loses, so the game ends.
          await cdp.eval(`(() => {
            const st = window.__ylyo.getState();
            const w = window.__ylyo.getWatcherIndices().filter((i) => i > st.currentJoker);
            const multi = document.getElementById('btn-confirm-laughs').offsetParent;
            if (multi) {
              w.forEach((i) => { const t = document.getElementById('laugh-toggle-' + i); if (!t) throw new Error('laugh-toggle-' + i + ' is missing'); t.click(); });
              document.getElementById('btn-confirm-laughs').click();
            } else {
              document.getElementById(w.length ? 'btn-answer-yes' : 'btn-answer-no').click();
            }
          })();`);
        } else if (scr === 'result') {
          await cdp.eval(click('btn-next-round'));
        } else if (scr === 'handoff') {
          await cdp.eval(click('btn-show-dare'));
        } else if (scr === 'dare') {
          await cdp.eval(click('btn-start-timer'));
        } else if (scr === 'timer') {
          await cdp.eval(click('btn-done-early'));
        }
      }
      const finalScreen = await cdp.eval("window.__ylyo.getState().screen");
      if (finalScreen !== 'win') throw new Error(tag + ': game did not reach the win screen (on ' + finalScreen + ')');
      await snap(tag + '_win', `0;`);
      // Home resume card with a saved game in progress (one player out)
      await cdp.eval("window.__ylyo.setState({ players: window.__ylyo.getState().players.map((p, i) => i === 1 ? { ...p, tokens: 0, outRound: 1 } : { ...p, tokens: Math.max(p.tokens, 1), outRound: null }), winner: null, screen: 'handoff' }); window.__ylyo.init();");
      await snap(tag + '_home_resume', `0;`);
    }

    await playMulti(3, ['Ana', 'Ben', 'Cy'], 2);
    await playMulti(4, ['Bartholomew-Jane', 'Maximilian-Rose', 'Wolfeschlegel-X', 'Christopher-Lee'], 2);
  }

  cdp.close();
  browserProc.kill();
  console.log('\n==> All screenshots captured successfully in:');
  console.log(OUTPUT_DIR);
}

run().catch((err) => {
  console.error('Screenshot script failed:', err);
  process.exit(1);
});
