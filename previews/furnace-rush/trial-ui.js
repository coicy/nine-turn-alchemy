(() => {
  'use strict';
  const game = window.AlchemyGame;
  const rules = window.AlchemyFurnaceTrial;
  const UX = window.AlchemyUX;
  const route = window.AlchemyViewState;
  const root = document.body;
  const stock = document.querySelector('.scene-stock');
  const fire = document.querySelector('.furnace-fire');
  const nav = document.querySelector('.engine-nav');
  const title = document.querySelector('.main-menu__title');
  if (title) title.setAttribute('aria-label', '九转丹坊 · 炉前丹贡实验');
  const stamp = document.createElement('p');
  stamp.className = 'trial-stamp';
  stamp.textContent = '炉前丹贡实验';
  document.getElementById('mainMenuPrimary').before(stamp);

  const ledger = document.createElement('section');
  ledger.className = 'trial-ledger';
  ledger.setAttribute('aria-label', '丹贡进度');
  ledger.innerHTML = '<div><strong data-day></strong><span data-tribute></span></div><progress aria-label="今日丹贡"></progress><div><span data-misses></span><span data-seals></span></div>';
  nav.append(ledger);

  const actions = document.createElement('div');
  actions.className = 'trial-dock';
  actions.innerHTML = '<button type="button" data-trial="material">投药</button><button type="button" data-trial="premium">购胚</button><button type="button" data-trial="settle">敲铃结日</button><small data-trial-caption></small>';
  stock.append(actions);
  const panel = document.createElement('dialog');
  panel.className = 'trial-night loop-letter journal-book';
  panel.setAttribute('aria-labelledby', 'trial-night-title');
  root.append(panel);
  const fmt = value => value.toLocaleString('zh-CN');
  const buttons = Object.fromEntries([...actions.querySelectorAll('button')].map(node => [node.dataset.trial, node]));
  let timer;
  let held = false;
  let pressedPointer = false;
  let queued = false;
  let shopKey = '';

  function stop() {
    held = false;
    clearTimeout(timer);
  }

  function step() {
    if (!held) return;
    const s = game.snapshot();
    const v = route.snapshot();
    if (document.hidden || panel.open || UX.confirming || s.pillEnded || s.turn >= 100
      || v.current !== 'work' || v.workMode !== 'furnace') return stop();
    if (!s.busy && !window.AlchemyScene2D.busy) window.AlchemyScene2D.refine();
    timer = setTimeout(step, 28);
  }

  fire.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || game.snapshot().pillEnded) return;
    event.preventDefault();
    pressedPointer = true;
    fire.setPointerCapture(event.pointerId);
    held = true;
    step();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) fire.addEventListener(name, stop);
  fire.addEventListener('click', event => {
    if (pressedPointer && event.detail) event.stopImmediatePropagation();
    pressedPointer = false;
  }, true);
  fire.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyF' || event.altKey || event.ctrlKey || event.metaKey
      || route.snapshot().workMode !== 'furnace' || panel.open) return;
    event.preventDefault();
    if (!event.repeat) {
      held = true;
      step();
    }
  });
  window.addEventListener('keyup', event => { if (event.code === 'KeyF') stop(); });
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

  actions.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.trial;
    if (action !== 'settle') {
      if (action && game.trialAction(action)) {
        stock.querySelector('[data-stock-filter="materials"]').click();
        fire.focus({preventScroll:true});
      }
      return;
    }
    const c = game.campaign();
    const remaining = c.economy.stock[0];
    const shortage = Math.max(0, rules.quota(c.day) - c.trial.tribute);
    if (shortage || remaining) UX.confirm({
      title: '敲铃结日',
      message: (shortage ? '还差 ' + fmt(shortage) + ' 药力，记一次失贡。' : '今日丹贡已足。')
        + (remaining ? '剩余免费丹料 ' + remaining + ' 份将作废。' : '') + '架上成丹可留到次日。',
      confirmLabel: '确认结日',
      onConfirm: () => game.trialAction('settle'),
    });
    else game.trialAction('settle');
  });

  panel.addEventListener('cancel', event => event.preventDefault());
  panel.addEventListener('click', event => {
    const button = event.target.closest('[data-night]');
    if (!button) return;
    const { night, id } = button.dataset;
    if (night === 'restart') {
      panel.close();
      document.getElementById('restartButton').click();
      route.navigate('work', {internal:true,workMode:'furnace'});
      return;
    }
    if (game.trialAction(night, id) && night === 'advance') {
      panel.close();
      stock.querySelector('[data-stock-filter="materials"]').click();
      buttons.material.focus({preventScroll:true});
    }
  });

  function paintNight(c) {
    const run = c.trial, e = c.economy;
    const key = JSON.stringify([run.phase,c.day,run.seals,run.offers,run.rerolls,e.coins]);
    if (key === shopKey && panel.open) return;
    shopKey = key;
    const record = run.ledger.at(-1);
    const header = label => '<header class="journal-heading"><h2 id="trial-night-title">' + label + '</h2></header>';
    const receipt = '<p>第 ' + c.day + ' 日 · 丹贡 ' + fmt(record.tribute) + ' / ' + fmt(record.target)
      + ' · 失贡 ' + run.misses + ' / ' + rules.missLimit + ' · 留丹 ' + e.pills.length + ' 颗</p>';
    if (run.phase === 'shop') {
      const price = rules.refreshPrice(c);
      const defs = window.AlchemyEconomy.TOOL_DEFS;
      const offers = run.offers.map(id => {
        const tool = defs.find(def => def.id === id);
        const cost = rules.offers[id];
        return '<button type="button" data-night="buy" data-id="' + id + '"' + (run.seals < cost ? ' disabled' : '')
          + '><span data-tool-art="' + id + '"></span><strong>' + UX.esc(tool.name) + ' · ' + cost + ' 令</strong><small>'
          + UX.esc(tool.description) + '</small></button>';
      }).join('');
      const available = offers ? '<div class="trial-offers">' + offers + '</div>'
        : '<p>' + (e.tools.length >= window.AlchemyEconomy.EQUIP_SLOTS ? '常驻法器已满。' : '今夜所购法器已常驻。') + '</p>';
      const refresh = offers ? '<button type="button" data-night="refresh"' + (e.coins < price ? ' disabled' : '') + '>重刷 · ' + fmt(price) + ' 铜钱</button>' : '';
      panel.innerHTML = header((record.met ? '贡成' : '失贡') + ' · 夜市') + receipt
        + '<p>' + run.seals + ' 枚法器令 · 选一件，购买即常驻</p>' + available
        + '<footer>' + refresh + '<button class="primary-button" data-night="advance">次日 · 贡额 ' + fmt(rules.quota(c.day + 1)) + '</button></footer>';
      window.AlchemyWorldUI.decorateTools(panel);
    } else {
      panel.innerHTML = header(run.phase === 'won' ? '丹坊守成' : '丹坊封闭') + receipt + '<p>达贡 '
        + run.ledger.filter(day => day.met).length + ' 日 · 常驻法器 ' + e.tools.length
        + ' 件</p><footer><button class="primary-button" data-night="restart">开新一局</button></footer>';
    }
    stop();
    if (!panel.open) panel.showModal();
  }

  function render() {
    queued = false;
    const c = game.campaign(), s = game.snapshot(), v = route.snapshot();
    if (!c?.trial || !s.started) return;
    const e = c.economy, run = c.trial;
    ledger.hidden = v.location !== 'work' || v.workMode !== 'furnace';
    const target = rules.quota(c.day);
    ledger.querySelector('[data-day]').textContent = '第 ' + c.day + ' / 21 日';
    ledger.querySelector('[data-tribute]').textContent = '丹贡 ' + fmt(run.tribute) + ' / ' + fmt(target);
    const progress = ledger.querySelector('progress');
    progress.max = target;
    progress.value = run.tribute;
    ledger.querySelector('[data-misses]').textContent = '失贡 ' + run.misses + ' / 3';
    ledger.querySelector('[data-seals]').textContent = fmt(e.coins) + ' 铜钱 · ' + run.seals + ' 令';
    const clear = run.phase === 'play' && s.pillEnded && !s.busy && !window.AlchemyScene2D.held && !window.AlchemyInteractionBusy;
    const full = e.pills.length >= rules.shelfLimit;
    stock.querySelector('[data-stock-filter="products"]').textContent = '留丹 ' + e.pills.length + '/' + rules.shelfLimit;
    buttons.material.disabled = !clear || !e.stock[0] || full;
    buttons.material.textContent = '投药 · ' + e.stock[0] + ' 份';
    const price = rules.premiumPrice(c.day);
    buttons.premium.textContent = run.premiumUsed ? '特殊胚售罄' : '购胚 · ' + fmt(price);
    buttons.premium.disabled = !clear || run.premiumUsed || e.coins < price || full;
    buttons.settle.disabled = !clear;
    root.dataset.trialFrenzy = s.ritualRemaining ? 'on' : 'off';
    root.dataset.trialLive = String(!s.pillEnded);
    actions.querySelector('[data-trial-caption]').textContent = full ? '留丹架已满 · 先交贡或换令'
      : s.pillEnded ? '丹料品级 ×' + rules.grade(c.day) + (c.day < rules.lastDay ? ' · 明日丹贡 ' + fmt(rules.quota(c.day + 1)) : '')
        : s.ritualRemaining ? '真火 · 余 ' + s.ritualRemaining + ' 步免炸' : '长按火门或按 F 连催';
    if (run.phase !== 'play' && root.dataset.screen === 'playing') paintNight(c);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(render);
  }

  window.addEventListener('alchemy:pill-stored', () => stock.querySelector('[data-stock-filter="products"]').click());
  window.addEventListener('alchemy:order', rules.clearBeat);
  for (const name of ['alchemy:render','alchemy:view-ready','alchemy:opening-finished','alchemy:carry','alchemy:interaction']) {
    window.addEventListener(name, schedule);
  }
  schedule();
})();
