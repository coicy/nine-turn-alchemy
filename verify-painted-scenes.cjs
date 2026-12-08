const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname);

async function openEntry(browser, base, file, viewport) {
  const page = await browser.newPage({viewport});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL(file, base).href, {waitUntil: 'domcontentloaded'});
  await page.locator('#mainMenuPrimary').waitFor({state: 'visible'});
  await page.locator('#mainMenuPrimary').click();
  await page.waitForFunction(() => document.body.dataset.screen === 'playing');
  await page.locator('#gameDialogue').waitFor({state: 'visible'});
  await page.locator('#dialogueLeave').click();
  await page.locator('#dialogueConfirmSkip').click();
  await page.waitForFunction(() => !window.AlchemyOpening?.active);
  if (!await page.evaluate(() => AlchemyGame.snapshot().commission)) {
    await page.locator('#counterLetter [data-order]').click();
  }
  await page.waitForTimeout(250);
  return {page, errors};
}

async function stageSnapshot(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('pillStage');
    const front = document.querySelector('.scene-front-mask');
    return {
      sceneImage: stage?.dataset.sceneImage || '',
      lidState: stage?.dataset.lidState || '',
      cameraCropped: stage?.dataset.cameraCropped || '',
      frontImage: getComputedStyle(front).backgroundImage,
      view: window.AlchemyViewState?.snapshot?.(),
      canvas: document.getElementById('alchemyScene')?.getBoundingClientRect().toJSON(),
      documentWidth: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    };
  });
}

async function enterFurnace(page) {
  await page.locator('.furnace-resume').waitFor({state: 'visible'});
  await page.locator('.furnace-resume').click();
  await page.waitForFunction(() => window.AlchemyViewState?.snapshot?.().workMode === 'furnace');
  await page.waitForTimeout(250);
}

async function verifyEntry(browser, base, file, expectedPrefix, outputDir, name) {
  const result = await openEntry(browser, base, file, {width: 1440, height: 900});
  const {page, errors} = result;
  try {
    const room = await stageSnapshot(page);
    assert.equal(room.sceneImage, `${expectedPrefix}room-desktop-closed.webp`);
    assert.match(room.frontImage, new RegExp(`${expectedPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}room-desktop-front\\.webp`));
    assert.equal(room.cameraCropped, 'false');
    assert.equal(room.view.workMode, 'room');
    await page.screenshot({path: path.join(outputDir, `${name}-room.png`), fullPage: false});

    await page.locator('.world-location-toggle').click();
    await page.locator('#worldLocationMenu [data-view="orders"]').click();
    await page.waitForFunction(() => window.AlchemyViewState?.snapshot?.().location === 'orders');
    assert.equal(await page.locator('.counter-board').isVisible(), true);
    assert.equal(await page.locator('.visitor-portrait').isVisible(), true);
    await page.screenshot({path: path.join(outputDir, `${name}-counter.png`), fullPage: false});

    await page.locator('.world-location-toggle').click();
    await page.locator('#worldLocationMenu [data-view="work"]').click();
    await page.waitForFunction(() => window.AlchemyViewState?.snapshot?.().location === 'work');
    await enterFurnace(page);
    const furnace = await stageSnapshot(page);
    assert.equal(furnace.sceneImage, `${expectedPrefix}furnace-desktop-closed.webp`);
    assert.equal(furnace.lidState, 'closed');
    assert.match(furnace.frontImage, new RegExp(`${expectedPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}furnace-desktop-front\\.webp`));
    assert.equal(furnace.cameraCropped, 'false');
    assert.equal(furnace.view.workMode, 'furnace');
    await page.screenshot({path: path.join(outputDir, `${name}-furnace.png`), fullPage: false});

    const anchors = await page.evaluate(() => {
      const canvas = document.getElementById('alchemyScene').getBoundingClientRect();
      const mouth = window.AlchemyWorldLayout.mouth;
      const fire = window.AlchemyWorldLayout.firebox;
      return {canvas, mouth, fire};
    });
    assert.ok(Number.isFinite(anchors.mouth.x) && Number.isFinite(anchors.mouth.y));
    assert.ok(Number.isFinite(anchors.fire.x) && Number.isFinite(anchors.fire.y));
    assert.ok(anchors.mouth.w > 0 && anchors.mouth.h > 0);
    assert.ok(anchors.fire.w > 0 && anchors.fire.h > 0);

    const slot = page.locator('.herb-slot[aria-disabled="false"]').first();
    await slot.waitFor({state: 'visible'});
    await slot.focus();
    await slot.press('Enter');
    await page.waitForFunction(() => window.AlchemyScene2D?.held === 'herbs');
    await page.locator('#alchemyScene').focus();
    await page.locator('#alchemyScene').press('Enter');
    await page.waitForFunction(() => window.AlchemyGame?.snapshot?.().pillEnded === false);
    await page.waitForTimeout(300);
    const live = await stageSnapshot(page);
    assert.equal(live.lidState, 'open');
    assert.equal(live.sceneImage, `${expectedPrefix}furnace-desktop-open.webp`);
    await page.screenshot({path: path.join(outputDir, `${name}-furnace-live.png`), fullPage: false});
    assert.deepEqual(errors, []);
    return {room, furnace, live, errors};
  } finally {
    await page.close();
  }
}

async function verifyMobile(browser, base, outputDir) {
  const {page, errors} = await openEntry(browser, base, 'index-warm-cinnabar.html', {width: 640, height: 860});
  try {
    const room = await stageSnapshot(page);
    assert.equal(room.sceneImage, 'assets/scene-entry/warm-cinnabar/room-mobile-closed.webp');
    assert.match(room.frontImage, /assets\/scene-entry\/warm-cinnabar\/room-mobile-front\.webp/);
    assert.equal(room.cameraCropped, 'false');
    assert.ok(room.documentWidth[0] <= room.documentWidth[1] + 2);
    await enterFurnace(page);
    const furnace = await stageSnapshot(page);
    assert.match(furnace.sceneImage, /^assets\/scene-entry\/warm-cinnabar\/furnace-mobile-(closed|open)\.webp$/);
    assert.equal(furnace.lidState, 'closed');
    assert.match(furnace.frontImage, /assets\/scene-entry\/warm-cinnabar\/furnace-mobile-front\.webp/);
    assert.equal(furnace.cameraCropped, 'false');
    assert.ok(furnace.documentWidth[0] <= furnace.documentWidth[1] + 2);
    await page.screenshot({path: path.join(outputDir, 'warm-mobile-furnace.png'), fullPage: false});
    assert.deepEqual(errors, []);
    return {room, furnace, errors};
  } finally {
    await page.close();
  }
}

(async () => {
  const outputDir = process.env.DANFANG_SCENE_EVIDENCE || path.resolve(__dirname, '../../Evidence/PlaytestRemediation20261203/painted-scenes');
  fs.mkdirSync(outputDir, {recursive: true});
  const base = pathToFileURL(root + path.sep);
  let browser;
  try {
    const localHeadless = path.join(os.homedir(),'AppData','Local','ms-playwright',path.basename(path.dirname(path.dirname(chromium.executablePath()))).replace('chromium-','chromium_headless_shell-'),'chrome-headless-shell-win64','chrome-headless-shell.exe');
    const executablePath = process.env.CODEX_HEADLESS_CHROMIUM || (fs.existsSync(localHeadless)?localHeadless:undefined);
    browser = await chromium.launch({headless: true, ...(executablePath ? {executablePath} : {})});
    await verifyEntry(browser, base, 'index.html', 'assets/scene-entry/warm-cinnabar/', outputDir, 'official');
    await verifyEntry(browser, base, 'index-warm-cinnabar.html', 'assets/scene-entry/warm-cinnabar/', outputDir, 'compat');
    await verifyMobile(browser, base, outputDir);
    console.log('PASS formal original assets, warm-cinnabar desktop room/furnace, interaction anchors, live lid state and 640px layout');
  } finally {
    await browser?.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
