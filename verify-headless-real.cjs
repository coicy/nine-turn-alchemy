const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = __dirname;
const bundledHeadless = 'C:/Users/23214/AppData/Local/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe';
const executablePath = process.env.CODEX_HEADLESS_CHROMIUM || (fs.existsSync(bundledHeadless) ? bundledHeadless : null);
const launchOptions = executablePath ? { executablePath, headless: true, args: ['--no-sandbox', '--disable-gpu'] } : { channel: 'msedge', headless: true };
const evidenceDir = process.env.NTA_REAL_EVIDENCE_DIR || path.resolve(root, '../../Evidence/current/BurstBuildPolish20261129');

async function acceptOpeningOrder(page) {
  if (!await page.evaluate(() => AlchemyGame.snapshot().commission)) {
    await page.locator('#counterLetter [data-order]').click();
  }
}

async function setRoll(page, explosion, outcome) {
  await page.evaluate(([explosion, outcome]) => {
    const rolls = [explosion, outcome];
    Math.random = () => rolls.shift() ?? 0.99;
  }, [explosion, outcome]);
}

async function waitForResult(page, timeout = 3000) {
  return page.evaluate(timeout => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for real refine result')), timeout);
    const handler = event => { clearTimeout(timer); window.removeEventListener('alchemy:refine-result', handler); resolve({ detail: event.detail || {}, elapsed: performance.now() - window.__headlessClickStart }); };
    window.addEventListener('alchemy:refine-result', handler);
  }), timeout);
}

async function clickFirebox(page) {
  const point = await page.evaluate(() => {
    const canvas = document.getElementById('alchemyScene');
    const rect = canvas.getBoundingClientRect();
    const box = window.AlchemyScene2D.firebox;
    return { x: rect.left + (box.x + box.w / 2) * rect.width / canvas.width, y: rect.top + (box.y + box.h / 2) * rect.height / canvas.height };
  });
  const result = waitForResult(page);
  await page.mouse.click(point.x, point.y);
  const eventResult = await result;
  const delay = await page.evaluate(() => window.AlchemyScene2D.lastDelay);
  return { ...eventResult, delay };
}

async function clickObject(page, name) {
  const point = await page.evaluate(name => {
    const canvas = document.getElementById('alchemyScene');
    const rect = canvas.getBoundingClientRect();
    const object = window.AlchemyScene2D.objects[name];
    return { x: rect.left + (object.x + object.w / 2) * rect.width / canvas.width, y: rect.top + (object.y + object.h / 2) * rect.height / canvas.height };
  }, name);
  await page.mouse.click(point.x, point.y);
}

async function photo(page, name) {
  await page.screenshot({path: path.join(evidenceDir, 'v2-' + name + '.png'), timeout: 5000});
}

async function verifyExplosion(browser, errors) {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);
    await page.locator('#mainMenuPrimary').click();
    await page.locator('#dialogueLeave').click();
    await page.locator('#dialogueConfirmSkip').click();
    await acceptOpeningOrder(page);
    await page.locator('.furnace-resume').click();
    await page.locator('.herb-slot[aria-disabled="false"]').first().click();
    const mouth = await page.evaluate(()=>{
      const canvas=document.querySelector('#alchemyScene'), rect=canvas.getBoundingClientRect(), box=AlchemyScene2D.mouth;
      return [rect.left+(box.x+box.w/2)*rect.width/canvas.width,rect.top+(box.y+box.h/2)*rect.height/canvas.height];
    });
    await page.mouse.click(...mouth);
    await page.waitForFunction(()=>!AlchemyGame.snapshot().pillEnded);
    await setRoll(page,.99,.01);
    await clickFirebox(page);
    await setRoll(page,0,.5);
    const result=await clickFirebox(page);
    await page.waitForTimeout(650);
    const report=await page.evaluate(()=>({ended:AlchemyGame.snapshot().pillEnded,smoke:document.querySelector('#refinePerformance').dataset.afterglow,audio:AlchemyFeedback.lastAudio.kind}));
    await photo(page,'desktop-explode');
    await page.waitForFunction(()=>!document.querySelector('#refinePerformance').dataset.afterglow,{},{timeout:2500});
    return {...report,outcome:result.detail.outcome,protected:result.detail.protectedByTool};
  } finally { await page.close(); }
}

async function layoutCheck(page) {
  return page.evaluate(() => {
    const bounds = selector => document.querySelector(selector)?.getBoundingClientRect().toJSON();
    const overlap = (a, b) => !!a?.width && !!b?.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const floater = bounds('.anchor-floater'), judgment = bounds('.furnace-judgment');
    const strip = bounds('.furnace-equipped-strip'), banner = bounds('.furnace-active-banner'), odds = bounds('#refineOddsProtection');
    const clipping = [...document.querySelectorAll('.furnace-equipped-tool small,.furnace-equipped-tool em,.furnace-active-banner,.furnace-yuan-strip')]
      .filter(node => node.getClientRects().length && node.scrollWidth > node.clientWidth + 1).map(node => node.textContent);
    return {width:innerWidth,height:innerHeight,judgmentBottom:judgment.bottom, floaterVisible:!!floater?.width,
      overlap: {preview:overlap(floater,bounds('.success-value-preview')), goal:overlap(floater,bounds('.furnace-goal-strip')), banner:overlap(strip,banner), protection:overlap(strip,odds), firebox:overlap(judgment,bounds('.furnace-fire')), pill:overlap(judgment,bounds('.furnace-pill')), badges:overlap(bounds('.furnace-mult-badges'),bounds('.success-value-preview'))},
      rightEdges: [strip,rightBanner(banner),bounds('.furnace-yuan-strip'),...Array.from(document.querySelectorAll('.furnace-equipped-tool'),node=>node.getBoundingClientRect())].filter(Boolean).map(box=>box.right),
      clipping};
    function rightBanner(box){return box?.width?box:null;}
  });
}

(async () => {
  let browser;
  try {
    browser = await chromium.launch(launchOptions);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => document.addEventListener('pointerdown', event => {
      if (event.isTrusted) window.__headlessClickStart = event.timeStamp;
    }, true));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.locator('#mainMenuPrimary').click();
    await page.waitForFunction(() => window.AlchemyGame?.snapshot()?.started, null, { timeout: 5000 });
    await page.locator('#dialogueLeave').click();
    await page.locator('#dialogueConfirmSkip').click();
    await page.waitForFunction(() => !window.AlchemyOpening?.active);
    await acceptOpeningOrder(page);
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('alchemy-slot-v2-1'));
      saved.data.campaign.economy.coins = 5000;
      saved.data.campaign.economy.tools = ['ward', 'stone', 'lucky', 'seal', 'chain', 'risk_ruler'];
      saved.data.campaign.economy.equipped = ['ward', 'stone', 'lucky', 'seal', 'chain', 'risk_ruler'];
      localStorage.setItem('alchemy-slot-v2-1', JSON.stringify(saved));
    });
    await page.reload();
    await page.locator('#mainMenuPrimary').click();
    await page.locator('.furnace-resume').click();
    const slot = page.locator('.herb-slot[aria-disabled="false"]').first();
    await slot.click();
    const mouth = await page.evaluate(() => {
      const canvas = document.querySelector('#alchemyScene');
      const bounds = canvas.getBoundingClientRect();
      const box = AlchemyScene2D.mouth;
      return [bounds.left + (box.x + box.w / 2) * bounds.width / canvas.width, bounds.top + (box.y + box.h / 2) * bounds.height / canvas.height];
    });
    await page.mouse.click(...mouth);
    await page.waitForFunction(() => !AlchemyGame.snapshot().pillEnded);
    const before = await page.evaluate(() => AlchemyGame.snapshot());
    fs.mkdirSync(evidenceDir, { recursive: true });
    const diameterAtOne = await page.evaluate(() => AlchemyScene2D.objects.pill.visualDiameter);
    await photo(page,'desktop-idle');
    await page.evaluate(() => {
      window.__triggerTimes = [];
      new MutationObserver(records => {
        for (const record of records) if (record.target.dataset.active === 'true') {
          window.__triggerTimes.push({id:record.target.dataset.furnaceTool, at:performance.now(), state:record.target.querySelector('em').textContent});
        }
      }).observe(document.querySelector('.furnace-equipped-strip'), {attributes:true,subtree:true,attributeFilter:['data-active']});
    });
    await setRoll(page, 0.99, 0.01);
    const firstResult = await clickFirebox(page);
    await page.waitForTimeout(150);
    const bigRender = await page.evaluate(() => ({...document.querySelector('#refinePerformance').dataset, magnitude:document.querySelector('.anchor-floater')?.dataset.magnitude}));
    await photo(page,'desktop-big');
    await setRoll(page, 0.99, 0.01);
    const result = await clickFirebox(page);
    await page.waitForFunction(() => window.__triggerTimes.length >= 2);
    await page.waitForTimeout(95);
    const after = await page.evaluate(() => { const banner = document.querySelector('.furnace-active-banner'); return { snapshot: window.AlchemyGame.snapshot(), performance: document.querySelector('#refinePerformance')?.dataset.phase || '', banner: !!banner, bannerHidden: !!banner?.hidden, bannerText: banner?.textContent || '', bannerRect: banner ? {width: banner.getBoundingClientRect().width, height: banner.getBoundingClientRect().height} : null }; });
    fs.mkdirSync(evidenceDir, { recursive: true });
    const triggers = await page.evaluate(() => window.__triggerTimes.slice(-2));
    const geometry = [await layoutCheck(page)];
    let yuan;
    async function captureYuan(step, capture = true) {
      if (!step.detail.yuanTriggered || !capture || yuan) return;
      await page.waitForTimeout(165);
      yuan = await page.evaluate(() => {
        const s=AlchemyGame.snapshot();
        return {turn:s.turn,pool:s.yuanPool,bonus:s.yuanBonus,gross:s.grossValue,value:s.value,burst:document.querySelector('#refinePerformance').dataset.yuanBurst,badge:document.querySelector('.badge-yuan')?.checkVisibility()};
      });
      if (page.viewportSize().width===1440) await photo(page,'desktop-yuan');
    }
    const bannerVisibility=page.evaluate(()=>new Promise(resolve=>{
      const at=window.__triggerTimes.at(-2).at;
      setTimeout(()=>resolve(document.querySelector('.furnace-active-banner').checkVisibility()),Math.max(0,at+1120-performance.now()));
    }));
    await photo(page,'desktop-tool-chain');
    await page.screenshot({ path: path.join(evidenceDir, 'headless-real-refine-1440.png'), fullPage: false });
    await page.locator('.furnace-judgment').screenshot({ path: path.join(evidenceDir, 'headless-real-judgment.png') });
    const bannerAfterFirstDeadline=await bannerVisibility;
    for (const [width, height] of [[390, 844], [320, 740]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(80);
      await setRoll(page,.99,width===320?.99:.50);
      await clickFirebox(page);
      await page.waitForTimeout(145);
      const detail = await layoutCheck(page);
      const layout = await page.evaluate(() => {
        const viewport = document.querySelector('.engine-viewport').getBoundingClientRect();
        const strip = document.querySelector('.furnace-equipped-strip').getBoundingClientRect();
        const banner = document.querySelector('.furnace-active-banner').getBoundingClientRect();
        return { width: innerWidth, height: innerHeight, viewportWidth: viewport.width, stripRight: strip.right, bannerRight: banner.right, canvas: !!document.querySelector('#alchemyScene') };
      });
      geometry.push({...layout,...detail});
      await photo(page,'mobile-'+width+'-trigger');
      await page.screenshot({ path: path.join(evidenceDir, `headless-real-refine-${width}.png`), fullPage: false });
      assert.equal(layout.canvas, true);
      assert.ok(layout.stripRight <= layout.width + 1);
      assert.ok(layout.bannerRight <= layout.width + 1);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const settings=page.locator('.world-settings-toggle');
    await settings.click();
    await page.locator('#worldSettings .game-feel-setting').click();
    await settings.click();
    await setRoll(page,.99,.81);
    await clickFirebox(page);
    await page.waitForTimeout(135);
    const quietRender = await page.evaluate(() => ({phase: document.querySelector('#refinePerformance').dataset.phase, hit:!!document.querySelector('#refineOdds [data-hit=true]'), tool:!!document.querySelector('.furnace-equipped-tool[data-active=true]'), yuan:document.querySelector('.furnace-yuan-strip').checkVisibility()}));
    await photo(page,'reduced-feedback');
    await settings.click();
    await page.locator('#worldSettings .game-feel-setting').click();
    await settings.click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await page.evaluate(() => ({ media: matchMedia('(prefers-reduced-motion: reduce)').matches, strip: document.querySelector('.furnace-equipped-strip')?.getBoundingClientRect().width || 0 }));
    assert.equal(reduced.media, true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setRoll(page, 0.99, 0.81);
    const reducedClick = await clickFirebox(page);
    await page.waitForTimeout(130);
    const reducedRender = await page.evaluate(() => ({phase: document.querySelector('#refinePerformance').dataset.phase, hit:!!document.querySelector('#refineOdds [data-hit=true]'), tool:!!document.querySelector('.furnace-equipped-tool[data-active=true]'), yuan:document.querySelector('.furnace-yuan-strip').checkVisibility()}));
    await photo(page,'prefers-reduced-motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await setRoll(page, 0, 0.5);
    const protectionResult = await clickFirebox(page);
    await page.waitForTimeout(180);
    protectionResult.visual = await page.evaluate(() => ({intercept: document.querySelector('#refinePerformance').dataset.protectionIntercept, audio: AlchemyFeedback.lastAudio, uses: AlchemyGame.snapshot().toolProgress.uses.seal}));
    await photo(page,'desktop-protection');
    let highRiskClick = protectionResult.detail.baseExplosion >= .25 ? protectionResult : null;
    let ritualRefines = 0;
    while (ritualRefines < 12 && !(await page.evaluate(() => window.AlchemyGame.snapshot().ritualPrimed))) {
      await setRoll(page, .99, .5);
      const step = await clickFirebox(page);
      await captureYuan(step);
      if (step.detail.baseExplosion >= .25) highRiskClick ||= step;
      ritualRefines += 1;
    }
    const primed = await page.evaluate(() => ({...AlchemyGame.snapshot(),lid:document.getElementById('pillStage').dataset.lidState,collectDisabled:document.querySelector('.furnace-tray').disabled,brush:!!document.querySelector('#refineFeedback:not([hidden])')?.textContent.includes('起云头')}));
    assert.equal(primed.ritualPrimed, true);
    assert.equal(primed.ritualActive, false);
    await photo(page,'desktop-ritual-primed');
    await setRoll(page, .5, .5);
    const activation = await clickFirebox(page);
    await captureYuan(activation);
    let manualRefines = 1;
    const manualSteps = [activation.detail];
    while (manualRefines < 6 && (await page.evaluate(() => window.AlchemyGame.snapshot().ritualRemaining)) > 0) {
      await setRoll(page, .5, .5);
      const step=await clickFirebox(page);
      manualSteps.push(step.detail);
      await captureYuan(step);
      manualRefines += 1;
    }
    const ritualEnd = await page.evaluate(() => window.AlchemyGame.snapshot());
    assert.equal(ritualEnd.ritualRemaining, 0);
    assert.equal(ritualEnd.ritualActive, false);
    const successPitches = [];
    const scale = [261.63,293.66,329.63,392,440,523.25,587.33,659.25];
    const magnitudes = new Set([bigRender.magnitude]);
    let magnitudeConsistent = true;
    let completed;
    for (let i=0;i<50;i++) {
      const snapshot=await page.evaluate(()=>AlchemyGame.snapshot());
      if (snapshot.turn>=100 || snapshot.pillEnded) break;
      await setRoll(page,snapshot.ritualPrimed||snapshot.ritualRemaining ? .01 : .99,successPitches.length<3?.50:.01);
      const step=await clickFirebox(page);
      if(!step.detail.manualRitual&&step.detail.baseExplosion>=.25)highRiskClick ||= step;
      const delta=Math.abs(step.detail.deltaGross);
      if(delta){
        const magnitude=await page.locator('.anchor-floater:not(.yuan)').last().getAttribute('data-magnitude');
        magnitudes.add(magnitude);
        magnitudeConsistent&&=magnitude===(delta<100?'s':delta<1000?'m':delta<10000?'l':'xl');
      }
      if(successPitches.length<3){
        const audio=await page.evaluate(()=>AlchemyFeedback.lastAudio);
        if(audio.kind==='success-scale')successPitches.push({freq:audio.freq,step:audio.step});
      }
      await captureYuan(step);
      if(step.detail.visualOutcome==='complete'){completed=step;break;}
    }
    await page.waitForTimeout(145);
    const hundred = await page.evaluate(() => ({turn:AlchemyGame.snapshot().turn, diameter:AlchemyScene2D.objects.pill.visualDiameter, seal:document.querySelector('.hundred-turn-seal').checkVisibility()}));
    if(completed)await photo(page,'desktop-100turn');
    const stored = page.evaluate(() => new Promise(resolve => {
      const handler = event => { window.removeEventListener('alchemy:pill-stored', handler); resolve(event.detail || {}); };
      window.addEventListener('alchemy:pill-stored', handler);
    }));
    await clickObject(page, 'pill');
    await clickObject(page, 'tray');
    await stored;
    const collected = await page.evaluate(() => window.AlchemyGame.snapshot());
    assert.equal(collected.pillEnded, true);
    assert.equal(collected.endReason, 'collect');
    const submit=page.locator('[data-loop-submit]').first();
    await submit.click({timeout:4000});
    await page.waitForFunction(() => [...document.querySelectorAll('.receipt-red-seal')].some(node=>node.checkVisibility()));
    const receipt = await page.evaluate(() => ({seal:[...document.querySelectorAll('.receipt-red-seal')].some(node=>node.checkVisibility()),wallet:document.getElementById('engineWallet').classList.contains('coin-drop')}));
    if(receipt.seal){await page.waitForTimeout(440);await photo(page,'desktop-seal');}
    const explosion = await verifyExplosion(browser, errors);
    assert.equal(before.pillEnded, false);
    assert.equal(after.snapshot.toolProgress.refineCount > before.toolProgress.refineCount, true);
    assert.equal(after.banner, true);
    assert.equal(after.bannerHidden, false);
    assert.ok(after.bannerRect?.height > 0);
    assert.equal(after.snapshot.started, true);
    assert.deepEqual(errors, []);
    assert.ok(firstResult.delay >= 260 && firstResult.delay <= 300);
    assert.ok(reducedClick.delay >= 160 && reducedClick.delay <= 180);
    assert.ok(activation.delay >= 220 && activation.delay <= 260);
    const between=(value,min,max)=>value>=min&&value<=max;
    const timingPassed=between(firstResult.elapsed,240,340)&&between(reducedClick.elapsed,140,220)&&between(activation.elapsed,200,300)&&between(highRiskClick?.elapsed,430,560);
    const geometryPassed=geometry.every(entry=>entry.floaterVisible&&entry.judgmentBottom<=entry.height+1&&entry.rightEdges.every(edge=>edge<=entry.width+1)&&!Object.values(entry.overlap).some(Boolean)&&entry.clipping.length===0);
    const lightweightPassed=[quietRender,reducedRender].every(entry=>entry.phase==='idle'&&entry.hit&&entry.tool&&entry.yuan);
    const checks = {
      version: 'v2',
      pageErrors: errors,
      scenarios: {
        B1: {pass:timingPassed,lowMs:firstResult.elapsed,reducedMs:reducedClick.elapsed,ritualMs:activation.elapsed,highMs:highRiskClick?.elapsed??null},
        B2: {pass:triggers.length===2&&triggers.every(trigger=>trigger.state)&&between(triggers[1].at-triggers[0].at,85,145)&&!after.bannerHidden&&bannerAfterFirstDeadline,triggers,bannerText:after.bannerText,bannerAfterFirstDeadline},
        B3: {pass:protectionResult.detail.protectedByTool&&protectionResult.visual.uses===1&&protectionResult.visual.intercept==='true'&&protectionResult.visual.audio.kind==='protection-intercept',...protectionResult},
        B4: {pass:!!yuan&&yuan.turn>=9&&yuan.turn<18&&yuan.pool===0&&yuan.badge&&yuan.burst==='true'&&yuan.gross===Math.round(yuan.value+yuan.bonus),yuan:yuan??null},
        B5: {pass:firstResult.detail.outcome==='big'&&Number(bigRender.goldParticles)>=14&&Number(bigRender.goldArcs)>=2&&magnitudes.size===4&&magnitudeConsistent&&successPitches.length===3&&successPitches.every((pitch,index)=>pitch.freq===scale[pitch.step]&&(index===0||pitch.step===(successPitches[index-1].step+1)%scale.length)),bigRender,successPitches,magnitudes:[...magnitudes],magnitudeConsistent},
        B6: {pass:hundred.turn===100&&hundred.seal&&hundred.diameter/diameterAtOne>=1.15,...hundred,diameterAtOne,ratio:hundred.diameter/diameterAtOne},
        B7: {pass:explosion.outcome==='explode'&&explosion.ended&&explosion.smoke==='smoke'&&explosion.audio==='explode-rumble',...explosion},
        B8: { pass: primed.ritualPrimed&&primed.ritualCharge===9&&primed.lid==='open'&&!primed.collectDisabled&&!primed.brush&&manualRefines===5&&manualSteps.every(step=>step.manualRitual&&step.outcome!=='explode')&&!ritualEnd.ritualRemaining&&!ritualEnd.ritualActive, primed: primed.ritualPrimed, charge:primed.ritualCharge, lid:primed.lid, collectDisabled:primed.collectDisabled, brush:primed.brush, remaining: ritualEnd.ritualRemaining, manualRefines },
        B9: {pass:receipt.seal&&receipt.wallet,...receipt}
      },
      geometryPassed,lightweightPassed,geometry,
      reducedMotion: {...reduced,...reducedRender,quiet:quietRender}
    };
    fs.writeFileSync(path.join(evidenceDir, 'checks-v2.json'), JSON.stringify(checks, null, 2));
    const failure=Object.entries(checks.scenarios).filter(([,value])=>!value.pass).map(([key])=>key);
    if(!geometryPassed)failure.push('C 几何');
    if(!lightweightPassed)failure.push('C 降动效');
    if(failure.length) throw new Error('仍未通过的场景 '+failure.join(', '));
    console.log('PASS real click refine:', JSON.stringify({ first: firstResult.detail.outcome, outcome: result.detail.outcome, beforeTurn: before.turn, afterTurn: after.snapshot.turn, phase: after.performance, timings:{low:firstResult.elapsed, reduced:reducedClick.elapsed, high:highRiskClick?.elapsed||null, ritual:activation.elapsed}, scheduledDelays:{low:firstResult.delay,reduced:reducedClick.delay,ritual:activation.delay}, ritualRefines, manualRefines, collected: collected.endReason, geometry, reduced }));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
  }
})();
