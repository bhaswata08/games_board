// tests/verify_layout.js
// Inspect layout metrics, gutters, and card heights using headless Chromium

const { launchChromium, settleScript } = require('./chromium_launch');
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


// ---------------------------------------------------------------------------
// Short phones: every game screen keeps its main button inside the viewport, and
// long names (16 wide letters, 8 emoji) never overflow the screen or their card.
// ---------------------------------------------------------------------------
const NAME_SETS = {
  wide: ['WWWWWWWWWWWWWWWW', 'MMMMMMMMMMMMMMMM', 'Wolfgangamadeus!', 'ABCDEFGHIJKLMNOP'],
  emoji: ['😀😀😀😀😀😀😀😀', '🎉🎉🎉🎉🎉🎉🎉🎉', '🦄🦄🦄🦄🦄🦄🦄🦄', '🍕🍕🍕🍕🍕🍕🍕🍕'],
};
const MIN_BOTTOM_GAP = 8; // breathing room between a button and the viewport bottom

// Runs in the page. Returns problems for the active screen: buttons outside the
// viewport, and elements sticking out of the viewport or their card.
const inspectScreenScript = (ids, checkOverflow) => `(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const out = { buttons: [], overflow: [], lines: [] };
  ${JSON.stringify(ids)}.forEach((id) => {
    const el = document.getElementById(id);
    if (!el || el.offsetParent === null) { out.buttons.push(id + ': missing or hidden'); return; }
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > vh - ${MIN_BOTTOM_GAP}) out.buttons.push(id + ' ' + Math.round(r.top) + '-' + Math.round(r.bottom) + ' of ' + vh);
  });
  if (!${checkOverflow}) return out;
  const screen = document.querySelector('.screen.active');
  const nodes = [...screen.querySelectorAll('*'), ...document.querySelectorAll('#scoreboard:not(.hidden) *')];
  const lineCount = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set(Array.from(range.getClientRects()).filter((q) => q.width > 0).map((q) => Math.round(q.top / 4))).size;
  };
  nodes.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    const tag = el.id || el.className || el.tagName;
    if (r.left < -0.5 || r.right > vw + 0.5) out.overflow.push(tag + ' outside viewport ' + Math.round(r.left) + '..' + Math.round(r.right));
    const card = el.closest('.handoff-card, .result-card, .win-card, .final-score-box');
    if (card && card !== el) {
      const c = card.getBoundingClientRect();
      if (r.left < c.left - 1 || r.right > c.right + 1) out.overflow.push(tag + ' outside its card ' + Math.round(r.left) + '..' + Math.round(r.right) + ' vs ' + Math.round(c.left) + '..' + Math.round(c.right));
    }
    const cs = getComputedStyle(el);
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis') out.overflow.push(tag + ' content wider than its box (' + el.scrollWidth + ' > ' + el.clientWidth + ')');
    if (el.classList.contains('token-coin') && lineCount(el) > 1) out.lines.push('pill wraps: ' + el.textContent);
  });
  ['handoff-joker-name', 'winner-name', 'question-target-name'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && el.offsetParent !== null && lineCount(el) > 1) out.lines.push(id + ' wraps onto ' + lineCount(el) + ' lines');
  });
  screen.querySelectorAll('.final-score-box:not(.list) .final-name, .final-name-text, .transfer-name, #transfer-from-name, #transfer-to-name, .laugh-toggle-name').forEach((el) => {
    if (el.offsetParent !== null && lineCount(el) > 1) out.lines.push((el.id || el.className) + ' wraps onto ' + lineCount(el) + ' lines');
  });
  return out;
})()`;

async function verifyShortPhones(cdp) {
  const viewports = [[360, 640], [360, 720], [360, 740], [360, 780], [393, 786], [412, 732], [412, 800], [390, 844], [412, 915]].map(([width, height]) => ({ width, height }));
  for (const vp of viewports) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 2, mobile: true });
    for (const count of [2, 3, 4]) {
      for (const setName of Object.keys(NAME_SETS)) {
        const names = NAME_SETS[setName].slice(0, count);
        const tag = `${vp.width}x${vp.height} ${count}p ${setName}`;
        const click = (id) => cdp.eval(`document.getElementById('${id}').click()`);
        const inspect = async (screen, ids, checkOverflow) => {
          await cdp.eval(settleScript());
          const m = await cdp.eval(inspectScreenScript(ids, checkOverflow));
          check(m.buttons.length === 0, `${tag} ${screen}: button outside the viewport: ${m.buttons.join('; ')}`);
          check(m.overflow.length === 0, `${tag} ${screen}: overflow: ${m.overflow.slice(0, 4).join('; ')}`);
          check(m.lines.length === 0, `${tag} ${screen}: wrapping: ${m.lines.join('; ')}`);
        };
        // One token each, so everyone who laughs goes out: the tallest result and win screens
        await cdp.eval(`localStorage.clear(); window.__ylyo.init(); window.__ylyo.updateSettings({ timerDuration: 30, startingTokens: 1 }); window.__ylyo.switchScreen('setup'); document.getElementById('player-count-${count}').click();`);
        await cdp.eval(names.map((n, i) => `(() => { const e = document.getElementById('input-p${i + 1}'); e.value = ${JSON.stringify(n)}; e.dispatchEvent(new Event('input')); })();`).join(''));
        await inspect('setup', ['btn-start-game'], false);
        const pills = await cdp.eval(`Array.from(document.querySelectorAll('#joker-pills .pill-btn')).filter((p) => p.offsetParent !== null).map((p) => ({ clipped: p.scrollWidth > p.clientWidth + 1, text: p.textContent, size: parseFloat(getComputedStyle(p).fontSize), min: parseFloat(p.getAttribute('data-fit-min')) }))`);
        if (setName === 'wide') {
          // Joker picker: a name shrinks to fit; it may only be cut with an ellipsis once the font has reached its minimum
          const bad = pills.filter((p) => p.clipped && p.size > p.min + 0.01);
          check(bad.length === 0, `${tag} setup: Joker picker clips before reaching the minimum font: ${bad.map((p) => p.text + ' ' + p.size).join(', ')}`);
        }
        await click('btn-start-game');
        await inspect('handoff', ['btn-show-dare'], true);
        await click('btn-show-dare');
        await inspect('dare', ['btn-start-timer', 'btn-skip-dare'], false);
        await click('btn-start-timer');
        await inspect('timer', ['btn-done-early'], false);
        await click('btn-done-early');
        if (count === 2) {
          await inspect('question', ['btn-answer-yes', 'btn-answer-no'], true);
          await click('btn-answer-yes');
        } else {
          await inspect('question', ['btn-confirm-laughs', ...Array.from({ length: count - 1 }, (_, i) => 'laugh-toggle-' + (i + 1))], true);
          for (let i = 1; i < count; i++) await click('laugh-toggle-' + i);
          await click('btn-confirm-laughs');
        }
        await inspect('result', ['btn-next-round'], true);
        await click('btn-next-round');
        await inspect('win', ['btn-play-again', 'btn-new-game', 'btn-win-home'], true);
      }
    }
  }
}

let failures = 0;
function check(ok, message) {
  if (!ok) { failures += 1; console.log('  FAIL: ' + message); }
}

async function run() {
  const htmlPath = path.resolve(__dirname, '../assets/index.html');
  const fileUrl = `file://${htmlPath}`;

  const { port, cleanup: closeBrowser } = await launchChromium(fileUrl, 412, 915);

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

    // 0. Start Game stays above the fold for 2, 3 and 4 players
    for (const count of [2, 3, 4]) {
      await cdp.eval(`window.__ylyo.switchScreen('setup'); document.getElementById('player-count-${count}').click();`);
      await cdp.eval(settleScript());
      const startPos = await cdp.eval(`(() => { const r = document.getElementById('btn-start-game').getBoundingClientRect(); const sc = document.getElementById('screen-setup'); return { top: r.top, bottom: r.bottom, scrolls: sc.scrollHeight - sc.clientHeight, limit: sc.getBoundingClientRect().bottom }; })()`);
      const inputs = await cdp.eval(`(() => {
        const ins = Array.from(document.querySelectorAll('#screen-setup .input-group input')).filter((i) => i.offsetParent !== null);
        const last = ins[ins.length - 1].getBoundingClientRect();
        const head = document.querySelector('#screen-setup .joker-select-group .label-heading').getBoundingClientRect();
        return { minH: Math.min(...ins.map((i) => i.getBoundingClientRect().height)), gap: head.top - last.bottom };
      })()`);
      console.log(`Setup ${count} players: min input height=${Math.round(inputs.minH)}px, gap before Joker heading=${Math.round(inputs.gap)}px`);
      check(inputs.minH >= 44, `setup ${count}p: name inputs under 44px (${inputs.minH})`);
      check(inputs.gap >= 8, `setup ${count}p: Joker heading only ${inputs.gap}px below the last input`);
      console.log(`Setup ${count} players: Start Game top=${Math.round(startPos.top)} bottom=${Math.round(startPos.bottom)} of ${vp.height} (screen bottom=${Math.round(startPos.limit)}, overflow=${startPos.scrolls}px)`);
      check(startPos.top >= 0 && startPos.bottom <= startPos.limit && startPos.scrolls <= 0, `setup ${count}p: Start Game is not within the viewport height`);
    }
    await cdp.eval(`window.__ylyo.setPlayerCount(2);`);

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

    // 5b. 2-player 14 vs 6: coin rows must not collide with the token count
    await cdp.eval(`
      window.__ylyo.startNewGame(['Ana', 'Ben'], 0, 14);
      window.__ylyo.getState().players[1].tokens = 6;
      window.__ylyo.switchScreen('handoff');
    `);
    const coins14 = await cdp.eval(`
      (() => {
        const out = {};
        [1, 2].forEach((k) => {
          const row = document.getElementById('tokens-p' + k).getBoundingClientRect();
          const cnt = document.getElementById('count-p' + k).getBoundingClientRect();
          const kids = Array.from(document.getElementById('tokens-p' + k).children).map((c) => c.getBoundingClientRect());
          const rows = new Set(kids.map((r) => Math.round(r.top))).size;
          const hit = kids.some((r) => r.left < cnt.right && cnt.left < r.right && r.top < cnt.bottom && cnt.top < r.bottom);
          out['p' + k] = { rows, hit, below: row.bottom <= cnt.top + 1 || cnt.bottom <= row.top + 1 };
        });
        return out;
      })()
    `);
    console.log('Scoreboard 14 vs 6: ' + JSON.stringify(coins14));
    check(coins14.p1.rows <= 2 && !coins14.p1.hit && coins14.p1.below, '14 tokens: coin row overlaps token count');
    check(coins14.p2.rows <= 2 && !coins14.p2.hit && coins14.p2.below, '6 tokens: coin row overlaps token count');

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

  console.log('\n=================== Short phones: buttons in view, long names ===================');
  await verifyShortPhones(cdp);

  cdp.close();
  closeBrowser();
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
