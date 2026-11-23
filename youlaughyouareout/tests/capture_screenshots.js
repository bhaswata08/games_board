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
      console.error('Eval exception:', res.exceptionDetails);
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
      window.__ylyo.startNewGame('Ana', 'Ben', 1);
      window.__ylyo.setState({ p1Tokens: 3, p2Tokens: 2, round: 2 });
      window.__ylyo.switchScreen('home');
    `);

    // 3. Setup screen
    await snap('3_setup', `
      window.__ylyo.switchScreen('setup');
    `);

    // 4. Handoff screen with gear
    await snap('4_handoff_with_gear', `
      window.__ylyo.startNewGame('Ana', 'Ben', 1);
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
      window.__ylyo.handleAnswer(true);
    `);

    // 11. Win screen
    await snap('11_win', `
      window.__ylyo.setState({ p1Tokens: 6, p2Tokens: 0, screen: 'result' });
      window.__ylyo.handleNextRound();
    `);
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
