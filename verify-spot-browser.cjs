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
    browser = await chromium.launch({ channel: 'msedge', headless: true });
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
    await page.screenshot({ path: path.join(evidence, 'final-delivery.png') });
    assert.deepEqual(errors, []);
    console.log('PASS 第18天告知、第21天同丹双门槛与交付');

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
