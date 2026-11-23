// tests/verify_layout.js
// Inspect layout metrics, gutters, and card heights using headless Chromium

const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(JSON.parse(data)));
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
    return res.result ? res.result.value : null;
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function run() {
  const htmlPath = path.resolve(__dirname, '../assets/index.html');
  const fileUrl = `file://${htmlPath}`;

  const port = 9334;
  const browserProc = spawn('chromium', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    '--window-size=412,915',
    fileUrl,
  ], { stdio: 'ignore' });

  for (let i = 0; i < 30; i++) {
    await sleep(200);
    try {
      const v = await getJson(`http://127.0.0.1:${port}/json/version`);
      if (v) break;
    } catch (e) {}
  }

  const list = await getJson(`http://127.0.0.1:${port}/json/list`);
  const pageTarget = list.find((t) => t.type === 'page') || list[0];
  const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();

  const testViewports = [
    { name: '412px', width: 412, height: 915 },
    { name: '360px', width: 360, height: 780 },
  ];

  for (const vp of testViewports) {
    console.log(`\n=================== Verifying Layout at ${vp.name} ===================`);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 2,
      mobile: true,
    });

    // 1. Setup screen metrics
    await cdp.eval(`window.__ylyo.switchScreen('setup');`);
    const setupMetrics = await cdp.eval(`
      (() => {
        const card = document.querySelector('.setup-card').getBoundingClientRect();
        const btn = document.getElementById('btn-start-game').getBoundingClientRect();
        return {
          cardLeft: card.left,
          cardRight: ${vp.width} - card.right,
          cardWidth: card.width,
          btnLeft: btn.left,
          btnRight: ${vp.width} - btn.right,
          btnWidth: btn.width
        };
      })()
    `);
    console.log('Setup Screen Gutter:');
    console.log(`  Card gutter: left=${setupMetrics.cardLeft}px, right=${setupMetrics.cardRight}px`);
    console.log(`  Button gutter: left=${setupMetrics.btnLeft}px, right=${setupMetrics.btnRight}px`);

    // 2. Dare screen metrics
    await cdp.eval(`
      window.__ylyo.startNewGame('Player 1', 'Player 2', 1);
      window.__ylyo.showDare();
    `);
    const dareMetrics = await cdp.eval(`
      (() => {
        const card = document.querySelector('.dare-card').getBoundingClientRect();
        const deckChip = document.getElementById('deck-count').getBoundingClientRect();
        const catChip = document.getElementById('dare-category').getBoundingClientRect();
        const btn = document.getElementById('btn-start-timer').getBoundingClientRect();
        return {
          cardLeft: card.left,
          cardRight: ${vp.width} - card.right,
          deckChipRight: ${vp.width} - deckChip.right,
          deckChipWidth: deckChip.width,
          catChipLeft: catChip.left,
          btnLeft: btn.left,
          btnRight: ${vp.width} - btn.right,
        };
      })()
    `);
    console.log('Dare Screen Gutter & Deck Label:');
    console.log(`  Card gutter: left=${dareMetrics.cardLeft}px, right=${dareMetrics.cardRight}px`);
    console.log(`  Deck count chip right margin: ${dareMetrics.deckChipRight}px (chip width=${dareMetrics.deckChipWidth}px)`);
    console.log(`  Button gutter: left=${dareMetrics.btnLeft}px, right=${dareMetrics.btnRight}px`);

    // 3. Scoreboard metrics with 5 vs 5 tokens
    const score5v5 = await cdp.eval(`
      (() => {
        const p1 = document.getElementById('score-p1').getBoundingClientRect();
        const p2 = document.getElementById('score-p2').getBoundingClientRect();
        return {
          p1Height: p1.height,
          p2Height: p2.height,
          p1BorderWidth: window.getComputedStyle(document.getElementById('score-p1')).borderWidth,
          p2BorderWidth: window.getComputedStyle(document.getElementById('score-p2')).borderWidth,
        };
      })()
    `);
    console.log('Scoreboard 5 vs 5:');
    console.log(`  P1 height=${score5v5.p1Height}px, P2 height=${score5v5.p2Height}px`);
    console.log(`  P1 border=${score5v5.p1BorderWidth}, P2 border=${score5v5.p2BorderWidth}`);

    // 4. Scoreboard metrics with 9 vs 1 tokens
    await cdp.eval(`
      window.__ylyo.setState({ p1Tokens: 9, p2Tokens: 1 });
      window.__ylyo.showDare();
    `);
    const score9v1 = await cdp.eval(`
      (() => {
        const p1 = document.getElementById('score-p1').getBoundingClientRect();
        const p2 = document.getElementById('score-p2').getBoundingClientRect();
        const coinsP1 = Array.from(document.querySelectorAll('#tokens-p1 .token-icon')).map(c => {
          const r = c.getBoundingClientRect();
          return { top: Math.round(r.top - p1.top), left: Math.round(r.left - p1.left) };
        });
        const distinctRows = new Set(coinsP1.map(c => c.top)).size;
        return {
          p1Height: p1.height,
          p2Height: p2.height,
          p1CoinCount: coinsP1.length,
          distinctRows,
        };
      })()
    `);
    console.log('Scoreboard 9 vs 1:');
    console.log(`  P1 height=${score9v1.p1Height}px, P2 height=${score9v1.p2Height}px`);
    console.log(`  P1 has ${score9v1.p1CoinCount} coins wrapped into ${score9v1.distinctRows} rows`);

    // 5. Scoreboard metrics with 10 vs 0 tokens
    await cdp.eval(`
      window.__ylyo.setState({ p1Tokens: 10, p2Tokens: 0 });
      window.__ylyo.showDare();
    `);
    const score10v0 = await cdp.eval(`
      (() => {
        const p1 = document.getElementById('score-p1').getBoundingClientRect();
        const p2 = document.getElementById('score-p2').getBoundingClientRect();
        const coinsP1 = Array.from(document.querySelectorAll('#tokens-p1 .token-icon')).map(c => {
          const r = c.getBoundingClientRect();
          return { top: Math.round(r.top - p1.top), left: Math.round(r.left - p1.left) };
        });
        const distinctRows = new Set(coinsP1.map(c => c.top)).size;
        return {
          p1Height: p1.height,
          p2Height: p2.height,
          p1CoinCount: coinsP1.length,
          distinctRows,
        };
      })()
    `);
    console.log('Scoreboard 10 vs 0:');
    console.log(`  P1 height=${score10v0.p1Height}px, P2 height=${score10v0.p2Height}px`);
    console.log(`  P1 has ${score10v0.p1CoinCount} coins wrapped into ${score10v0.distinctRows} rows`);
  }

  cdp.close();
  browserProc.kill();
  console.log('\nVerification completed!');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
