#!/usr/bin/env node
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const ROOT = __dirname;
const EVIDENCE_DIR = path.resolve(ROOT, '../../Evidence/current/FastSimSceneInteraction_20261203');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

function startServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const rel = reqPath === '/' ? 'index-fast-sim.html' : decodeURIComponent(reqPath.replace(/^\/+/, ''));
      const full = path.join(ROOT, rel);
      if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/index-fast-sim.html` });
    });
  });
}

(async () => {
  new Function(fs.readFileSync(path.join(ROOT, 'fast-sim.js'), 'utf8'));
  assert.ok(fs.existsSync(path.join(ROOT, 'index-fast-sim.html')));
  assert.ok(fs.existsSync(path.join(ROOT, 'fast-sim.css')));

  const { server, url } = await startServer();
  let browser = null;
  try {
    try {
      browser = await chromium.launch({ channel: 'msedge', headless: true });
    } catch (_) {
      browser = await chromium.launch({ headless: true });
    }

    // 1. 桌面 1440×900 完整场景交互闭环
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    const failedUrls = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) failedUrls.push(`${r.status()} ${r.url()}`); });

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.removeItem('nta_fast_sim_v1'));
    await page.reload({ waitUntil: 'networkidle' });

    const startState = await page.evaluate(() => window.AlchemyFastSim.getState());
    assert.equal(startState.view, 'furnace', 'Should open directly at closed-lid furnace view');
    const furnaceInitSrc = await page.locator('.fs-stage-bg.is-desktop').getAttribute('src');
    assert.ok(furnaceInitSrc.includes('furnace-desktop-closed.webp'), `Expected closed furnace plate at start, got ${furnaceInitSrc}`);
    assert.equal(await page.locator('#btnOpenDemands').isVisible(), true, 'Topbar 今日客求 button visible');
    assert.equal(await page.locator('#btnHoldFreeGrass').isVisible(), true, '免费粗草 permanently visible at bottom of 药匣 · 原料');
    assert.equal(await page.locator('#btnLoadRegular').count(), 0, 'No floating open-furnace form button');

    // 先点左上 ‹ 丹房退回全景验证全景热点与暖米纸样式，再点进炉前
    await page.locator('#btnBackRoom').click();
    await page.waitForTimeout(160);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().view), 'room', '‹ 丹房 returns to room panorama');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-desktop-room-closed.png') });

    const roomChecks = await page.evaluate(() => {
      const enterBtn = !!document.getElementById('btnEnterFurnace');
      const doorBtn = !!document.getElementById('btnRoomCounter');
      const casketBtn = !!document.getElementById('btnRoomCasket');
      const stockPanel = !!document.getElementById('fsStockPanel');
      const bgSrc = document.querySelector('.fs-stage-bg.is-desktop')?.getAttribute('src') || '';
      const tutBg = document.querySelector('.fs-tut-pill')
        ? getComputedStyle(document.querySelector('.fs-tut-pill')).backgroundColor
        : '';
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      const legacyCard = document.querySelectorAll('.fs-furnace-slip, .fs-corner-chips, .fs-side-popover').length;
      return { enterBtn, doorBtn, casketBtn, stockPanel, bgSrc, tutBg, overflow, legacyCard };
    });
    assert.equal(roomChecks.enterBtn, true, 'Room view has furnace entry hotspot');
    assert.equal(roomChecks.doorBtn, true, 'Room view has counter doorway hotspot');
    assert.equal(roomChecks.casketBtn, true, 'Room view has casket hotspot');
    assert.equal(roomChecks.stockPanel, true, 'Persistent right-side 药匣 visible');
    assert.ok(roomChecks.bgSrc.includes('room-desktop-closed.webp'), `Expected closed room plate, got ${roomChecks.bgSrc}`);
    assert.notEqual(roomChecks.tutBg, 'rgb(47, 31, 22)', 'Must NOT use dark #2f1f16 background');
    assert.equal(roomChecks.overflow, false, 'Zero horizontal overflow on desktop room');
    assert.equal(roomChecks.legacyCard, 0, 'No legacy floating slip or corner chips');

    // 点进炉前 -> 闭盖炉前，在右侧药匣点温木主引 -> 拿起药包并高亮炉口（无炉口叠字）
    await page.locator('#btnEnterFurnace').click();
    await page.waitForTimeout(140);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().view), 'furnace', 'Entered furnace view');
    await page.locator('[data-herb-primer="warm_wood"]').click();
    await page.waitForTimeout(120);
    assert.ok(await page.locator('#btnFurnaceMouth.is-target-lit').isVisible(), 'Cauldron mouth highlights when holding primer');
    assert.equal(await page.locator('.fs-tut-pill').count(), 0, 'No floating tut pill over mouth while holding primer');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-desktop-furnace-closed-held.png') });

    // 点击炉口投料开炉 -> 开盖 + 丹体 + 前景遮挡 + 9符钉弧 + 判断卡
    await page.locator('#btnFurnaceMouth').click();
    await page.waitForTimeout(160);
    const openCheck = await page.evaluate(() => {
      const bg = document.querySelector('.fs-stage-bg.is-desktop')?.getAttribute('src') || '';
      const front = document.querySelector('.fs-stage-front.is-desktop')?.getAttribute('src') || '';
      const pill = !!document.getElementById('fsPillAnchor');
      const arc = !!document.getElementById('fsRiteArc');
      const judge = document.getElementById('fsFurnaceJudgment')?.getBoundingClientRect();
      const stage = document.getElementById('fsSceneStage')?.getBoundingClientRect();
      return { bg, front, pill, arc, judge: judge ? { left: judge.left, right: judge.right, top: judge.top, bottom: judge.bottom } : null, stageRight: stage?.right || 0 };
    });
    assert.ok(openCheck.bg.includes('furnace-desktop-open.webp'), 'Cauldron lid opens after pouring herbs');
    assert.ok(openCheck.front.includes('furnace-desktop-front.webp'), 'Furnace front rim occlusion active');
    assert.equal(openCheck.pill, true, 'Pill canvas rendered inside cauldron');
    assert.equal(openCheck.arc, true, '9-pin ritual arc rendered on cauldron belly');
    assert.ok(openCheck.judge && openCheck.judge.left >= 500 && openCheck.judge.right <= openCheck.stageRight, 'Judgment card stays cleanly inside stage');

    // 验证以点击为主：按 Space 不应触发催炼
    const beforeSpace = await page.evaluate(() => window.AlchemyFastSim.getState().furnace?.refineCount || 0);
    await page.keyboard.press('Space');
    await page.waitForTimeout(80);
    const afterSpace = await page.evaluate(() => window.AlchemyFastSim.getState().furnace?.refineCount || 0);
    assert.equal(afterSpace, beforeSpace, 'Space key must NOT trigger refining');

    // 点击火门催炼直到药力 >= 60（若意外炸炉则重新拿料开炉）
    for (let i = 0; i < 36; i++) {
      const st = await page.evaluate(() => window.AlchemyFastSim.getState());
      if (st.furnace && !st.furnace.ended && (st.furnace.value + (st.furnace.yuanBonus || 0)) >= 60) break;
      if (!st.furnace || st.furnace.ended) {
        await page.evaluate(() => {
          const s = window.AlchemyFastSim.getState();
          if (s.coins < 28) s.coins += 50;
        });
        await page.locator('[data-herb-primer="warm_wood"]').click();
        await page.waitForTimeout(80);
        await page.locator('#btnFurnaceMouth').click();
        await page.waitForTimeout(100);
      } else {
        await page.locator('#btnRefine').click();
        await page.waitForTimeout(420);
      }
    }

    const readyVal = await page.evaluate(() => {
      const f = window.AlchemyFastSim.getState().furnace;
      return f ? f.value + (f.yuanBonus || 0) : 0;
    });
    assert.ok(readyVal >= 60, `Expected pill potency >= 60, got ${readyVal}`);
    const matchText = await page.locator('.fs-match-line').innerText();
    assert.ok(matchText.includes('可收') || matchText.includes('可换'), `Expected matched guest on judgment card, got: ${matchText}`);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-desktop-furnace-open-brewing.png') });

    // 验证 P1-4：ritualCharge === 9 时优先显示真火引导与燃符按钮，不弹「连点火门催炼」
    await page.evaluate(() => {
      const s = window.AlchemyFastSim.getState();
      s._savedRitualCharge = s.ritualCharge;
      s._savedRitualSafe = s.furnace.ritualSafe;
      s.furnace.ritualSafe = 0;
      s.ritualCharge = 9;
      s.tutDismissed = { step1: true, step2: false, step3: false };
      window.AlchemyFastSim.setView('furnace');
    });
    await page.waitForTimeout(100);
    assert.ok((await page.locator('#btnRefine').innerText()).includes('燃符'), 'ritualCharge = 9 shows 燃符 button');
    const fireTutText = (await page.locator('.fs-fire-tut').count()) ? await page.locator('.fs-fire-tut').innerText() : '';
    assert.ok(!fireTutText.includes('连点火门催炼'), `Must not show generic tap tut when ritualCharge = 9, got: ${fireTutText}`);

    // 验证 P0-1：100转封顶渲染 .fs-hundred-banner、隐藏 .fs-odds-cols、禁用 #btnRefine 且不报错
    await page.evaluate(() => {
      const s = window.AlchemyFastSim.getState();
      s._savedTurn = s.furnace.turn;
      s.furnace.turn = 100;
      s.ritualCharge = 0;
      window.AlchemyFastSim.setView('furnace');
    });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.fs-hundred-banner').isVisible(), true, '100 turns shows .fs-hundred-banner');
    assert.equal(await page.locator('.fs-odds-cols').count(), 0, '100 turns hides .fs-odds-cols');
    assert.equal(await page.locator('#btnRefine').isDisabled(), true, '100 turns disables #btnRefine');
    await page.evaluate(() => {
      const s = window.AlchemyFastSim.getState();
      s.furnace.turn = s._savedTurn || 1;
      s.ritualCharge = s._savedRitualCharge || 0;
      s.furnace.ritualSafe = s._savedRitualSafe || 0;
      delete s._savedTurn;
      delete s._savedRitualCharge;
      delete s._savedRitualSafe;
      window.AlchemyFastSim.setView('furnace');
    });
    await page.waitForTimeout(100);

    // 点收丹 -> 合盖入成品栏并自动选中，不弹全屏遮罩
    await page.locator('#btnCollect').click();
    await page.waitForTimeout(160);
    assert.equal(await page.locator('#fsModalBackdrop').isHidden(), true, 'Collect puts pill into 成品 without blocking modal');
    assert.ok((await page.locator('.fs-stage-bg.is-desktop').getAttribute('src')).includes('furnace-desktop-closed.webp'), 'Lid closes after collecting');
    assert.ok(await page.locator('[data-select-rack="0"].is-selected').isVisible(), 'Collected pill auto-selected in 药匣 · 成品');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-desktop-furnace-collected-stock.png') });

    // 验证 P0-2 & P1-3：展架 3/3 时再收第 4 枚进入 state.pendingPill，刷新页面后不丢失，切页立即清 toast
    await page.evaluate(() => {
      const s = window.AlchemyFastSim.getState();
      while (s.rack.length < 3) {
        s.rack.push({ id: `fill-${s.rack.length}`, name: '温木小丹', proto: 'soft', nature: 'warm', tier: 'regular', turn: 2, value: 40, yuanBonus: 0, scars: 0, bigSuccess: 0 });
      }
      s.coins += 50;
      s.selectedPrimer = 'warm_wood';
      window.AlchemyFastSim.startPill('regular', false);
    });
    await page.waitForTimeout(100);
    await page.locator('#btnCollect').click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.fs-pill-slot.is-pending').isVisible(), true, 'Pending 4th pill visible when rack is 3/3');
    assert.equal(await page.locator('[data-stock-tab="materials"]').getAttribute('disabled'), null, 'Materials tab accessible');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(140);
    assert.equal(await page.locator('.fs-pill-slot.is-pending').isVisible(), true, 'state.pendingPill persists across reload');
    // 切换原料页校验 aria-disabled 与切视图消退 toast
    await page.locator('[data-stock-tab="materials"]').click();
    await page.waitForTimeout(80);
    assert.equal(await page.locator('[data-herb-primer="warm_wood"]').getAttribute('aria-disabled'), 'true', 'Herb slot shows aria-disabled when pendingPill waits');
    await page.locator('[data-herb-primer="warm_wood"]').click({ force: true });
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#fsToast').isVisible(), true, 'Blocking toast shown on disabled herb click');
    await page.locator('#btnBackRoom').click();
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#fsToast').isVisible(), false, 'Toast clears immediately on view switch');
    await page.locator('#btnEnterFurnace').click();
    await page.waitForTimeout(100);
    // 清理测试填充，恢复第 0 枚成品交付张员外
    await page.evaluate(() => {
      const s = window.AlchemyFastSim.getState();
      s.pendingPill = null;
      s.rack = s.rack.slice(0, 1);
      window.AlchemyFastSim.setView('furnace');
    });
    await page.waitForTimeout(80);
    await page.locator('[data-stock-tab="products"]').click();
    await page.waitForTimeout(80);
    await page.locator('[data-select-rack="0"]').click();
    await page.waitForTimeout(80);

    // 在成品栏点击交付张员外，确认入账
    const coinsBefore = await page.evaluate(() => window.AlchemyFastSim.getState().coins);
    await page.locator('[data-stock-deliver="cust-1-0"]').click();
    await page.waitForTimeout(120);
    const coinsAfter = await page.evaluate(() => window.AlchemyFastSim.getState().coins);
    assert.ok(coinsAfter >= coinsBefore + 75, `Expected coins += >= 75, got ${coinsBefore} -> ${coinsAfter}`);

    // 触发声望达 6 赠宝弹窗，验证 Escape 不可取消必选法器，选取后返回丹房架上可见
    await page.evaluate(() => {
      const s = window.AlchemyFastSim.getState();
      s.rep = 6;
      s.coins += 120;
      s.customers.push({
        cid: 'cust-test-deliver',
        name: '周掌柜',
        portrait: 'assets/warm-cinnabar/merchant.webp',
        noteStyle: 'merchant',
        kind: 'demand',
        tag: '任意丹 ≥20 · +25%',
        nature: null,
        minValue: 20,
        minTurn: 1,
        bonusRate: 0.25,
        fulfilled: false
      });
    });
    await page.locator('[data-herb-primer="warm_wood"]').click();
    await page.waitForTimeout(80);
    await page.locator('#btnFurnaceMouth').click();
    await page.waitForTimeout(100);
    await page.locator('#btnCollect').click();
    await page.waitForTimeout(120);
    await page.locator('[data-stock-deliver="cust-test-deliver"]').click();
    await page.waitForTimeout(140);

    assert.equal(await page.locator('#fsModalBackdrop').isHidden(), false, 'Rep milestone tool-pick modal should be open');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#fsModalBackdrop').isHidden(), false, 'Escape must NOT cancel mandatory tool-pick modal');
    await page.locator('[data-pick-tool]').first().click();
    await page.waitForTimeout(140);

    // 返回丹房全景，验证博古架法器可见
    await page.locator('#btnBackRoom').click();
    await page.waitForTimeout(140);
    assert.equal(await page.locator('[data-room-tool-slot="0"]').isVisible(), true, 'Equipped tool visible on room shelf');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-desktop-room-shelf-tools.png') });

    // 进入前堂柜台，核对三层遮挡与桌面手书
    await page.locator('#btnRoomCounter').click();
    await page.waitForTimeout(160);
    const counterCheck = await page.evaluate(() => {
      const bg = document.querySelector('.fs-counter-layer.is-bg')?.getAttribute('src') || '';
      const fg = document.querySelector('.fs-counter-layer.is-fg')?.getAttribute('src') || '';
      const portraits = [...document.querySelectorAll('.fs-cust-portrait')].map(i => i.getAttribute('src'));
      const notes = [...document.querySelectorAll('.fs-note-art')].map(i => i.getAttribute('src'));
      return { bg, fg, portraits, notes };
    });
    assert.ok(counterCheck.bg.includes('counter-desktop-open.webp'), 'Counter bg loaded');
    assert.ok(counterCheck.fg.includes('counter-desktop-front.webp'), 'Counter fg occlusion loaded');
    assert.ok(counterCheck.portraits.length >= 1 && counterCheck.portraits.every(p => p.includes('assets/warm-cinnabar/')), 'All portraits use warm-cinnabar');
    assert.ok(counterCheck.notes.length >= 1 && counterCheck.notes.every(n => n.includes('assets/warm-cinnabar/props/note-')), 'Counter notes use warm-cinnabar props');

    // 点击桌面手书展开来客手书浮签
    await page.locator('.fs-counter-note-btn').first().click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('#fsCounterLetter').isVisible(), true, 'Inline counter letter opens on click');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-desktop-counter-letter.png') });
    await page.locator('#btnCloseLetter').click();

    // 丹坊扩建弹窗
    await page.locator('#btnOpenUpgrades').click();
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-desktop-upgrades-modal.png') });
    await page.locator('#btnCloseUpgrades').click();
    await page.waitForTimeout(80);

    // 敲铃打烊：校验条件式二次确认 -> 日结收据
    await page.evaluate(() => {
      const s = window.AlchemyFastSim.getState();
      s.customers.push({
        cid: 'treasure-confirm-test',
        name: '焦半仙',
        portrait: 'assets/warm-cinnabar/jiao-banxian.webp',
        noteStyle: 'recluse',
        kind: 'treasure',
        tag: '易宝奇客 · 4转+换法器',
        nature: null,
        minValue: 0,
        minTurn: 4,
        bonusRate: 0,
        fulfilled: false
      });
    });
    await page.locator('#btnCounterEndDay').click();
    await page.waitForTimeout(100);
    assert.ok(await page.locator('#btnConfirmEndDay').isVisible(), 'Conditional end-day confirmation shown when special guest unfulfilled');
    await page.locator('#btnConfirmEndDay').click();
    await page.waitForTimeout(140);
    assert.ok((await page.locator('#fsModal').innerText()).includes('打烊收据'), 'Settlement receipt displayed');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-desktop-settlement.png') });
    await page.locator('#btnCloseSettlementRoom').click();
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().view), 'room', '直入丹房开炉 returns directly to room');

    // 验证全站无旧版 customers-market 资源请求
    const legacyPortraitLoaded = await page.evaluate(() =>
      performance.getEntriesByType('resource').some(r => r.name.includes('customers-market'))
    );
    assert.equal(legacyPortraitLoaded, false, 'No legacy customers-market portrait loaded');

    // 2. 手机端多分辨率零溢出验证（390×844 / 320×740 / 390×600）
    for (const vp of [
      { name: '390x844', width: 390, height: 844 },
      { name: '320x740', width: 320, height: 740 },
      { name: '390x600', width: 390, height: 600 }
    ]) {
      const mp = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      mp.on('pageerror', e => errors.push(`[${vp.name}] ${e.message}`));
      mp.on('response', r => { if (r.status() >= 400) failedUrls.push(`[${vp.name}] ${r.status()} ${r.url()}`); });

      await mp.goto(url, { waitUntil: 'networkidle' });
      await mp.evaluate(() => localStorage.removeItem('nta_fast_sim_v1'));
      await mp.reload({ waitUntil: 'networkidle' });
      await mp.waitForTimeout(140);
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().view), 'furnace', `${vp.name} opens directly at furnace view`);
      assert.equal(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${vp.name} start furnace zero horizontal overflow`);

      await mp.locator('#btnBackRoom').click();
      await mp.waitForTimeout(120);
      assert.equal(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${vp.name} room zero horizontal overflow`);
      if (vp.name === '390x844') await mp.screenshot({ path: path.join(EVIDENCE_DIR, '09-mobile-390x844-room.png') });

      await mp.locator('#btnEnterFurnace').click();
      await mp.waitForTimeout(100);
      await mp.locator('[data-herb-primer="warm_wood"]').click();
      await mp.waitForTimeout(100);
      await mp.locator('#btnFurnaceMouth').click();
      await mp.waitForTimeout(140);
      await mp.locator('#btnRefine').click();
      await mp.waitForTimeout(200);

      const mCheck = await mp.evaluate(() => {
        const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
        const refineRect = document.getElementById('btnRefine')?.getBoundingClientRect();
        const judgeRect = document.getElementById('fsFurnaceJudgment')?.getBoundingClientRect();
        return {
          overflowX,
          refineBottom: refineRect ? refineRect.bottom : 0,
          judgeTop: judgeRect ? judgeRect.top : 0,
          vh: window.innerHeight
        };
      });
      assert.equal(mCheck.overflowX, false, `${vp.name} brewing zero horizontal overflow`);
      assert.ok(mCheck.refineBottom <= mCheck.judgeTop + 4, `${vp.name} firebox button above judgment dock (${mCheck.refineBottom} <= ${mCheck.judgeTop})`);

      if (vp.name === '390x844') {
        await mp.screenshot({ path: path.join(EVIDENCE_DIR, '10-mobile-390x844-furnace-brewing.png') });
        await mp.locator('#btnCollect').click();
        await mp.waitForTimeout(120);
        await mp.locator('#btnBackRoom').click();
        await mp.waitForTimeout(120);
        await mp.locator('#btnRoomCounter').click();
        await mp.waitForTimeout(160);
        await mp.screenshot({ path: path.join(EVIDENCE_DIR, '11-mobile-390x844-counter.png') });

        // P1-7：4 位来客前堂手书不压交租签
        await mp.evaluate(() => {
          const s = window.AlchemyFastSim.getState();
          while (s.customers.length < 4) {
            s.customers.push({
              cid: `extra-${s.customers.length}`,
              name: '焦半仙',
              portrait: 'assets/warm-cinnabar/jiao-banxian.webp',
              noteStyle: 'recluse',
              kind: 'treasure',
              tag: '易宝奇客 · 4转+换法器',
              nature: null,
              minValue: 0,
              minTurn: 4,
              bonusRate: 0,
              fulfilled: false
            });
          }
          window.AlchemyFastSim.setView('counter');
        });
        await mp.waitForTimeout(140);
        await mp.locator('.fs-counter-note-btn').first().click();
        await mp.waitForTimeout(120);
        const c844 = await mp.evaluate(() => {
          const letter = document.getElementById('fsCounterLetter')?.getBoundingClientRect();
          const topBar = document.querySelector('.fs-counter-top')?.getBoundingClientRect();
          return {
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
            letterTop: letter ? letter.top : 0,
            topBottom: topBar ? topBar.bottom : 0
          };
        });
        assert.equal(c844.overflowX, false, '390x844 4-guest counter letter zero overflow');
        assert.ok(c844.letterTop >= c844.topBottom - 2, `Mobile counter letter below top slips (${c844.letterTop} >= ${c844.topBottom})`);
        await mp.screenshot({ path: path.join(EVIDENCE_DIR, '14-mobile-390x844-counter-4guests-letter.png') });
      } else if (vp.name === '320x740') {
        await mp.screenshot({ path: path.join(EVIDENCE_DIR, '12-mobile-320x740-furnace.png') });
        await mp.evaluate(() => {
          const s = window.AlchemyFastSim.getState();
          while (s.customers.length < 4) {
            s.customers.push({
              cid: `extra320-${s.customers.length}`,
              name: '焦半仙',
              portrait: 'assets/warm-cinnabar/jiao-banxian.webp',
              noteStyle: 'recluse',
              kind: 'treasure',
              tag: '易宝奇客 · 4转+换法器',
              nature: null,
              minValue: 0,
              minTurn: 4,
              bonusRate: 0,
              fulfilled: false
            });
          }
          window.AlchemyFastSim.setView('counter');
        });
        await mp.waitForTimeout(140);
        const c320 = await mp.evaluate(() => {
          const heights = [...document.querySelectorAll('.fs-counter-note-btn')].map(el => el.getBoundingClientRect().height);
          return {
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
            minH: Math.min(...heights),
            maxH: Math.max(...heights)
          };
        });
        assert.equal(c320.overflowX, false, '320x740 4-guest counter zero horizontal overflow');
        assert.ok(c320.maxH - c320.minH <= 2, `320x740 4-guest notes equal height (${c320.minH}..${c320.maxH})`);
        await mp.screenshot({ path: path.join(EVIDENCE_DIR, '15-mobile-320x740-counter-4guests.png') });
      } else if (vp.name === '390x600') {
        await mp.screenshot({ path: path.join(EVIDENCE_DIR, '13-mobile-390x600-furnace.png') });
      }
      await mp.close();
    }

    assert.equal(errors.length, 0, `Unexpected page errors: ${errors.join('; ')}`);
    assert.equal(failedUrls.length, 0, `Unexpected 404/HTTP errors: ${failedUrls.join('; ')}`);
    console.log('PASS: FastSim scene-interaction verified across 1440x900, 390x844, 320x740, and 390x600 with 0 errors and 0 404s.');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})();
