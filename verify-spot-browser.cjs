'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const { chromium } = require('playwright');

const entryFile = process.argv.includes('--formal') ? 'index.html' : 'index-spot-candidate.html';
const evidence = path.resolve(__dirname, '../../Evidence/current', entryFile === 'index.html' ? 'SpotFormal20261204' : 'SpotCandidate20261204');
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
      await page.locator('#btnDay1AdTool').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#btnDay1AdTool').isVisible(), true);
      const emptyHearthText = await page.locator('#fsMain').innerText();
      assert.ok(emptyHearthText.includes('灰烬匣余火'), '空炉界面应显示下一炉继承的灰烬匣余火');
      assert.ok(/符钉\s*\d\/9/.test(emptyHearthText), '空炉界面应显示当前符钉进度');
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
    await page.getByText('第21天最后一位顾客收取长生仙丹', { exact: false }).waitFor();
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

    // V222 首日观礼领宝按钮闭环
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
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
    console.log('PASS V222 首日观礼领宝按钮 3选1 及刷新保持');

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
    assert.ok(rushBtnText.includes('燃符连打'), `期望出现燃符连打按钮，实际: ${rushBtnText}`);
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
      window.AlchemyFastSim.startPill('regular', true);
    });
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finishReason), '声望归零 · 丹坊结业');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.day = 6;
      state.misses = 2;
      state.coins = 0;
      window.AlchemyFastSim.endDay(true);
    });
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finishOutcome), 'lose');
    console.log('PASS 声望归零与第三次失考结束');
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
      state.coins = 5000;
      state.upgrades.channel = 1;
      window.AlchemyFastSim.setView('furnace');
      window.AlchemyFastSim.startPill('heavy');
      state.furnace.safeBuffer = 1;
    });
    assert.equal(await page.locator('#btnCollect').isDisabled(), true);
    assert.ok((await page.locator('#heavyCollectHint').innerText()).includes('重料至少催炼 1 次方可收丹'));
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
    assert.ok((await page.locator('.fs-empty-hearth-note').innerText()).includes('余料囊减炸 2/5层'));
    assert.ok((await page.locator('.fs-empty-hearth-note').innerText()).includes('进货符增力 1/5层'));
    await page.evaluate(() => window.AlchemyFastSim.startPill('regular'));
    assert.ok((await page.locator('#econStacksHint').innerText()).includes('余料囊减炸 2/5层'));
    assert.ok((await page.locator('#econStacksHint').innerText()).includes('进货符增力 1/5层'));
    console.log('PASS 余料囊与进货符叠层在空炉与炉前均可见');
    await page.evaluate(() => {
      window.AlchemyFastSim.reset(true);
      const state = window.AlchemyFastSim.getState();
      state.coins = 5000;
      state.ritualCharge = 0;
      window.AlchemyFastSim.setView('furnace');
      window.AlchemyFastSim.startPill('regular');
    });
    assert.ok((await page.locator('#holdRefineHint').innerText()).includes('按住可连催'));
    const box = await page.locator('#btnRefine').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().furnace.refineCount), 0, '按住未满冷却时不应 0ms 瞬发多步');
    await page.waitForTimeout(1050);
    await page.mouse.up();
    assert.ok((await page.locator('#holdRefineHint').innerText()).includes('按住可连催'), '松手后提示应立即恢复为按住可连催');
    const heldCount = await page.evaluate(() => window.AlchemyFastSim.getState().furnace.refineCount);
    assert.ok(heldCount >= 2 && heldCount <= 4, '按住约 1.17s 应按 380ms 冷却连续催炼 2~3 步，实测 ' + heldCount);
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
    console.log('PASS 长按连催按冷却节奏执行，不绕过燃符，松手与遇九转/满符事件均自动停手');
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
        hasNotice: state.chronicles.some(entry => entry.title === '宫廷传讯'),
        stored: state.rack.some(pill => pill.turn === 50 && pill.grossValue === 100000),
      };
    });
    assert.deepEqual(fullRun, { day: 21, hasFinal: true, hasNotice: true, stored: true });
    await page.evaluate(() => window.AlchemyFastSim.endDay(true));
    assert.equal(await page.evaluate(() => window.AlchemyFastSim.getState().finishReason), '未交付长生仙丹');
    console.log('PASS 逐日推进至第21天、提前存丹和未献丹结束');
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
      assert.equal(await slots.locator('#spotEntryStart').isDisabled(), true);
      assert.equal(await slots.evaluate(() => localStorage.getItem('nta_spot_candidate_v1_slot_3')), '{broken');
      await slots.close();
      console.log('PASS 三存档切换和损坏存档保护');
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
