(() => {
  'use strict';
  const anchors = [[1, 100], [7, 1500], [14, 18000], [21, 200000]];
  const gradeExponent = .70;
  const shelfLimit = 4;
  const lastDay = 21;
  const missLimit = 3;
  const materials = 3;
  const resolveDelay = 0;
  let nextBeat = 0;
  const offers = {
    seal: 2, ward: 1, stone: 1, lucky: 2, chain: 2, hearth_pin: 1,
    reverse_lamp: 1, fissure_cone: 1, guard_casket: 1, ash_box: 2, reverse_fire: 1, pattern_tray: 1,
  };

  function quota(day) {
    if (day <= 1) return anchors[0][1];
    if (day >= lastDay) return anchors[3][1];
    const index = anchors.findIndex(([anchor]) => anchor >= day);
    const [start, a] = anchors[index - 1], [end, b] = anchors[index];
    return Math.round(a * (b / a) ** ((day - start) / (end - start)));
  }

  // Grow supply daily while keeping normalized tribute pressure rising.
  const grade = day => Math.round((quota(day) / anchors[0][1]) ** gradeExponent * 100) / 100;
  const playing = campaign => campaign?.trial?.phase === 'play';
  const economy = () => window.AlchemyEconomy;
  const premiumPrice = day => Math.ceil(quota(day) * .08);
  const refreshPrice = campaign => Math.ceil(quota(campaign.day) * .04 * 1.8 ** campaign.trial.rerolls);

  function initialize(campaign) {
    campaign.orders = [];
    campaign.trial = { phase: 'play', tribute: 0, seals: 0, misses: 0, premiumUsed: false, offers: [], rerolls: 0, ledger: [] };
    const e = economy().ensure(campaign);
    e.stock = [materials, 0];
    e.coins = 0;
    e.last = '免费丹料已补足。';
  }

  function gradePill(pill, campaign, premium) {
    pill.valueFactor = grade(campaign.day) * (premium ? 1.75 : 1);
    pill.baseValue = 24 * pill.valueFactor;
    pill.value = pill.yuanHigh = Math.round(pill.baseValue);
    if (premium) pill.trialRisk = .05;
  }

  function saveFrenzy(pill, campaign) {
    campaign.trial.frenzy = pill.ritualTotal ? pill.ritualSafe : 0;
  }

  function restoreFrenzy(pill, campaign) {
    const remaining = campaign.trial.frenzy || 0;
    if (!remaining) return;
    pill.ritualSafe = remaining;
    pill.ritualTotal = 5;
    campaign.trial.frenzy = 0;
  }

  function fanDelay(snapshot) {
    const frenzy = snapshot.ritualRemaining > 0 || snapshot.ritualCharge >= snapshot.ritualChargeTarget;
    nextBeat = performance.now() + (frenzy ? 200 : 400);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
    return frenzy ? 50 : 115;
  }

  const canFan = () => performance.now() >= nextBeat;
  const clearBeat = () => { nextBeat = 0; };

  function deposit(campaign, route, id) {
    const e = campaign.economy, run = campaign.trial;
    const index = e.pills.findIndex(pill => pill.id === id);
    if (!playing(campaign) || index < 0) return false;
    const [pill] = e.pills.splice(index, 1);
    if (route === 'exchange') run.seals++;
    else {
      const value = economy().grossValue(pill);
      run.tribute += value;
      e.coins += Math.max(1, Math.floor(value * .18));
    }
    return true;
  }

  function draw(campaign) {
    const candidates = Object.keys(offers).filter(id => !campaign.economy.tools.includes(id));
    return Array.from({ length: Math.min(3, candidates.length) }, () =>
      candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0]);
  }

  function settle(campaign) {
    const d = campaign.day, run = campaign.trial, target = quota(d);
    const met = run.tribute >= target;
    run.misses += met ? 0 : 1;
    run.ledger.push({ day: d, tribute: run.tribute, target, met });
    run.phase = run.misses >= missLimit ? 'lost' : d >= lastDay ? 'won' : 'shop';
    run.offers = run.phase === 'shop' && campaign.economy.tools.length < economy().EQUIP_SLOTS ? draw(campaign) : [];
    run.rerolls = 0;
  }

  function buy(campaign, id) {
    const run = campaign.trial, e = campaign.economy;
    const price = offers[id];
    if (run.phase !== 'shop' || !run.offers.includes(id) || run.seals < price || e.tools.length >= economy().EQUIP_SLOTS) return false;
    run.seals -= price;
    e.tools.push(id);
    e.equipped = [...e.tools];
    run.offers = [];
    return true;
  }

  function refresh(campaign) {
    const run = campaign.trial, e = campaign.economy, price = refreshPrice(campaign);
    if (run.phase !== 'shop' || !run.offers.length || e.coins < price) return false;
    e.coins -= price;
    run.rerolls++;
    run.offers = draw(campaign);
    return true;
  }

  function advance(campaign) {
    const run = campaign.trial;
    if (run.phase !== 'shop') return false;
    campaign.day++;
    run.phase = 'play';
    run.tribute = 0;
    run.offers = [];
    run.premiumUsed = false;
    campaign.economy.stock[0] = materials;
    return true;
  }

  window.AlchemyFurnaceTrial = {
    initialize, gradePill, saveFrenzy, restoreFrenzy, fanDelay, canFan, clearBeat, resolveDelay, shelfLimit, lastDay, missLimit, offers,
    quota, grade, playing, premiumPrice, refreshPrice, deposit, settle, buy, refresh, advance,
  };
})();
