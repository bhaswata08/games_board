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

let failures = 0;
function check(ok, message) {
  if (!ok) { failures += 1; console.log('  FAIL: ' + message); }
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
      window.__ylyo.startNewGame(['Player 1', 'Player 2'], 1, 5);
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
      window.__ylyo.getState().players[0].tokens = 9; window.__ylyo.getState().players[1].tokens = 1;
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
      window.__ylyo.getState().players[0].tokens = 10; window.__ylyo.getState().players[1].tokens = 0;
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

    // 6. Four players with 16-character names: scoreboard, laugh toggles, buttons
    const longNames = ['Bartholomew-Jane', 'Maximilian-Rose', 'Wolfeschlegel-X', 'Christopher-Lee'];
    await cdp.eval(`
      window.__ylyo.startNewGame(${JSON.stringify(longNames)}, 0, 3);
      window.__ylyo.getState().players[2].tokens = 0;
      window.__ylyo.getState().players[2].outRound = 1;
      window.__ylyo.getState().players[3].tokens = 10;
      window.__ylyo.switchScreen('handoff');
    `);
    const probe = (primaryId) => `
      (() => {
        const vw = ${vp.width};
        const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height }; };
        const cards = Array.from(document.querySelectorAll('#scoreboard .score-card')).map((c) => ({ id: c.id, ...box(c) }));
        const overlaps = [];
        for (let i = 0; i < cards.length; i++) {
          for (let j = i + 1; j < cards.length; j++) {
            const a = cards[i], b = cards[j];
            if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) overlaps.push(a.id + '/' + b.id);
          }
        }
        const clipped = Array.from(document.querySelectorAll('#scoreboard .player-name, .laugh-toggle-name, .prompt-player-name'))
          .filter((n) => n.offsetParent !== null)
          .filter((n) => n.scrollWidth > n.clientWidth && getComputedStyle(n).textOverflow !== 'ellipsis')
          .map((n) => n.textContent);
        const visibleButtons = Array.from(document.querySelectorAll('.screen.active button, .screen.active .laugh-toggle'))
          .filter((b) => b.offsetParent !== null);
        const small = visibleButtons.filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.id || b.textContent.trim());
        return {
          cardCount: cards.length,
          outside: cards.filter((c) => c.l < 0 || c.r > vw).map((c) => c.id),
          overlaps,
          clipped,
          small,
          primaryVisible: (() => { const p = document.getElementById('${primaryId}'); return !!p && p.getBoundingClientRect().bottom <= window.innerHeight && p.getBoundingClientRect().top >= 0; })(),
          pageOverflow: document.documentElement.scrollWidth > vw,
          compact: document.getElementById('scoreboard').classList.contains('compact'),
        };
      })()
    `;
    const report = (label, m) => {
      console.log(`4-player ${label}: ${m.cardCount} cards, compact=${m.compact}, outside=[${m.outside}], overlaps=[${m.overlaps}], clipped=[${m.clipped}], small buttons=[${m.small}]`);
      check(m.cardCount === 4, label + ': expected 4 score cards');
      check(m.compact, label + ': scoreboard should be compact');
      check(m.outside.length === 0, label + ': score card outside the viewport');
      check(m.overlaps.length === 0, label + ': score cards overlap');
      check(m.clipped.length === 0, label + ': clipped names ' + m.clipped.join(', '));
      check(m.small.length === 0, label + ': buttons under 44px: ' + m.small.join(', '));
      check(m.primaryVisible, label + ': primary button is not within the viewport height');
      check(!m.pageOverflow, label + ': page scrolls horizontally');
    };
    report('handoff', await cdp.eval(probe('btn-show-dare')));
    await cdp.eval("window.__ylyo.showDare();");
    report('dare', await cdp.eval(probe('btn-start-timer')));
    await cdp.eval("window.__ylyo.startTimer(); window.__ylyo.finishTimer();");
    report('question', await cdp.eval(probe('btn-confirm-laughs')));
    const toggles = await cdp.eval("Array.from(document.querySelectorAll('.laugh-toggle')).length");
    check(toggles === 2, 'question: expected 2 laugh toggles (one watcher is out), got ' + toggles);
    await cdp.eval("document.getElementById('laugh-toggle-1').click(); document.getElementById('btn-confirm-laughs').click();");
    report('result', await cdp.eval(probe('btn-next-round')));
    await cdp.eval("window.__ylyo.setState({ screen: 'result' }); window.__ylyo.getState().players[0].tokens = 0; window.__ylyo.getState().players[0].outRound = 2; window.__ylyo.getState().players[1].tokens = 0; window.__ylyo.getState().players[1].outRound = 2; window.__ylyo.handleNextRound();");
    const winMetrics = await cdp.eval(`
      (() => {
        const rows = Array.from(document.querySelectorAll('#final-score-box .final-player'));
        return {
          count: rows.length,
          clipped: Array.from(document.querySelectorAll('#final-score-box .final-name')).filter((n) => n.scrollWidth > n.clientWidth && getComputedStyle(n).textOverflow !== 'ellipsis').length,
          outside: rows.filter((r) => r.getBoundingClientRect().right > ${vp.width} || r.getBoundingClientRect().left < 0).length,
          small: Array.from(document.querySelectorAll('#screen-win button')).filter((b) => b.getBoundingClientRect().height < 44).length,
        };
      })()
    `);
    console.log(`4-player win: ${winMetrics.count} rows, clipped=${winMetrics.clipped}, outside=${winMetrics.outside}, small buttons=${winMetrics.small}`);
    check(winMetrics.count === 4, 'win: expected 4 rows');
    check(winMetrics.clipped === 0 && winMetrics.outside === 0 && winMetrics.small === 0, 'win: layout problem');
  }

  cdp.close();
  browserProc.kill();
  if (failures > 0) {
    console.log(`\nVerification FAILED: ${failures} problem(s)`);
    process.exit(1);
  }
  console.log('\nVerification completed!');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
