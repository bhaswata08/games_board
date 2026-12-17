// tests/chromium_launch.js
// Starts headless Chromium on a random debugging port with a fresh profile, so a
// stale browser from an earlier run can never be reached, and always cleans up.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function launchChromium(url, width, height) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ylyo-chromium-'));
  const proc = spawn('chromium', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    `--window-size=${width},${height}`,
    url,
  ], { stdio: 'ignore', detached: true });

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try { process.kill(-proc.pid, 'SIGKILL'); } catch (e) { /* already gone */ }
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  };
  process.on('exit', cleanup);
  const SIGNAL_CODES = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }; // 128 + signal number
  Object.keys(SIGNAL_CODES).forEach((sig) => process.on(sig, () => { cleanup(); process.exit(SIGNAL_CODES[sig]); }));
  proc.on('error', (err) => {
    console.error('Failed to spawn Chromium:', err);
    cleanup();
    process.exit(1);
  });

  let port = null;
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100);
    try {
      const first = fs.readFileSync(path.join(userDataDir, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      if (first) port = Number(first);
    } catch (e) { /* not written yet */ }
  }
  if (!port) {
    cleanup();
    throw new Error('Chromium debug port did not open');
  }
  return { port, cleanup };
}

// Resolves once every finite animation and transition on the page has finished
// (infinite ones, like the bouncing hero icon, are ignored).
function settleScript() {
  return 'Promise.all(document.getAnimations().filter((a) => a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})))';
}

module.exports = { launchChromium, settleScript };
