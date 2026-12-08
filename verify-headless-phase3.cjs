const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = __dirname;
const bundledHeadless = 'C:/Users/23214/AppData/Local/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe';
const executablePath = process.env.CODEX_HEADLESS_CHROMIUM || (fs.existsSync(bundledHeadless) ? bundledHeadless : null);
const launchOptions = executablePath
  ? { executablePath, headless: true, args: ['--no-sandbox', '--disable-gpu'] }
  : { channel: 'msedge', headless: true };
const evidenceDir = path.resolve(root, '../../Evidence/current/BurstBuildPolish20261129');

(async () => {
  let browser;
  try {
    browser = await chromium.launch(launchOptions);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.evaluate(() => document.querySelector('#startButton')?.click());
    await page.waitForFunction(() => window.AlchemyGame?.snapshot()?.started, null, { timeout: 5000 });
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('alchemy-slot-v2-1'));
      saved.data.campaign.economy.coins = 5000;
      saved.data.campaign.economy.tools = ['ward', 'stone', 'lucky', 'seal', 'chain', 'risk_ruler'];
      saved.data.campaign.economy.equipped = ['ward', 'stone', 'lucky', 'seal', 'chain', 'risk_ruler'];
      localStorage.setItem('alchemy-slot-v2-1', JSON.stringify(saved));
    });
    await page.reload();
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('#startButton')?.click());
    await page.waitForTimeout(220);
    await page.evaluate(() => document.querySelector('#dialogueLeave')?.click());
    await page.waitForTimeout(80);
    await page.evaluate(() => document.querySelector('#dialogueConfirmSkip')?.click());
    await page.waitForTimeout(180);
    await page.evaluate(() => {
      window.AlchemyGame.load();
      window.AlchemyViewState.navigate('work', { workMode: 'furnace', internal: true });
      window.dispatchEvent(new Event('alchemy:opening-finished'));
    });
    await page.waitForTimeout(250);
    fs.mkdirSync(evidenceDir, { recursive: true });
    await page.screenshot({ path: path.join(evidenceDir, 'headless-furnace.png'), fullPage: false });

    const result = await page.evaluate(async () => {
      const stage = document.getElementById('pillStage');
      const counterReceipt = document.getElementById('counterReceipt');
      if (counterReceipt) counterReceipt.hidden = false;
      window.dispatchEvent(new CustomEvent('alchemy:refine-result', { detail: { outcome: 'success', deltaGross: 120, toolTriggers: [{ toolId: 'ward', shortLabel: '降险 -10%', tone: 'good' }] } }));
      window.dispatchEvent(new CustomEvent('alchemy:inventory-action', { detail: { kind: 'sell', value: 42 } }));
      await new Promise(resolve => setTimeout(resolve, 25));
      return {
        started: window.AlchemyGame.snapshot().started,
        view: window.AlchemyViewState.snapshot(),
        equippedStrip: !!document.querySelector('.furnace-equipped-strip'),
        equippedCards: document.querySelectorAll('.furnace-equipped-tool').length,
        yuanStrip: !!document.querySelector('.furnace-yuan-strip'),
        multBadges: !!document.querySelector('.furnace-mult-badges'),
        activeBanner: !!document.querySelector('.furnace-active-banner'),
        equipSlots: window.AlchemyEconomy.EQUIP_SLOTS,
        hitRow: document.querySelector('#refineOdds [data-outcome="success"]')?.dataset.hit === 'true',
        seal: !!document.querySelector('.receipt-red-seal'),
        stagePresent: !!stage,
      };
    });
    await page.screenshot({ path: path.join(evidenceDir, 'headless-feedback.png'), fullPage: false });

    assert.equal(result.started, true);
    assert.equal(result.view.current, 'work');
    assert.equal(result.equippedStrip, true);
    assert.equal(result.equippedCards, 6);
    assert.equal(result.yuanStrip, true);
    assert.equal(result.multBadges, true);
    assert.equal(result.activeBanner, true);
    assert.equal(result.equipSlots, 6);
    assert.equal(result.hitRow, true);
    assert.equal(result.seal, true);
    assert.equal(result.stagePresent, true);
    assert.deepEqual(errors, []);
    console.log('PASS headless Phase 3 smoke:', JSON.stringify(result));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
  }
})();
