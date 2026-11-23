const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const SCREENSHOT_DIR = path.resolve(__dirname, '../screenshots');
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function sleep(ms) {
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
    this.consoleErrors = [];

    this.ready = new Promise(resolve => {
      this.ws.onopen = () => resolve();
    });

    this.ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params.type === 'error') {
          console.error('[BROWSER CONSOLE ERROR]:', msg.params.args);
          this.consoleErrors.push(msg.params);
        }
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        console.error('[BROWSER EXCEPTION]:', msg.params.exceptionDetails);
        this.consoleErrors.push(msg.params.exceptionDetails);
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
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true });
    return res.result ? res.result.value : null;
  }

  async captureScreenshot(outPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
    console.log(`Saved screenshot: ${outPath}`);
  }
}

async function captureSet(cdp, targetDir, isDefaultDir) {
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const save = async (name) => {
    const p = path.join(targetDir, name);
    await cdp.captureScreenshot(p);
    if (isDefaultDir) {
      const rootP = path.join(SCREENSHOT_DIR, name);
      if (rootP !== p) fs.copyFileSync(p, rootP);
    }
  };

  // 1. Home Screen
  console.log('Capturing: 01_home.png');
  await cdp.eval('window.debugJump("home")');
  await sleep(300);
  await save('01_home.png');

  // 2. Rules Modal
  console.log('Capturing: 02_how_to_play.png');
  await cdp.eval('document.getElementById("modal-rules").classList.remove("hidden")');
  await sleep(300);
  await save('02_how_to_play.png');
  await cdp.eval('document.getElementById("modal-rules").classList.add("hidden")');
  await sleep(200);

  // 3. Setup Screen (Top)
  console.log('Capturing: 03_setup.png');
  await cdp.eval('window.debugJump("setup")');
  await sleep(300);
  await save('03_setup.png');

  // 3b. Setup Screen (Scrolled)
  console.log('Capturing: 03_setup_scrolled.png');
  await cdp.eval('(() => { const s = document.querySelector("#screen-setup .screen-scrollable"); if (s) s.scrollTop = s.scrollHeight; })()');
  await sleep(300);
  await save('03_setup_scrolled.png');

  // 3c. Setup with a non-default summary line (Brutal, 180s, Chaotic twists, Lots of chaos)
  console.log('Capturing: 03_setup_custom_summary.png');
  await cdp.eval('(() => { const p = window.state.prefs; p.timerDuration = 180; p.mix = "brutal"; p.twists = "chaotic"; p.chaos = "lots"; window.debugJump("setup"); })()');
  await sleep(300);
  await save('03_setup_custom_summary.png');
  await cdp.eval('(() => { Object.assign(window.state.prefs, window.PREF_DEFAULTS); window.debugJump("setup"); })()');
  await sleep(200);

  // 3d. Settings screen (top) and scrolled to the bottom
  console.log('Capturing: 03_settings.png');
  await cdp.eval('window.debugJump("settings", { from: "setup" })');
  await sleep(300);
  await save('03_settings.png');

  console.log('Capturing: 03_settings_middle.png');
  await cdp.eval('(() => { const s = document.getElementById("settings-scroll"); s.scrollTop = Math.round((s.scrollHeight - s.clientHeight) / 2); })()');
  await sleep(300);
  await save('03_settings_middle.png');

  console.log('Capturing: 03_settings_scrolled.png');
  await cdp.eval('(() => { const s = document.getElementById("settings-scroll"); s.scrollTop = s.scrollHeight; })()');
  await sleep(300);
  await save('03_settings_scrolled.png');

  // 3e. Reset confirmation modal
  console.log('Capturing: 03_settings_reset_confirm.png');
  await cdp.eval('document.getElementById("btn-reset-settings").click()');
  await sleep(300);
  await save('03_settings_reset_confirm.png');
  await cdp.eval('document.getElementById("btn-confirm-cancel").click()');
  await sleep(200);

  // 4. Pass Screen
  console.log('Capturing: 04_pass.png');
  await cdp.eval('window.debugJump("pass")');
  await sleep(300);
  await save('04_pass.png');

  // 5. Challenge Screen (Default)
  console.log('Capturing: 05_challenge.png');
  await cdp.eval('window.debugJump("challenge")');
  await sleep(300);
  await save('05_challenge.png');

  // 5b. Challenge Screen (Forced After Dark Twist)
  console.log('Capturing: 05_challenge_afterdark_twist.png');
  await cdp.eval('(() => { window.debugJump("challenge"); window.forceAfterDarkTwist(); })()');
  await sleep(300);
  await save('05_challenge_afterdark_twist.png');

  // 6. Secret Prompt - Hidden
  console.log('Capturing: 06_prompt_hidden.png');
  await cdp.eval('window.debugJump("prompt")');
  await sleep(300);
  await save('06_prompt_hidden.png');

  // 7. Secret Prompt - Revealed
  console.log('Capturing: 07_prompt_revealed.png');
  await cdp.eval('document.getElementById("prompt-card").classList.add("revealed")');
  await sleep(300);
  await save('07_prompt_revealed.png');

  // 8a. Draw Screen - Hint Stage 1 (50% time left: pack name + word count)
  console.log('Capturing: 08_draw_hint_50.png');
  await cdp.eval('window.debugJump("draw", { hint: 50 })');
  await sleep(300);
  await save('08_draw_hint_50.png');

  // 8b. Draw Screen - Hint Stage 2 (25% time left: pack + words + first letter blanks)
  console.log('Capturing: 08_draw_hint_25.png');
  await cdp.eval('window.debugJump("draw", { hint: 25 })');
  await sleep(300);
  await save('08_draw_hint_25.png');

  // 9a. Result Screen - Regular prompt (with compact standings strip)
  console.log('Capturing: 09_result_regular.png');
  await cdp.eval('window.debugJump("result")');
  await sleep(300);
  await save('09_result_regular.png');

  // 9b. Result Screen - Chaos prompt with half-point option selected
  console.log('Capturing: 09_result_chaos_half_point.png');
  await cdp.eval('window.debugJump("result", { chaos: true, half: true })');
  await sleep(300);
  await save('09_result_chaos_half_point.png');

  // 10. Scoreboard Screen
  console.log('Capturing: 10_scoreboard.png');
  await cdp.eval('window.debugJump("scoreboard")');
  await sleep(300);
  await save('10_scoreboard.png');

  // 11. Podium Screen - Tied podium (shared 1st rank with 🥇 medals)
  console.log('Capturing: 11_podium_tied.png');
  await cdp.eval('window.debugJump("podium", { tie: true })');
  await sleep(300);
  await save('11_podium_tied.png');

  // 11b. Podium Screen (Scrolled)
  console.log('Capturing: 11_podium_tied_scrolled.png');
  await cdp.eval('(() => { const s = document.querySelector("#screen-podium .screen-scrollable"); if (s) s.scrollTop = s.scrollHeight; })()');
  await sleep(300);
  await save('11_podium_tied_scrolled.png');
}

async function runForViewport(width, height, targetDir, isDefaultDir) {
  const port = 9333 + Math.floor(Math.random() * 200);
  console.log(`\n========================================`);
  console.log(`Capturing screenshots for ${width}x${height} -> ${targetDir}`);
  console.log(`========================================`);
  const proc = spawn('chromium', [
    '--headless',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    `--window-size=${width},${height}`,
    '--hide-scrollbars',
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
    if (!list || list.length === 0) throw new Error('Could not connect to chromium CDP endpoint');

    const cdp = new CDPClient(list[0].webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: width,
      height: height,
      deviceScaleFactor: 2,
      mobile: true
    });

    const indexPath = path.resolve(__dirname, '../assets/index.html');
    const fileUrl = `file://${indexPath}`;
    console.log(`Navigating to: ${fileUrl}`);
    await cdp.send('Page.navigate', { url: fileUrl });
    await sleep(600);

    await captureSet(cdp, targetDir, isDefaultDir);

    if (cdp.consoleErrors.length > 0) {
      throw new Error(`FAILURE: Detected ${cdp.consoleErrors.length} console errors at ${width}x${height}!`);
    }
  } finally {
    proc.kill();
  }
}

async function main() {
  // 1. 412x915 (Standard Google Pixel / Android flagship)
  await runForViewport(412, 915, path.join(SCREENSHOT_DIR, '412x915'), true);

  // 2. 360x800 (Compact Android resolution)
  await runForViewport(360, 800, path.join(SCREENSHOT_DIR, '360x800'), false);

  console.log('\nSUCCESS: All screenshots captured at 412x915 and 360x800 with ZERO console errors!');
}

main().catch(err => {
  console.error('Screenshot execution error:', err);
  process.exit(1);
});
