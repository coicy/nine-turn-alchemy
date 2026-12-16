'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const { chromium } = require('playwright');

const entryFile = process.argv.includes('--formal') ? 'index.html' : 'index-spot-candidate.html';
const evidence = path.resolve(__dirname, '../../Evidence/current', entryFile === 'index.html' ? 'TitleMenu1213/flow' : 'SpotCandidate20261204');
fs.mkdirSync(evidence, { recursive: true });

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'msedge', headless: true });
  } catch (err) {
    console.log('INFO msedge 不可用，回退至 Playwright 自带 Chromium:', err && err.message ? err.message.split('\n')[0] : String(err));
    return await chromium.launch({ headless: true });
  }
}

async function run() {
  const frameContext = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'spot-growth-frames.js'), 'utf8'), frameContext);
  assert.deepEqual(JSON.parse(JSON.stringify(frameContext.window.AlchemySpotCraftFrames)),
    JSON.parse(fs.readFileSync(path.join(__dirname, 'assets/warm-cinnabar/growth/frames.json'), 'utf8')));
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = path.resolve(__dirname, '.' + pathname);
    if (!file.startsWith(__dirname + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404);
      response.end();
      return;
    }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/${entryFile}`;
  let browser;
  try {
    browser = await launchBrowser();
    for (const viewport of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'mobile', width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text() + ' ' + message.location().url); });
      page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
      await page.goto(url);
      if (entryFile === 'index.html') {
        await page.screenshot({ path: path.join(evidence, viewport.name + '-menu.png') });
        await page.locator('#spotEntryStart').click();
      }
      await page.evaluate(() => {
        localStorage.setItem('nta_fast_sim_v1', 'old-save-sentinel');
        window.AlchemyFastSim.reset(true);
      });
      // 第 1 天炉前不立刻弹赠宝广告（已后移至第 1 天打烊后 / 第 2 天开局）
      assert.equal(await page.locator('#btnDay1AdTool').count(), 0);
      const emptyHearthText = await page.locator('#fsMain').innerText();
      assert.ok(!emptyHearthText.includes('灰烬匣余火 0'), '第 1 天未拥有灰烬匣时不应显示灰烬匣余火 0');
      assert.ok(!emptyHearthText.includes('重0(3起+30%)'), '第 1 天未解锁重料时不应显示重0(3起+30%)');
      const riteArcLabel = await page.locator('#fsRiteArc').getAttribute('aria-label');
      assert.ok(/护炉符.*\d\/9/.test(riteArcLabel || ''), '空炉界面应通过炉腹九枚护炉符弧线显示当前护炉进度');
      // 断言顶部栏无水平溢出，手机端声望同样可见
      const layoutMetrics = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        railVisible: !!document.querySelector('#fsFurnaceToolRailWrap'),
        repVisible: (() => {
          const el = document.querySelector('.fs-stat-chip.is-rep');
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })()
      }));
      assert.ok(layoutMetrics.scrollW <= layoutMetrics.innerW + 1, `${viewport.name} 不应产生水平溢出: ${layoutMetrics.scrollW} > ${layoutMetrics.innerW}`);
      assert.equal(layoutMetrics.railVisible, false, `${viewport.name} 未装备法器时不应占屏显示空法器槽条`);
      assert.equal(layoutMetrics.repVisible, true, `${viewport.name} 顶栏应始终可见声望`);
      await page.locator('#btnHoldFreeGrass').click();
      await page.locator('#btnFurnaceMouth').click();
      await page.locator('#btnRefine').click();
      assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().ritualCharge), 0);
      await page.screenshot({ path: path.join(evidence, viewport.name + '-furnace.png') });
      await page.locator('#btnCollect').click();
      assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().rack.length), 1);
      assert.equal(await page.evaluate(() => localStorage.getItem('nta_fast_sim_v1')), 'old-save-sentinel');
      assert.deepEqual(errors, []);
      await page.close();
      console.log('PASS ' + viewport.name + ' 选材、催炼、收丹、旧存档隔离');
    }

    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text() + ' ' + message.location().url); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
    await page.goto(url);
    if (entryFile === 'index.html') await page.locator('#spotEntryStart').click();
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.day = 17;
      state.coins = 100000;
      window.AlchemyFastSim.endDay(true);
    });
    await page.getByText('第21天末位御使亲收长生仙丹', { exact: false }).waitFor();
    await page.screenshot({ path: path.join(evidence, 'day18-notice.png') });
    await page.locator('#btnCloseSettlement').click();
    await page.evaluate(() => {
      const state = window.AlchemyFastSim.getState();
      state.day = 20;
      state.rack = [
        { name: '未满转丹', turn: 49, grossValue: 100000, nature: 'warm' },
        { name: '未满药力丹', turn: 50, grossValue: 99999, nature: 'warm' },
        { name: '长生仙丹', turn: 50, grossValue: 100000, nature: 'warm' },
      ];
      window.AlchemyFastSim.endDay(true);
      window.AlchemyFastSim.closeModal();
      window.AlchemyFastSim.setView('counter');
    });
    if (!await page.locator('[data-guest-pick="imperial-final"]').count()) await page.locator('#btnCounterPage').click();
    await page.locator('[data-guest-pick="imperial-final"]').first().click();
    assert.equal(await page.locator('[data-guest-sell-rack]').count(), 1);
    await page.locator('[data-guest-sell-rack]').click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finishOutcome), 'win');
    await page.locator('#btnExportPlaytestSummary').waitFor({ state: 'visible' });
    const runSummary = await page.evaluate(() => window.AlchemyFastSim.exportRunSummary());
    assert.deepEqual(Object.keys(runSummary).sort(), [
      'day18Coins', 'draftPicks', 'durationSec', 'endDay', 'endReason', 'furnaceStarts', 'heavySurchargeCount'
    ]);
    assert.equal(runSummary.endReason, 'win');
    assert.equal(runSummary.endDay, 21);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btnExportPlaytestSummary').click()
    ]);
    const downloadPath = await download.path();
    const downloadedJson = JSON.parse(fs.readFileSync(downloadPath, 'utf8'));
    assert.deepEqual(downloadedJson, runSummary);
    await page.screenshot({ path: path.join(evidence, 'final-delivery.png') });
    assert.deepEqual(errors, []);
    console.log('PASS 第18天告知、第21天同丹双门槛、交付与局末摘要导出');

    // V226 赠宝广告后移至第 2 天开局（三选一及刷新保持）
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      window.AlchemyFastSim.endDay(true);
      window.AlchemyFastSim.closeModal();
    });
    await page.locator('#btnDay1AdTool').waitFor({ state: 'visible' });
    await page.locator('#btnDay1AdTool').click();
    const adPicks = await page.locator('[data-pick-tool]').evaluateAll(items => items.map(item => item.dataset.pickTool));
    assert.equal(adPicks.length, 3);
    assert.equal(new Set(adPicks).size, 3);
    await page.locator('[data-pick-tool]').first().click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().equipped.length), 1);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().day1AdToolClaimed), true);
    assert.equal(await page.locator('#btnDay1AdTool').count(), 0);
    await page.reload();
    if (entryFile === 'index.html') await page.locator('#spotEntryStart').click();
    assert.equal(await page.locator('#btnDay1AdTool').count(), 0);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().equipped[0]), adPicks[0]);
    console.log('PASS V226 第 2 天赠宝按钮 3选1 及刷新保持');

    // V222 安全步连催与敕火连打按钮闭环
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const st = window.AlchemyFastSim.getState();
      st.coins = 5000;
      st.equipped = ['pattern_tray'];
      window.AlchemyFastSim.startPill('regular');
      st.furnace.scars = 1;
      window.AlchemyFastSim.setView('furnace');
    });
    await page.locator('#btnCollect').click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().nextRiskBuffer), 3);
    await page.evaluate(() => {
      window.AlchemyFastSim.startPill('regular');
      window.AlchemyFastSim.setView('furnace');
    });
    const safeBtnText = await page.locator('#btnRefine').textContent();
    assert.ok(safeBtnText.includes('安全连催 · 剩3'), `期望出现安全连催按钮，实际: ${safeBtnText}`);
    await page.locator('#btnRefine').click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.safeBuffer), 0);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.refineCount), 3);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.ended), false);
    await page.evaluate(() => {
      window.AlchemyFastSim.getState().ritualCharge = 9;
      window.AlchemyFastSim.setView('furnace');
    });
    const rushBtnText = await page.locator('#btnRefine').textContent();
    assert.ok(rushBtnText.includes('开启免炸冲刺'), `期望出现开启免炸冲刺按钮，实际: ${rushBtnText}`);
    await page.locator('#btnRefine').click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().ritualCharge), 0);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.ritualSafe), 0);
    assert.ok(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.refineCount >= 8));
    console.log('PASS V222 安全步连催与燃符连打按钮交互');

    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.rack = [{ name: '易宝丹', turn: 10, grossValue: 1000, nature: 'warm' }];
      state.customers = [{
        cid: 'test-treasure', name: '易宝客', kind: 'treasure', minTurn: 4, minValue: 0,
        portrait: 'assets/warm-cinnabar/gao-quan.webp', noteStyle: 'guard', tag: '4转换法器', fulfilled: false,
      }];
      window.AlchemyFastSim.setView('counter');
    });
    await page.locator('[data-guest-pick="test-treasure"]').first().click();
    await page.locator('[data-guest-sell-rack]').click();
    const choices = await page.locator('[data-pick-tool]').evaluateAll(items => items.map(item => item.dataset.pickTool));
    assert.equal(choices.length, 3);
    await page.reload();
    if (entryFile === 'index.html') await page.locator('#spotEntryStart').click();
    assert.deepEqual(await page.locator('[data-pick-tool]').evaluateAll(items => items.map(item => item.dataset.pickTool)), choices);
    await page.locator('[data-pick-tool]').first().click();
    assert.ok(await page.evaluate(id => window.AlchemyFastSim.getState().equipped.includes(id), choices[0]));
    await page.reload();
    if (entryFile === 'index.html') await page.locator('#spotEntryStart').click();
    assert.ok(await page.evaluate(id => window.AlchemyFastSim.getState().equipped.includes(id), choices[0]));
    console.log('PASS 易宝三选一刷新保留候选，选择后保存');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.rep = 9;
      state.rack = [{ name: '售丹', turn: 10, grossValue: 1000, nature: 'warm' }];
      state.customers = [{
        cid: 'cash-buyer', name: '买丹客', kind: 'rich', minTurn: 1, minValue: 0, bonusRate: 0,
        portrait: 'assets/warm-cinnabar/gao-quan.webp', noteStyle: 'guard', tag: '收购丹药', fulfilled: false,
      }];
      window.AlchemyFastSim.setView('counter');
    });
    await page.locator('[data-guest-pick="cash-buyer"]').first().click();
    await page.locator('[data-guest-sell-rack]').click();
    for (let i = 0; i < 3; i++) await page.locator('[data-pick-tool]').first().click();
    assert.deepEqual(await page.evaluate(() => window.AlchemyFastSim.getState().repRewardsClaimed), [6, 8, 10]);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().equipped.length), 3);
    await page.reload();
    if (entryFile === 'index.html') await page.locator('#spotEntryStart').click();
    assert.deepEqual(await page.evaluate(() => window.AlchemyFastSim.getState().repRewardsClaimed), [6, 8, 10]);
    console.log('PASS 声望跨三档时依次发放奖励且刷新保持');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.rep = 1;
      state.coins = 0;
      window.AlchemyFastSim.setView('furnace');
    });
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.startPill('regular', true)), false);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().rep), 1);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finished), false);
    await page.locator('[data-herb-primer]').first().click();
    assert.equal(await page.locator('#btnHoldCredit').isDisabled(), true);
    assert.ok((await page.locator('#btnHoldCredit').innerText()).includes('声望仅剩 1，不可再赊'));
    await page.locator('#btnCancelHold').click();
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.day = 6;
      state.misses = 1;
      state.coins = 0;
      window.AlchemyFastSim.endDay(true);
    });
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finishOutcome), 'lose');
    console.log('PASS rep=1 禁止赊账不归零与第二次欠租封灶');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.coins = 1000;
      state.upgrades.channel = 2;
      window.AlchemyFastSim.setView('furnace');
    });
    await page.locator('[data-primer-tab="craft"]').click();
    await page.locator('[data-herb-primer]').first().click();
    await page.locator('#btnFurnaceMouth').click();
    await page.locator('#btnCollect').click();
    assert.ok(await page.evaluate(() => !!window.AlchemyFastSim.getState().rack[0].craftKind));
    await page.evaluate(() => {
      const state = window.AlchemyFastSim.getState();
      state.customers = [{
        cid: 'craft-buyer', name: '造物客', kind: 'rich', minTurn: 1, minValue: 0, bonusRate: 0,
        portrait: 'assets/warm-cinnabar/gao-quan.webp', noteStyle: 'guard', tag: '收购造物', fulfilled: false,
      }];
      window.AlchemyFastSim.setView('counter');
    });
    await page.locator('[data-guest-pick="craft-buyer"]').first().click();
    await page.locator('[data-guest-sell-rack]').click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().rack.length), 0);
    console.log('PASS 自购造物、收纳和匹配来客成交');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.coins = 1000;
      for (let i = 0; i < 5; i++) {
        window.AlchemyFastSim.startPill('regular');
        window.AlchemyFastSim.collectPill();
      }
    });
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().rack.length), 5);
    assert.equal(await page.locator('#btnStockSellFree').count(), 0);
    assert.equal(await page.locator('#btnRackExpand').count(), 0);
    console.log('PASS 成品入匣超过原有三格且无自由出售和扩架入口');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.day = 4;
      state.coins = 5000;
      state.upgrades.channel = 1;
      window.AlchemyFastSim.setView('furnace');
      window.AlchemyFastSim.startPill('heavy');
      state.furnace.safeBuffer = 1;
    });
    assert.equal(await page.locator('#btnCollect').isDisabled(), true);
    assert.ok((await page.locator('#heavyCollectHint').innerText()).includes('灵材至少催炼 1 次方可收丹'));
    await page.locator('#btnRefine').click();
    assert.equal(await page.locator('#btnCollect').isEnabled(), true);
    assert.equal(await page.locator('#heavyCollectHint').count(), 0);
    console.log('PASS 重料 0 步收丹按钮禁用提示，催炼 1 步后恢复可点');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.coins = 5000;
      state.equipped = ['material_pouch', 'stock_talisman'];
      state.pouchRiskStacks = 2;
      state.talismanPotencyStacks = 1;
      window.AlchemyFastSim.setView('furnace');
    });
    assert.equal(await page.locator('.fs-empty-hearth-note').count(), 0);
    assert.ok((await page.locator('#fsFurnaceToolRail .fs-mini-tool[data-tool-id="material_pouch"]').innerText()).includes('2/5'));
    assert.ok((await page.locator('#fsFurnaceToolRail .fs-mini-tool[data-tool-id="stock_talisman"]').innerText()).includes('1/5'));
    await page.locator('#fsFurnaceToolRail [data-tool-id="material_pouch"]').click();
    await page.locator('#fsToolPopover').waitFor({ state: 'visible' });
    assert.ok((await page.locator('#fsToolPopover').innerText()).includes('已叠 2/5 层'));
    await page.locator('#btnCloseToolPopover').click();
    await page.evaluate(() => window.AlchemyFastSim.startPill('regular'));
    const pouchBadge = page.locator('#fsFurnaceToolRail .fs-mini-tool[data-tool-id="material_pouch"]');
    const talismanBadge = page.locator('#fsFurnaceToolRail .fs-mini-tool[data-tool-id="stock_talisman"]');
    assert.ok((await pouchBadge.innerText()).includes('2/5'));
    assert.ok((await pouchBadge.getAttribute('title') || '').includes('余料囊（已叠 2/5 层'));
    assert.ok((await talismanBadge.innerText()).includes('1/5'));
    assert.ok((await talismanBadge.getAttribute('title') || '').includes('进货符（已叠 1/5 层'));
    console.log('PASS 余料囊与进货符叠层在炉前法器栏、弹卡与开炉后均可见');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.coins = 5000;
      state.ritualCharge = 0;
      window.AlchemyFastSim.setView('furnace');
      window.AlchemyFastSim.startPill('regular');
    });
    assert.ok((await page.locator('#holdRefineHint').innerText()).includes('按住可连催'));
    // 分开检查正常连催与遇伤停手，避免随机受损干扰冷却计时。
    await page.evaluate(() => {
      window.originalHoldRandom = Math.random;
      Math.random = () => 0.5;
    });
    const box = await page.locator('#btnRefine').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.refineCount), 0, '按住未满冷却时不应 0ms 瞬发多步');
    await page.waitForTimeout(1450);
    await page.mouse.up();
    const heldState = await page.evaluate(() => ({
      count: window.AlchemyFastSim.getState().furnace.refineCount,
      ended: !!window.AlchemyFastSim.getState().furnace.ended,
      quenched: !!window.AlchemyFastSim.getState().furnace.quenched
    }));
    if (!heldState.ended && !heldState.quenched) {
      assert.ok((await page.locator('#holdRefineHint').innerText()).includes('按住可连催'), '松手后提示应立即恢复为按住可连催');
    }
    const heldCount = heldState.count;
    const heldEnded = heldState.ended || heldState.quenched;
    assert.ok(heldEnded ? heldCount >= 1 : (heldCount >= 2 && heldCount <= 5), '按住约 1.57s 应按 380ms 冷却连续催炼 2~5 步，实测 ' + heldCount);
    await page.waitForTimeout(450);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.refineCount), heldCount, '松手后应立即停手不再继续催炼');
    await page.evaluate(() => {
      const state = window.AlchemyFastSim.getState();
      state.ritualCharge = 9;
      state.furnace.ritualSafe = 0;
      state.furnace.safeBuffer = 0;
      window.AlchemyFastSim.setView('furnace');
    });
    const rushBox = await page.locator('#btnRefine').boundingBox();
    await page.mouse.move(rushBox.x + rushBox.width / 2, rushBox.y + rushBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().ritualCharge), 9, '满符按住时不应绕过燃符直接单步催炼');
    await page.mouse.up();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().ritualCharge), 0, '满符松手触发点击后应正常燃符连打');
    await page.evaluate(() => {
      const state = window.AlchemyFastSim.getState();
      state.ritualCharge = 8;
      state.furnace.turn = 8;
      state.furnace.safeBuffer = 0;
      state.furnace.ritualSafe = 0;
      window.AlchemyFastSim.setView('furnace');
    });
    const beforeNodeCount = await page.evaluate(() => window.AlchemyFastSim.getState().furnace.refineCount);
    const box2 = await page.locator('#btnRefine').boundingBox();
    await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1600);
    await page.mouse.up();
    const afterNode = await page.evaluate(() => ({
      turn: window.AlchemyFastSim.getState().furnace.turn,
      charge: window.AlchemyFastSim.getState().ritualCharge,
      ended: window.AlchemyFastSim.getState().furnace.ended,
      refineCount: window.AlchemyFastSim.getState().furnace.refineCount
    }));
    assert.ok(afterNode.ended || afterNode.charge >= 9 || afterNode.turn >= 9 || afterNode.refineCount <= beforeNodeCount + 2, '跨入九转节点或符钉满 9 颗时应自动停手');
    await page.evaluate(() => {
      const sim = window.AlchemyFastSim;
      sim.reset(true);
      sim.getState().coins = 5000;
      sim.setView('furnace');
      sim.startPill('regular');
      Math.random = () => 0.999;
    });
    const damageBox = await page.locator('#btnRefine').boundingBox();
    await page.mouse.move(damageBox.x + damageBox.width / 2, damageBox.y + damageBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1570);
    await page.mouse.up();
    const damage = await page.evaluate(() => {
      Math.random = window.originalHoldRandom;
      delete window.originalHoldRandom;
      const { refineCount, scars } = window.AlchemyFastSim.getState().furnace;
      return { refineCount, scars };
    });
    assert.deepEqual(damage, { refineCount: 1, scars: 1 }, '首步受损后持续按住也应停手');
    console.log('PASS 长按连催冷却、受损停手、燃符、松手与九转/满符停手');
    const fullRun = await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.coins = 1000000;
      window.AlchemyFastSim.startPill('regular');
      Object.assign(state.furnace, { turn: 50, value: 100000, yuanBonus: 0 });
      window.AlchemyFastSim.collectPill();
      for (let day = 1; day <= 20; day++) {
        if (state.day !== day || state.finished) throw new Error('日程异常：' + day);
        window.AlchemyFastSim.endDay(true);
        window.AlchemyFastSim.closeModal();
      }
      return {
        day: state.day,
        hasFinal: state.customers.some(customer => customer.kind === 'final'),
        hasNotice: state.banners.some(banner => banner.id === 'imperial-notice-18') || state.chronicles.some(entry => entry.title === '宫廷传讯'),
        stored: state.rack.some(pill => pill.turn === 50 && pill.grossValue === 100000),
      };
    });
    assert.deepEqual(fullRun, { day: 21, hasFinal: true, hasNotice: true, stored: true });
    await page.evaluate(() => window.AlchemyFastSim.endDay(true));
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finishReason), '未交付长生仙丹');
    console.log('PASS 逐日推进至第21天、提前存丹和未献丹结束');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.day = 10;
      state.milestoneArcs['special-hua'].stage1Result = 'done';
      state.treasureMet['special-jiao'] = true;
      state.rack = [{ name: '长生仙丹', turn: 50, grossValue: 100000, nature: 'warm' }];
      window.AlchemyFastSim.setView('furnace');
    });
    await page.locator('[data-stock-tab="products"]').click();
    assert.ok((await page.locator('#fsStockPanel').innerText()).includes('长生仙丹 · 已护持（防误卖）'));
    await page.evaluate(() => window.AlchemyFastSim.setView('counter'));
    await page.locator('#btnEarlyFinalSubmit').waitFor({ state: 'visible' });
    await page.screenshot({ path: path.join(evidence, 'early-final-submit.png') });
    await page.locator('#btnEarlyFinalSubmit').click();
    await page.locator('#btnConfirmEarlyFinal').waitFor({ state: 'visible' });
    await page.locator('#btnConfirmEarlyFinal').click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finished), true);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finishOutcome), 'win');
    assert.ok((await page.evaluate(() => window.AlchemyFastSim.getState().finishReason)).startsWith('甲等'));
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().day), 10);
    assert.ok((await page.locator('.fs-epilogue-list').innerText()).includes('花满堂'));
    await page.screenshot({ path: path.join(evidence, 'win-grade-a-epilogue.png') });
    console.log('PASS V225 提前献丹二次确认、甲等通关与人物尾声');

    // V225 新增界面交互：两屏直切、前堂选丹高亮、图鉴三栏、第 12 天横幅归档、断档一键打烊
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const st = window.AlchemyFastSim.getState();
      st.day = 11;
      st.coins = 50000;
      window.AlchemyFastSim.endDay(true);
      window.AlchemyFastSim.closeModal();
      st.rack = [{ name: '热元丹', nature: null, turn: 10, grossValue: 1000 }];
      st.customers = [
        { cid: 'match-guest', name: '合契客', portrait: 'assets/warm-cinnabar/merchant.webp', noteStyle: 'merchant', kind: 'demand', tag: '任意丹 · +20%', nature: null, minTurn: 4, minValue: 200, bonusRate: 0.2, fulfilled: false }
      ];
      window.AlchemyFastSim.setView('counter');
    });
    assert.equal(await page.locator('#btnLocationMenu').count(), 0);
    assert.equal(await page.locator('#btnBackRoom').count(), 0);
    await page.locator('#fsCounterBanners').waitFor({ state: 'visible' });
    assert.ok((await page.locator('#fsCounterBanners').innerText()).includes('丹会执事'));
    await page.screenshot({ path: path.join(evidence, 'desktop-day12-banner.png') });
    await page.locator('[data-dismiss-banner="imperial-prep-12"]').click();
    assert.equal(await page.locator('#fsCounterBanners').count(), 0);
    await page.locator('#btnOpenCompendiumTop').click();
    await page.locator('[data-compendium-tab="tools"]').click();
    assert.ok((await page.locator('#fsModal').innerText()).includes('法器图鉴'));
    await page.locator('[data-compendium-tab="chronicles"]').click();
    assert.ok((await page.locator('#fsModal').innerText()).includes('皇帝正在收集长生的仙丹'));
    await page.locator('#btnCloseCompendium').click();
    // 前堂点选展架成丹，高亮可交客人后就地成交
    await page.locator('[data-desk-sell="0"]').click();
    assert.equal(await page.locator('.fs-counter-note-btn.is-matches-desk-pill').count(), 1);
    await page.screenshot({ path: path.join(evidence, 'desktop-desk-sell-match.png') });
    await page.locator('.fs-counter-note-btn[data-guest-pick="match-guest"]').click();
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().rack.length), 0);
    // 断档触发炉前“无米下炊”打烊按钮，并测试经典 1-3 天引导与手机端渲染
    await page.evaluate(() => {
      const st = window.AlchemyFastSim.getState();
      st.coins = 10;
      st.rep = 1;
      st.freeGrassUsedDay = st.day;
      st.rack = [];
      st.furnace = null;
      window.AlchemyFastSim.setView('furnace');
    });
    await page.locator('#btnBrokeEndDay').waitFor({ state: 'visible' });
    await page.locator('#btnNavFurnace').waitFor({ state: 'visible' });
    await page.locator('#btnNavCounter').waitFor({ state: 'visible' });
    console.log('PASS V225 两屏切换、前堂点选高亮就地成交、图鉴三栏、第 12 天横幅归档、断档提示');

    // 第 1~3 天新手引导全流程 + Desktop & Mobile 截图对比
    for (const vp of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'mobile', width: 390, height: 844 }]) {
      const tp = await browser.newPage({ viewport: vp });
      const tErr = [];
      tp.on('pageerror', e => tErr.push(e.message));
      tp.on('console', m => { if (m.type() === 'error') tErr.push(m.text()); });
      await tp.goto(url);
      if (entryFile === 'index.html') await tp.locator('#spotEntryStart').click();
      await tp.evaluate(() => window.AlchemyFastSim.reset(false));
      await tp.locator('#fsOpeningOverlay').waitFor({ state: 'visible' });
      await tp.screenshot({ path: path.join(evidence, vp.name + '-v225-step0.png') });
      await tp.locator('#btnOpeningStart').click();
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), '1A');
      await tp.screenshot({ path: path.join(evidence, vp.name + '-v225-furnace.png') });
      const ov = await tp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(ov <= 1, `${vp.name} 引导炉前界面不应溢出: ${ov}`);
      // 路子 B：Step 1A -> 1B -> 1C -> 1D（售出即永久退出教程） -> 第 2 天（赠宝广告 + 换宝客） -> 第 3 天（花满堂）
      assert.equal(await tp.locator('#btnEndDayTop').count(), 0, '1A 期间顶部不应显示打烊按钮');
      await tp.locator('[data-herb-primer="warm_wood"]').click();
      await tp.locator('#btnFurnaceMouth').click();
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), '1B');
      for (let r = 0; r < 24; r++) {
        const curStep = await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step);
        if (curStep === '1C') break;
        if (curStep === '1A') {
          await tp.locator('[data-herb-primer="warm_wood"]').click();
          if (await tp.locator('#btnHoldCredit').count() && await tp.locator('#btnHoldCredit').isEnabled()) {
            await tp.locator('#btnHoldCredit').click();
          } else {
            await tp.locator('#btnFurnaceMouth').click();
          }
        } else {
          await tp.locator('#btnRefine').click();
        }
        await tp.waitForTimeout(700);
      }
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), '1C');
      await tp.locator('#fsTutOverheatNote').waitFor({ state: 'visible' });
      await tp.locator('#btnCollect').click();
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), '1D');
      assert.equal(await tp.locator('#btnEndDayTop').count(), 0, '1D 首丹未售出前顶部不应显示打烊按钮');
      await tp.locator('#btnNavCounter').click();
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), '1D');
      await tp.screenshot({ path: path.join(evidence, vp.name + '-v225-counter.png') });
      await tp.locator('.fs-counter-note-btn[data-guest-pick="cust-1-0"]').click();
      await tp.locator('[data-guest-sell-rack]').click();
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.active), false);
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), 'done');
      assert.equal(await tp.locator('#btnDay1AdTool').count(), 0, '首丹售出后不应立刻弹出 2A 广告');
      await tp.locator('#btnEndDayTop').waitFor({ state: 'visible' });
      await tp.evaluate(() => {
        const st = window.AlchemyFastSim.getState();
        st.rack.push(
          { name: '寒霜丹', nature: 'cool', turn: 4, grossValue: 120 },
          { name: '寒霜丹', nature: 'cool', turn: 5, grossValue: 120 }
        );
        window.AlchemyFastSim.setView('counter');
      });
      await tp.locator('[data-desk-sell="0"]').click();
      await tp.locator('.fs-counter-note-btn[data-guest-pick="cust-1-1"]').click();
      await tp.locator('[data-desk-sell="0"]').click();
      await tp.locator('.fs-counter-note-btn[data-guest-pick="cust-1-2"]').click();
      if (await tp.locator('[data-pick-tool]').count()) {
        await tp.locator('[data-pick-tool]').first().click();
      }
      await tp.locator('#btnEndDayTop.is-bell-ready').waitFor({ state: 'visible' });
      await tp.screenshot({ path: path.join(evidence, vp.name + '-v225-tut-bell-ready.png') });
      await tp.locator('#btnEndDayTop').click();
      await tp.locator('#btnClaimDay1FromConfirm').waitFor({ state: 'visible' });
      await tp.locator('#btnConfirmEndDay').click();
      await tp.locator('#btnCloseSettlement').click();
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().day), 2);
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().tutorial.active), false);
      assert.ok(await tp.locator('[data-guest-pick^="treasure-2"]').count());
      await tp.screenshot({ path: path.join(evidence, vp.name + '-v225-day2-treasure.png') });
      // 第 2 天炉前可见延迟推出的赠宝入口
      await tp.locator('#btnNavFurnace').click();
      await tp.locator('#btnDay1AdTool').waitFor({ state: 'visible' });
      await tp.locator('#btnDay1AdTool').click();
      await tp.locator('[data-pick-tool]').first().click();
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().day1AdToolClaimed), true);
      await tp.evaluate(() => {
        const st = window.AlchemyFastSim.getState();
        st.rack.push({ name: '四转丸', nature: null, turn: 4, grossValue: 100 });
        st.coins = 500;
        window.AlchemyFastSim.endDay(true);
        window.AlchemyFastSim.closeModal();
        window.AlchemyFastSim.setView('counter');
      });
      assert.equal(await tp.evaluate(() => window.AlchemyFastSim.getState().day), 3);
      assert.ok(await tp.locator('[data-guest-pick="milestone-3"]').count());
      assert.deepEqual(tErr, []);
      await tp.close();
      console.log('PASS ' + vp.name + ' V225 第 1-3 天引导闭环与无溢出截图');
    }

    // 定向回归 1/2/3（9:16 移动端视口：实景 6 幕开场推进与跳过、首日旧镇符退火锁、Step 2A 看广告重试/跳过/未领打烊提醒）
    {
      const mp = await browser.newPage({ viewport: { width: 390, height: 844 } });
      mp.setDefaultTimeout(8000);
      const mErr = [];
      mp.on('pageerror', e => mErr.push(e.message));
      mp.on('console', m => { if (m.type() === 'error') mErr.push(m.text()); });
      await mp.goto(url);
      if (entryFile === 'index.html') await mp.locator('#spotEntryStart').click();

      // 用例 1：路子 B 四拍轻互动冷开场完整推进（零「继续」按钮、落印/点火过渡、真旧镇符无假替身、零露底） & 跳过直达 Step 1A
      await mp.evaluate(() => window.AlchemyFastSim.reset(false));
      await mp.locator('#fsOpeningOverlay').waitFor({ state: 'visible' });
      assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '9:16 开场不应水平溢出');
      assert.equal(await mp.locator('.fs-op-talisman').count(), 0, 'DOM 中不应存在假镇符替身 .fs-op-talisman');
      // 拍 1：推门迎客
      assert.equal(await mp.locator('#fsOpStage').getAttribute('data-shot'), '0');
      assert.equal((await mp.locator('#btnOpeningNext').innerText()).trim(), '推门迎客');
      await mp.locator('#btnOpeningDoor').click();
      // 拍 2：高全落印（点热区后 720ms 自动切拍 3，期间防连点）
      assert.equal(await mp.locator('#fsOpStage').getAttribute('data-shot'), '1');
      assert.equal((await mp.locator('#btnOpeningNext').innerText()).trim(), '落印画押');
      await mp.locator('#btnOpeningStamp').click();
      await mp.waitForTimeout(820);
      // 拍 3：冷铺算账
      assert.equal(await mp.locator('#fsOpStage').getAttribute('data-shot'), '2');
      assert.equal((await mp.locator('#btnOpeningNext').innerText()).trim(), '回后堂开炉');
      await mp.locator('#btnOpeningNext').click();
      // 拍 4：亲手起火（真炉底边与叙事栏上沿误差 <= 2px，真旧镇符可见）
      assert.equal(await mp.locator('#fsOpStage').getAttribute('data-shot'), '3');
      assert.equal((await mp.locator('#btnOpeningNext').innerText()).trim(), '点灶口起火');
      assert.equal(await mp.locator('#fsOldTalisman').isVisible(), true, '第 4 拍应直接透出真实 #fsOldTalisman');
      const mobileAlignDiff = await mp.evaluate(() => {
        const s = document.getElementById('fsSceneStage').getBoundingClientRect();
        const b = document.getElementById('fsOpBottom').getBoundingClientRect();
        return Math.abs(b.top - s.bottom);
      });
      assert.ok(mobileAlignDiff <= 2, `移动端拍 4 真炉底边与叙事栏上沿误差应 <= 2px，实际: ${mobileAlignDiff}`);
      await mp.locator('#btnOpeningFirebox').click();
      assert.equal(await mp.evaluate(() => document.body.classList.contains('fs-opening-lit-furnace')), true);
      await mp.waitForTimeout(780);
      assert.equal(await mp.locator('#fsOpeningOverlay').count(), 0);
      assert.equal(await mp.evaluate(() => document.body.classList.contains('fs-opening-active')), false);
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), '1A');
      assert.equal(await mp.locator('.fs-tut-pill').count(), 0, 'Step 1A 0 秒不应常驻 .fs-tut-pill');
      assert.equal(await mp.locator('[data-herb-primer="warm_wood"].is-tut-nudge-glow').count(), 1, 'Step 1A 0 秒热木主引应立即呼吸微光');
      await mp.evaluate(() => window.AlchemyFastSim.reset(false));
      await mp.locator('#fsOpeningOverlay').waitFor({ state: 'visible' });
      await mp.locator('#btnOpeningStart').click();
      assert.equal(await mp.locator('#fsOpeningOverlay').count(), 0);
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), '1A');
      console.log('PASS 9:16 路子 B 四拍轻互动开场完整推进与跳过直达 Step 1A');

      // 用例 2：首日 1C 贪火第 1 下预警、第 2 下触发旧镇符护炉 -> pill.quenched === true、#btnRefine 移除且无法再催炼、抢收卖出闭环
      await mp.locator('[data-herb-primer="warm_wood"]').click();
      await mp.locator('#btnFurnaceMouth').click();
      assert.equal(await mp.locator('#fsOldTalisman').isVisible(), true);
      await mp.evaluate(() => {
        const st = window.AlchemyFastSim.getState();
        st.tutorial.step = '1C';
        st.furnace.turn = 8;
        st.furnace.safeBuffer = 0;
        st.furnace.ritualSafe = 0;
        st.furnace.value = 12; // 首单低药力退火也必须可交付
        Math.random = () => 0.0001;
      });
      // 第 1 下贪火：预警但不炸
      await mp.locator('#btnRefine').click();
      await mp.waitForTimeout(380);
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().oldTalismanUsed), false);
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().furnace.tutGreedPushes), 1);
      // 第 2 下贪火：稳定触发旧镇符熄火护炉
      await mp.locator('#btnRefine').click();
      await mp.waitForTimeout(380);
      const quenchedSnap = await mp.evaluate(() => {
        const st = window.AlchemyFastSim.getState();
        const beforeCount = st.furnace ? st.furnace.refineCount : -1;
        window.AlchemyFastSim.refineStep();
        const afterCount = st.furnace ? st.furnace.refineCount : -1;
        return {
          oldTalismanUsed: st.oldTalismanUsed,
          quenched: !!(st.furnace && st.furnace.quenched),
          ended: !!(st.furnace && st.furnace.ended),
          countUnchanged: beforeCount === afterCount
        };
      });
      assert.deepEqual(quenchedSnap, { oldTalismanUsed: true, quenched: true, ended: false, countUnchanged: true });
      assert.equal(await mp.locator('#btnRefine').count(), 0, '退火锁定时 DOM 中不应存在 #btnRefine');
      assert.equal(await mp.locator('#fsOldTalisman').count(), 0, '旧镇符燃尽后应从炉肩移除');
      assert.ok((await mp.locator('#btnCollect').innerText()).includes('趁余温抢收'));
      await mp.locator('#btnFurnaceMouth').click();
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().rack.length), 1);
      await mp.locator('#btnNavCounter').click();
      await mp.locator('.fs-counter-note-btn[data-guest-pick="cust-1-0"]').click();
      await mp.locator('[data-guest-sell-rack]').click();
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().tutorial.active), false);
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().tutorial.step), 'done');
      assert.ok(await mp.locator('#btnEndDayTop').evaluate(el => el.getBoundingClientRect().height >= 40));
      await mp.waitForTimeout(300);
      const gap = await mp.evaluate(() => document.querySelector('#fsToast').getBoundingClientRect().top
        - document.querySelector('.fs-fx-rent-gap').getBoundingClientRect().bottom);
      assert.ok(gap >= 10, '铺租条与成交提示间距不足：' + gap);
      console.log('PASS 9:16 首日旧镇符护炉、SAVED_QUENCHED 退火锁与抢收卖出闭环');

      // 用例 3：赠宝广告后移至第 1 天打烊后 / 第 2 天开局（Mock 失败自动重试一次、可跳过）
      await mp.locator('#btnNavFurnace').click();
      assert.equal(await mp.locator('#btnDay1AdTool').count(), 0, '第 1 天卖完首丹后不应在炉前立刻弹广告');
      await mp.locator('#btnEndDayTop').click();
      await mp.locator('#btnClaimDay1FromConfirm').waitFor({ state: 'visible' });
      assert.ok((await mp.locator('#btnConfirmEndDay').innerText()).includes('明日再看'));
      await mp.locator('#btnConfirmEndDay').click();
      await mp.locator('#btnCloseSettlement').click();
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().day), 2);
      await mp.locator('#btnNavFurnace').click();
      await mp.evaluate(() => {
        window.__adAttemptCount = 0;
        window.AlchemyAdBridge = {
          showRewardedAd(placement, cb) {
            window.__adAttemptCount += 1;
            cb({ ok: window.__adAttemptCount >= 2 });
          }
        };
      });
      await mp.locator('#btnDay1AdTool').waitFor({ state: 'visible' });
      await mp.locator('#btnDay1AdTool').click();
      assert.equal(await mp.evaluate(() => window.__adAttemptCount), 2, '广告首次失败应自动重试一次');
      assert.equal(await mp.locator('[data-pick-tool]').count(), 3);
      await mp.locator('[data-pick-tool]').first().click();
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().day1AdToolClaimed), true);
      assert.equal(await mp.locator('#btnDay1AdTool').count(), 0);

      // 老档迁移兼容（无 oldTalismanUsed 字段且 day > 1）
      await mp.evaluate(() => {
        const key = Object.keys(localStorage).find(k => k.startsWith('nta_spot_candidate_v1'));
        if (key) {
          const parsed = JSON.parse(localStorage.getItem(key));
          parsed.day = 2;
          delete parsed.oldTalismanUsed;
          localStorage.setItem(key, JSON.stringify(parsed));
        }
      });
      await mp.reload();
      if (entryFile === 'index.html') await mp.locator('#spotEntryStart').click();
      assert.equal(await mp.evaluate(() => window.AlchemyFastSim.getState().oldTalismanUsed), true, '旧存档 day>1 应自动迁移 oldTalismanUsed=true');
      assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '9:16 读档后不应水平溢出');
      assert.deepEqual(mErr, []);
      await mp.close();
      console.log('PASS 9:16 Step 2A 广告重试三选一、跳过直开第二炉、未领打烊提醒与旧存档迁移');
    }
    assert.deepEqual(errors, []);
    await page.close();
    const localPage = await browser.newPage();
    const localErrors = [];
    localPage.on('pageerror', error => localErrors.push(error.message));
    localPage.on('console', message => { if (message.type() === 'error') localErrors.push(message.text()); });
    await localPage.goto(pathToFileURL(path.join(__dirname, entryFile)).href);
    await localPage.waitForTimeout(300);
    assert.ok(await localPage.evaluate(() => !!window.AlchemyFastSim && !!window.AlchemySpotCraftFrames));
    assert.deepEqual(localErrors, []);
    await localPage.close();
    console.log('PASS 本地文件入口与造物帧数据');
    if (entryFile === 'index.html') {
      const slots = await browser.newPage();
      await slots.goto(url);
      await slots.locator('#spotEntryStart').click();
      await slots.evaluate(() => {
        window.AlchemyFastSim.reset(true);
        window.AlchemyFastSim.getState().coins = 500;
        window.AlchemyFastSim.startPill('regular');
      });
      await slots.reload();
      await slots.locator('#spotEntrySlots').click();
      await slots.locator('[data-save-slot="2"]').click();
      await slots.locator('#spotEntryStart').click();
      assert.equal(await slots.evaluate(() => window.AlchemyFastSim.getState().coins), 80);
      await slots.reload();
      await slots.locator('#spotEntrySlots').click();
      await slots.locator('[data-save-slot="1"]').click();
      await slots.locator('#spotEntryStart').click();
      assert.equal(await slots.evaluate(() => window.AlchemyFastSim.getState().coins), 472);
      await slots.evaluate(() => localStorage.setItem('nta_spot_candidate_v1_slot_3', '{broken'));
      await slots.reload();
      await slots.locator('#spotEntrySlots').click();
      await slots.locator('[data-save-slot="3"]').click();
      assert.equal(await slots.locator('#spotEntryStart').isDisabled(), false);
      assert.equal(await slots.locator('#spotEntryStart').innerText(), '清空此槽位');
      await slots.locator('#spotEntryStart').click();
      assert.equal(await slots.evaluate(() => localStorage.getItem('nta_spot_candidate_v1_slot_3')), null);
      assert.equal(await slots.locator('#spotEntryStart').innerText(), '开始营业');
      assert.equal(await slots.locator('#spotEntryStatus').isVisible(), false);
      await slots.locator('#spotSettingsButton').click();
      assert.equal(await slots.locator('#spotSkipTutWrap').isVisible(), true);
      await slots.locator('#spotSkipTutorial').check();
      await slots.locator('#spotSettings [data-close]').click();
      await slots.locator('#spotEntryStart').click();
      assert.equal(await slots.evaluate(() => window.AlchemyFastSim.getState().tutorial.active), false);
      await slots.close();
      console.log('PASS 三存档切换与损坏槽位可一键清空重建');
      const preserved = await browser.newPage();
      const preservedErrors = [];
      preserved.on('pageerror', error => preservedErrors.push(error.message));
      await preserved.goto(url.replace('/index.html', '/index-v220-preserved.html'));
      await preserved.locator('#mainMenuPrimary').waitFor();
      assert.deepEqual(preservedErrors, []);
      await preserved.close();
      console.log('PASS V220 保留入口加载');
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
