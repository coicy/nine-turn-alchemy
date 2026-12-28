'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const release = __dirname;
const source = fs.readFileSync(path.join(release, 'spot-game.js'), 'utf8');
const entry = source.indexOf("  window.addEventListener('resize', () => {");
assert.ok(entry > 0);
const random = Object.create(Math);
let values = [];
random.random = () => values.shift() ?? 0.5;
const mockStored = Object.create(null);
const runtime = {
  window: {
    AlchemyEconomy: require(path.join(release, 'economy.js')),
    AlchemyCrafts: require(path.join(release, 'crafts.js')),
  },
  document: { getElementById: () => null },
  localStorage: {
    getItem: key => (Object.prototype.hasOwnProperty.call(mockStored, key) ? mockStored[key] : null),
    setItem: (key, val) => { mockStored[key] = String(val); },
    removeItem: key => { delete mockStored[key]; },
  },
  Math: random,
  setTimeout: () => 0,
  clearTimeout() {},
};
if (fs.existsSync(path.join(release, 'customer-catalog.js'))) {
  vm.runInNewContext(fs.readFileSync(path.join(release, 'customer-catalog.js'), 'utf8'), {
    window: runtime.window,
    Math: random,
  });
}
vm.runInNewContext(fs.readFileSync(path.join(release, 'spot-tools.js'), 'utf8'), runtime);
assert.equal(runtime.window.AlchemySpotTools.length, 64);
assert.equal(new Set(runtime.window.AlchemySpotTools.map(tool => tool.id)).size, 64);
const spotToolIds = new Set(runtime.window.AlchemySpotTools.map(tool => tool.id));
for (const legacyTool of runtime.window.AlchemyEconomy.TOOL_DEFS) {
  assert.ok(spotToolIds.has(legacyTool.id), `缺少旧版法器 ${legacyTool.id}`);
}
for (const tool of runtime.window.AlchemySpotTools) {
  assert.ok(tool.name && tool.description, tool.id);
  assert.ok(!tool.description.includes('造物无效'), `${tool.id} 不应残留“造物无效”`);
  assert.ok(!tool.description.includes('造物不触发'), `${tool.id} 不应残留“造物不触发”`);
  assert.ok(!tool.description.includes('最终药力乘 0.92'), `${tool.id} 不应残留旧减益`);
}
vm.createContext(runtime);
vm.runInContext(source.slice(0, entry) + `
  render = renderModal = setTransientFeedback = showToast = playTone = triggerGuestBubble = clearToast = () => {};
  window.test = {
    reset: (skip = true, furnaceType = 'standard', examRank = 0) => { modal = null; adClaimPending = false; state = newGameState(skip, furnaceType, examRank); return state; },
    newGameState,
    state: () => state,
    start: startPill,
    step: () => { lastRefineAt = -1e12; return refineStep(); },
    rush: activateRush,
    flipNature: flipPillNature,
    safeBuffer: activateSafeBuffer,
    endDay: () => endDay(true),
    claimAd: () => claimDay1AdTool(),
    getModal: () => modal,
    pickTool,
    closeModal,
    risk: pill => computeProbs(pill).risk.explode,
    profile: computeProbs,
    quote: pillMarketQuote,
    sell: (index, id) => sellPillToCustomer(state.rack[index], id, index),
    price: (id, tier) => effectivePrimerPrice(getPrimerDef(id), tier),
    collect: collectPill,
    reforge: reforgePill,
    canUseRitual,
    nextRent: nextRentInfo,
    isFinalQualified,
    buyUpgrade,
    pawnTool,
    getToolBasePrice,
    getToolBuyPrice,
    getToolPawnPrice,
    pillTradeInValue,
    calcRepMilestoneGift,
    checkRepToolMilestone,
    repTierInfo,
    openToolShopModal,
    openToolPickModal,
    buyToolFromShop,
    rerollToolShop,
    getShopRerollCost,
    ensureToolShopPicks,
    canRerollToolShop,
    isToolUnlocked,
    metaToolUnlocks: META_TOOL_UNLOCKS,
    isCounterTool,
    toolImagePath,
    getMeta: loadMetaState,
    getFurnaceDefs: () => FURNACE_TYPE_DEFS.map(d => ({ ...d })),
    getExamRankDefs: () => EXAM_RANK_DEFS.map(d => ({ ...d })),
    getActiveExamRankEffects: r => getActiveExamRankEffects(r).map(d => ({ ...d })),
    selectMetaRank,
    getFinalRequirements,
    nextRentInfo,
    isFurnaceUnlocked,
    unlockMetaFurnace,
    selectMetaFurnace,
    getCounterToolSlots: () => getCounterToolSlots(state),
    getRitualChargeMax: () => getRitualChargeMax(state),
    maxSlotsUnlocked: () => maxSlotsUnlocked(state),
    equipFromReserve,
    settleRunLegacyPoints,
    buyMetaUpgrade,
    clearMeta: () => localStorage.removeItem(META_KEY),
    match: matchCustomerForPill,
    customersForDay: createDailyCustomers,
    potency: pillPotency,
    earlyFinalSubmit,
    exportRunSummary: buildPlaytestSummary,
    dismissBanner,
    isExtremeBrokeState,
    epilogues: () => buildCharacterEpilogues(),
    milestones: MILESTONE_DAY_MAP,
    treasureGuests: TREASURE_GUESTS,
    toolSchool: TOOL_SCHOOL_MAP,
    pickTiltedTools: pickTiltedToolsForGuest,
    saveSlotKey,
    loadState: () => { state = loadState(); return state; },
    setStored: (k, v) => { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); },
    getStored: k => localStorage.getItem(k),
    sortQueue: sortCustomerQueue,
  };
})();`, runtime);
const game = runtime.window.test;
for (const tool of runtime.window.AlchemySpotTools) {
  assert.ok(fs.existsSync(path.join(release, game.toolImagePath(tool.id))), `法器图标缺失: ${tool.id} -> ${game.toolImagePath(tool.id)}`);
}
{
  const allTools = runtime.window.AlchemySpotTools;
  const furnaceTools = allTools.filter(t => !game.isCounterTool(t.id));
  const counterTools = allTools.filter(t => game.isCounterTool(t.id));
  const unlockIds = Object.keys(game.metaToolUnlocks);
  assert.equal(furnaceTools.length, 45, '炉前法器应为 45 件');
  assert.equal(counterTools.length, 19, '前堂器械应为 19 件');
  assert.equal(unlockIds.length, 28, '成就解锁树应为 28 件');
  for (const id of unlockIds) {
    assert.ok(allTools.some(t => t.id === id), `解锁树中的法器不存在: ${id}`);
  }
  game.clearMeta();
  const initialPool = allTools.filter(t => game.isToolUnlocked(t.id));
  assert.equal(initialPool.length, 36, '首局初始可刷池应为 36 件');
  assert.equal(initialPool.filter(t => !game.isCounterTool(t.id)).length, 26, '首局炉前池应为 26 件');
  assert.equal(initialPool.filter(t => game.isCounterTool(t.id)).length, 10, '首局前堂池应为 10 件');
}
const results = [];

const queuedChecks = [];
function check(name, test) {
  queuedChecks.push({ name, test });
}

function start(tools = [], tier = 'regular') {
  const state = game.reset();
  if (tier === 'heavy') state.day = 4;
  state.oldTalismanUsed = true;
  state.coins = 5000;
  state.equipped = [...tools];
  state.slots = Math.max(3, tools.length);
  state.market = { id: 'test', bonus: 0, match: () => false };
  assert.equal(game.start(tier), true);
  return state;
}

function customer(state) {
  state.customers = [{ cid: 'buyer', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 60, bonusRate: 0, fulfilled: false }];
  state.rack = [{ name: '丹', nature: 'warm', turn: 5, grossValue: 100 }];
}

// 1. 概率倍率法器
for (const [id, turn, multiplier] of [
  ['ward', 12, 0.72], ['hearth_pin', 12, 0.60], ['pulse_ring', 19, 0.60],
  ['quiet_lamp', 12, 0.68], ['slow_plate', 12, 0.74], ['pressure_plate', 12, 1.02],
  ['red_nail', 12, 1.02], ['fissure_cone', 12, 1.00],
]) {
  check(id + '：按 V222 描述修正炸炉概率', () => {
    const state = start();
    Object.assign(state.furnace, { turn, safeStreak: 2, refineCount: 0 });
    const base = game.risk(state.furnace);
    state.equipped = [id];
    assert.ok(Math.abs(game.risk(state.furnace) - base * multiplier) < 1e-9);
  });
}

check('安炉钉与守脉环：前期 -40%，过边界后转常驻减险', () => {
  const state = start(['hearth_pin', 'pulse_ring']);
  Object.assign(state.furnace, { turn: 19, refineCount: 4 });
  const boosted = game.risk(state.furnace);
  state.furnace.turn = 20;
  state.furnace.refineCount = 5;
  state.equipped = [];
  const bare = game.risk(state.furnace);
  state.equipped = ['hearth_pin'];
  assert.ok(Math.abs(game.risk(state.furnace) - bare * 0.85) < 1e-9);
  state.equipped = ['pulse_ring'];
  assert.ok(Math.abs(game.risk(state.furnace) - bare * 0.84) < 1e-9);
  state.equipped = ['hearth_pin', 'pulse_ring'];
  assert.ok(Math.abs(game.risk(state.furnace) - bare * 0.85 * 0.84) < 1e-9);
  assert.ok(boosted < game.risk(state.furnace));
});

check('缓升盘：移除 30 转及以上药力 ×0.92 惩罚', () => {
  const state = start(['slow_plate']);
  Object.assign(state.furnace, { turn: 35, value: 1000, yuanBonus: 500 });
  assert.equal(game.potency(state.furnace), 1500);
  game.collect();
  assert.equal(state.rack[0].grossValue, 1500);
});

check('焦痕印：每层伤痕 -9% 炸炉风险且 +24% 创新高余火（上限 4 层）', () => {
  const state = start();
  Object.assign(state.furnace, { turn: 12, scars: 2, yuanHigh: 0, yuanPool: 0, yuanNode: 1 });
  const baseRisk = game.risk(state.furnace);
  state.equipped = ['scorch_seal'];
  const expectedRisk = baseRisk * 0.82;
  assert.ok(Math.abs(game.risk(state.furnace) - expectedRisk) < 1e-9);
  values = [0.99, 0.3];
  game.step();
  assert.ok(Math.abs(state.furnace.yuanPool - state.furnace.value * expectedRisk * 1.48) < 1e-9);
});

for (const [id, field, increment] of [['stone', 'success', 16], ['lucky', 'big', 14]]) {
  check(id + '：按 V222 描述修正结果权重', () => {
    const state = start();
    const base = game.profile(state.furnace).weights[field];
    state.equipped = [id];
    assert.equal(game.profile(state.furnace).weights[field], base + increment);
  });
}

// 2. 重料 10 转起手与温和递增附加费
check('重料开炉：直接从 10 转起手且同步质量与归元节点', () => {
  const state = start([], 'heavy');
  assert.equal(state.furnace.turn, 10);
  assert.equal(state.furnace.quality, 1);
  assert.equal(state.furnace.yuanNode, 1);
  assert.ok(state.furnace.value > 100);
});

check('重料软约束：前 2 次无附加费，第 3 次起温和递增，次日重置且不锁死炉数', () => {
  const state = game.reset();
  state.day = 4;
  state.coins = 50000;
  state.furnace = null;
  const p1 = game.price('warm_wood', 'heavy');
  assert.equal(p1, 118);
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.price('warm_wood', 'heavy'), 118);
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  // 第 3 次 +30%、第 4 次 +60%、第 5 次 +90%、第 6 次可继续开
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(118 * 1.3));
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(118 * 1.6));
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(118 * 1.9));
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  game.endDay();
  assert.equal(state.heavyStartsToday, 0);
  assert.equal(game.price('warm_wood', 'heavy'), 118);
});

// 3. 炸炉继承与灰烬匣
check('炸炉基础继承：无灰烬匣继承 20% 转数（向下取整）', () => {
  const state = start();
  Object.assign(state.furnace, { turn: 25, value: 5000 });
  values = [0, 0.5];
  game.step();
  assert.equal(state.furnace.ended, true);
  assert.equal(state.ashTurnCarry, 5);
  assert.equal(game.start('regular'), true);
  assert.equal(state.furnace.turn, 5);
});

check('灰烬匣：45% 药力继承封顶 15000，且 40% 转数继承封顶 25 转', () => {
  const state = start(['ash_box']);
  Object.assign(state.furnace, { turn: 40, value: 50000, yuanBonus: 0 });
  values = [0, 0.5];
  game.step();
  assert.equal(state.ashCarry, 15000);
  assert.equal(state.ashTurnCarry, 16);
  assert.equal(game.start('regular'), true);
  assert.equal(state.furnace.turn, 16);
  assert.equal(state.furnace.yuanPool, 15000);

  // 80 转炸炉验证 25 转封顶，以及重料叠加 35 转
  state.day = 4;
  Object.assign(state.furnace, { turn: 80, value: 50000 });
  values = [0, 0.5];
  game.step();
  assert.equal(state.ashTurnCarry, 25);
  assert.equal(game.start('heavy'), true);
  assert.equal(state.furnace.turn, 35);
});

check('首日旧镇符：首日唯一一次拦爆并进入熄火锁，不可续催但可抢收，次炉不再触发', () => {
  const state = game.reset(false);
  state.coins = 5000;
  assert.equal(state.day, 1);
  assert.equal(state.oldTalismanUsed, false);
  assert.equal(game.start('regular'), true);
  Object.assign(state.furnace, { turn: 10, value: 100, valueFactor: 1.0 });
  values = [0, 0.5];
  const out1 = game.step();
  assert.equal(out1, 'quenched');
  assert.equal(state.oldTalismanUsed, true);
  assert.equal(state.furnace.ended, false);
  assert.equal(state.furnace.quenched, true);
  assert.equal(state.furnace.scorchedEdge, true);
  assert.equal(state.furnace.value, 72);
  assert.equal(state.stats.explosions, 0);

  // 熄火态交互锁：禁止继续催炼，允许抢收
  values = [0.99, 0.5];
  assert.equal(game.step(), '');
  assert.equal(state.furnace.turn, 10);
  game.collect();
  assert.equal(state.furnace, null);
  assert.equal(state.rack.length, 1);
  assert.equal(state.rack[0].grossValue, 72);

  // 同日次炉：旧镇符已耗尽，再次触发炸炉直接炸毁
  assert.equal(game.start('regular'), true);
  Object.assign(state.furnace, { turn: 12, value: 100 });
  values = [0, 0.5];
  const out2 = game.step();
  assert.equal(out2, 'explode');
  assert.equal(state.furnace.ended, true);
  assert.equal(state.stats.explosions, 1);
});

check('首日旧镇符存档迁移：缺省字段在 Day 2+ 迁移为已用，Day 1 迁移为未用', () => {
  const key = game.saveSlotKey();
  const baseDay2 = game.reset();
  baseDay2.day = 2;
  delete baseDay2.oldTalismanUsed;
  game.setStored(key, JSON.stringify(baseDay2));
  const loadedDay2 = game.loadState();
  assert.equal(loadedDay2.oldTalismanUsed, true);

  const baseDay1 = game.reset();
  baseDay1.day = 1;
  delete baseDay1.oldTalismanUsed;
  game.setStored(key, JSON.stringify(baseDay1));
  const loadedDay1 = game.loadState();
  assert.equal(loadedDay1.oldTalismanUsed, false);
  game.setStored(key, null);
});

// 4. 稳火连打与安全步大成 +2 转
check('稳火连打：activateRush 自动连续执行且安全步大成额外 +2 转（共 +4 转）', () => {
  const state = start();
  state.furnace.ritualCharge = 9;
  Object.assign(state.furnace, { turn: 5, value: 100 });
  // 5 步安全步：第 1 步大成 (0.01 -> +4转)，其余 4 步维持 (0.7 -> +0转)
  values = [0.01, 0.7, 0.7, 0.7, 0.7];
  assert.equal(game.rush(), true);
  assert.equal(state.furnace.ritualSafe, 0);
  assert.equal(state.furnace.ritualCharge, 0);
  assert.equal(state.furnace.turn, 9);
  assert.equal(state.furnace.refineCount, 5);
});

// 5. 通用 / 稳火 / 险冲 / 裂痕 / 经营法器全量数值检验
check('镇炉印与返生鼎符：各可用 2 次，返生鼎符保留 88% 药力', () => {
  const state = start(['seal', 'phoenix']);
  Object.assign(state.furnace, { turn: 12, value: 500 });
  values = [0, 0.4, 0, 0.4];
  game.step();
  game.step();
  assert.equal(state.furnace.toolUses.seal, 2);
  assert.equal(state.furnace.toolUses.phoenix, undefined);
  assert.equal(state.furnace.scars, 0);
  const beforeFactor = state.furnace.valueFactor;
  values = [0, 0.4, 0, 0.4];
  game.step();
  game.step();
  assert.equal(state.furnace.toolUses.phoenix, 2);
  assert.ok(Math.abs(state.furnace.valueFactor - beforeFactor * 0.88 * 0.88) < 1e-9);
  assert.equal(state.furnace.ended, false);
});

check('镇炉印真实风险外显：rawExplode 保留真实炸炉率，结算用的 risk/out 不变', () => {
  const state = start(['seal']);
  Object.assign(state.furnace, { turn: 12, value: 500 });
  const profile = game.profile(state.furnace);
  assert.ok(profile.protection && profile.protection.source === 'seal');
  assert.ok(profile.risk.rawExplode > 0);
  assert.ok(Math.abs(profile.risk.rawExplode - profile.risk.explode) < 1e-12);
  assert.equal(profile.out.explode, 0);
  const fissure = runtime.window.AlchemySpotTools.find(tool => tool.id === 'fissure_cone');
  assert.ok(!fissure.description.includes('炸炉率+12%') && !fissure.description.includes('不额外推高炸炉率'));
  assert.ok(fissure.description.includes('按当前炸炉率等比提高药力'));
});

check('双仪环与断续索：连成 +2 转 ×1.06，维持与单次受损不断连，连续 2 次受损断连', () => {
  const state = start(['chain', 'broken_link']);
  values = [0.99, 0.3]; // successChain=1
  game.step();
  values = [0.99, 0.7]; // hold 不断连
  game.step();
  values = [0.99, 0.99]; // damage 1次 不断连
  game.step();
  assert.equal(state.furnace.successChain, 1);
  values = [0.99, 0.3]; // successChain=2 -> +1 base +2 chain = +3 turns, factor *1.06
  const turnBefore = state.furnace.turn;
  const factorBefore = state.furnace.valueFactor;
  game.step();
  assert.equal(state.furnace.turn, turnBefore + 3);
  assert.ok(Math.abs(state.furnace.valueFactor - factorBefore * 1.06) < 1e-9);
  // 连续 2 次受损断连
  values = [0.99, 0.99, 0.99, 0.99];
  game.step();
  game.step();
  assert.equal(state.furnace.successChain, 0);
});

check('淬火盏：自然受损后连续 3 步 ×0.55 风险', () => {
  const state = start(['repair']);
  Object.assign(state.furnace, { turn: 10, value: 200 });
  values = [0.99, 0.99];
  game.step();
  assert.equal(state.furnace.repairSteps, 3);
  const reduced = game.risk(state.furnace);
  state.equipped = [];
  assert.ok(Math.abs(reduced - game.risk(state.furnace) * 0.55) < 1e-9);
  state.equipped = ['repair'];
  values = [0.99, 0.4];
  game.step();
  assert.equal(state.furnace.repairSteps, 2);
});

check('护胆匣：每炉 2 次受损不退转且保留 95% 药力', () => {
  const state = start(['guard_casket']);
  Object.assign(state.furnace, { turn: 10, value: 1000 });
  values = [0.99, 0.99, 0.99, 0.99];
  game.step();
  assert.equal(state.furnace.turn, 10);
  assert.equal(state.furnace.value, 950);
  game.step();
  assert.equal(state.furnace.turn, 10);
  assert.equal(state.furnace.toolUses.guard_casket, 2);
});

check('定息香：维持 55% 概率 +1 转且下一步风险 ×0.50', () => {
  const state = start(['still_incense']);
  Object.assign(state.furnace, { turn: 10, value: 500 });
  values = [0.99, 0.7, 0.3]; // 0.3 < 0.55 触发 +1 转
  game.step();
  assert.equal(state.furnace.turn, 11);
  assert.equal(state.furnace.stillDamp, true);
  const reduced = game.risk(state.furnace);
  state.furnace.stillDamp = false;
  assert.ok(Math.abs(reduced - game.risk(state.furnace) * 0.50) < 1e-9);
});

check('稳元符：每个节点保底 30*(node+1)^2', () => {
  const state = start(['steady_talisman']);
  Object.assign(state.furnace, { turn: 8, yuanPool: 0, yuanNode: 0, yuanHigh: 1000000 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 9);
  assert.equal(state.furnace.yuanBonus, 30);
  Object.assign(state.furnace, { turn: 17, yuanPool: 0, yuanNode: 1, yuanHigh: 1000000 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 18);
  assert.equal(state.furnace.yuanBonus, 30 + 120);
});

check('裂炉锥：按当前炸炉率等比增药力（不限次数）、180+ 余火 ×1.55', () => {
  const state = start(['fissure_cone']);
  Object.assign(state.furnace, { turn: 15, value: 500, yuanHigh: 0, yuanPool: 0, yuanNode: 1 });
  const risk1 = game.risk(state.furnace);
  assert.ok(risk1 >= 0.3);
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.toolUses.fissure, 1);
  assert.ok(Math.abs(state.furnace.valueFactor - (1 + risk1)) < 1e-9);
  assert.ok(Math.abs(state.furnace.yuanPool - state.furnace.value * risk1 * 1.55) < 1e-9);
  state.furnace.toolUses.fissure = 9;
  const risk2 = game.risk(state.furnace);
  const factorBefore = state.furnace.valueFactor;
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.toolUses.fissure, 10);
  assert.ok(Math.abs(state.furnace.valueFactor - factorBefore * (1 + risk2)) < 1e-9);
});

check('引爆珠：消耗满格护炉符赌炼 +7 转，不限次数', () => {
  const state = start(['ignite_pearl']);
  Object.assign(state.furnace, { turn: 15, quality: 2, value: 500, yuanHigh: 500, ritualCharge: 9 });
  values = [0.99, 0.3, 0.99, 0.3, 0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 23);
  assert.equal(state.furnace.toolUses.ignite, 1);
  assert.equal(state.furnace.ritualCharge, 0);
  state.furnace.ritualCharge = 9;
  game.step();
  assert.equal(state.furnace.turn, 31);
  assert.equal(state.furnace.toolUses.ignite, 2);
  assert.equal(state.furnace.ritualCharge, 0);
  state.furnace.ritualCharge = 9;
  game.step();
  assert.equal(state.furnace.turn, 39);
  assert.equal(state.furnace.toolUses.ignite, 3);
  assert.equal(state.furnace.ritualCharge, 0);
});

check('归险尺：18 转节点起、池 >=400 耗 25% 换 +4 转，不限次数', () => {
  const state = start(['risk_ruler']);
  Object.assign(state.furnace, { turn: 17, yuanNode: 1, yuanPool: 400, yuanHigh: 1000000000, value: 200 });
  state.furnace.toolUses.ruler = 6;
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 22);
  assert.equal(state.furnace.yuanBonus, 300);
  assert.equal(state.furnace.toolUses.ruler, 7);
});

check('逆命灯：0.85 系数余火', () => {
  const state = start(['reverse_lamp']);
  Object.assign(state.furnace, { turn: 10, value: 500, yuanHigh: 1000000, yuanNode: 1 });
  const expected = Math.round(500 * game.risk(state.furnace) * 0.85);
  values = [0.99, 0.99];
  game.step();
  assert.equal(state.furnace.yuanPool, expected);
});

check('裂纹钵与伤痕尺：按基础药力比例叠余火', () => {
  const state1 = start(['crack_bowl']);
  Object.assign(state1.furnace, { turn: 10, value: 500, yuanHigh: 1000000, yuanNode: 1 });
  values = [0.99, 0.99];
  game1Step(state1);
  assert.equal(state1.furnace.yuanPool, 120);

  const state2 = start(['scar_ruler']);
  Object.assign(state2.furnace, { turn: 10, value: 500, scars: 1, yuanHigh: 1000000, yuanNode: 1 });
  values = [0.99, 0.99];
  game.step(); // scars becomes 2 -> 0.15 * 2 * 500 = 150
  assert.equal(state2.furnace.yuanPool, 150);
});
function game1Step() { game.step(); }

check('逆火符：受损 60% 立刻 +1 转且下次成功 +2 转', () => {
  const state = start(['reverse_fire']);
  Object.assign(state.furnace, { turn: 10, value: 500 });
  values = [0.99, 0.99, 0.2]; // damage + roll 0.2 < 0.60 -> -1 +1 = 10
  game.step();
  assert.equal(state.furnace.turn, 10);
  values = [0.99, 0.3]; // success +1 +2 = 13
  game.step();
  assert.equal(state.furnace.turn, 13);
});

check('败炉契：炸炉返还 75% 实付料本', () => {
  const state = start(['failed_contract']);
  Object.assign(state.furnace, { turn: 10, value: 500 });
  const before = state.coins;
  values = [0, 0.5];
  game.step();
  assert.equal(state.coins, before + 21);
});

check('余料囊、进货符与工料秤：每日首 2 笔减免 15/25 钱及全品类 0.75 成本', () => {
  const state = start(['material_pouch', 'stock_talisman', 'material_scale']);
  state.furnace = null;
  state.customers = [
    { cid: 'b1', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'b2', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'b3', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
  ];
  state.rack = [
    { name: '丹1', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹2', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹3', nature: 'warm', turn: 5, grossValue: 100 },
  ];
  // 工料秤：28 * 0.75 = 21；造物 90 * 0.75 = 68
  assert.equal(game.price('warm_wood', 'regular'), 21);
  assert.equal(game.price('bird', 'regular'), 68);
  game.sell(0, 'b1');
  game.sell(0, 'b2');
  assert.equal(state.regularDiscountCharges, 2);
  assert.equal(state.heavyDiscountCharges, 2);
  assert.equal(game.price('warm_wood', 'regular'), 6);
  assert.equal(game.price('warm_wood', 'heavy'), 63); // round(21*4.2)=88 - 25 = 63
  assert.equal(game.start('regular'), true);
  game.collect();
  assert.equal(state.regularDiscountCharges, 1);
  assert.equal(game.price('warm_wood', 'regular'), 6);
  assert.equal(game.start('regular'), true);
  game.collect();
  assert.equal(state.regularDiscountCharges, 0);
  // 第 3 笔成交不再追加减免
  game.sell(0, 'b3');
  assert.equal(state.regularDiscountCharges, 0);
  assert.equal(state.heavyDiscountCharges, 2);
});

check('藏香牌：隔夜首次普通成交总价 +25%', () => {
  const state = start(['consign_plate']);
  state.furnace = null;
  state.day = 2;
  customer(state);
  const pill = state.rack[0];
  const buyer = state.customers[0];
  const base = game.quote(pill, buyer);
  pill.scented = true;
  pill.collectedDay = 1;
  assert.equal(game.quote(pill, buyer), Math.round(base * 1.25));
  game.sell(0, 'buyer');
  assert.equal(state.scentSaleDay, 2);
});

for (const [id, change, expected] of [
  ['market_tag', {}, 112], ['cooling_tag', {}, 110], ['client_contract', {}, 112],
  ['ember_tray', { scars: 1 }, 115], ['medicine_seal', {}, 107],
  ['ash_contract', { riskPeak: 0.45 }, 106],
]) {
  check(id + '：V222 普通现货客求结算', () => {
    const state = start([id]);
    customer(state);
    Object.assign(state.rack[0], change);
    assert.equal(game.quote(state.rack[0], state.customers[0]), expected);
  });
}

// 6. 造物全面打通为仙丹形态
check('造物全面打通：final / treasure / milestone / 普通客单与纳息珠/回纹托/市价签/造物模均生效', () => {
  const state = start(['breath_pearl', 'pattern_tray', 'market_tag', 'craft_mold']);
  Object.assign(state.furnace, { craftKind: 'bird', nature: 'neutral', scars: 1, value: 1000, yuanPool: 1000 });
  game.collect();
  const craft = state.rack[0];
  // 纳息珠 40% * 1000 = 400
  assert.equal(craft.grossValue, 1400);
  // 回纹托 3 步安全步
  assert.equal(state.nextRiskBuffer, 3);
  assert.equal(game.start('regular'), true);
  assert.equal(state.furnace.safeBuffer, 3);
  assert.equal(game.risk(state.furnace), 0);
  values = [0.7, 0.7, 0.7];
  assert.equal(game.safeBuffer(), true);
  assert.equal(state.furnace.refineCount, 3);
  assert.equal(state.furnace.safeBuffer, 0);

  // 造物客求与终局匹配（V226 双轨：64 转 OR 180000 药力）
  const final = { kind: 'final', minTurn: 64, minValue: 180000 };
  assert.equal(game.match(final, { turn: 63, grossValue: 179999, craftKind: 'bird' }), false);
  assert.equal(game.match(final, { turn: 64, grossValue: 1000, craftKind: 'bird' }), true);
  assert.equal(game.match(final, { turn: 12, grossValue: 180000, craftKind: 'bird' }), true);
  assert.equal(game.match({ kind: 'treasure', minTurn: 4 }, { turn: 5, craftKind: 'bird' }), false); // 炉中还有未收丹
  game.collect();
  assert.equal(game.match({ kind: 'treasure', minTurn: 4 }, { turn: 5, craftKind: 'bird' }), true);
  assert.equal(game.match({ kind: 'milestone', nature: null, minTurn: 4, minValue: 100 }, { turn: 5, grossValue: 100, craftKind: 'bird' }), true);
  assert.equal(game.match({ kind: 'demand', nature: null, minTurn: 1, minValue: 100 }, { turn: 5, grossValue: 100, craftKind: 'bird' }), true);

  // 市价签 +12% 与造物模 +20% 均生效
  const buyer = { kind: 'demand', nature: null, minTurn: 1, minValue: 50, bonusRate: 0 };
  assert.equal(game.quote({ turn: 5, grossValue: 100, craftKind: 'bird', nature: 'neutral' }, buyer), Math.round(100 * 1.32));
});

// 7. 首日广告免费 3 选 1 初始法器
check('首日激励广告：默认模拟回退正常发奖且每日限领一次', async () => {
  const state = game.reset();
  assert.equal(state.day, 1);
  assert.equal(state.day1AdToolClaimed, false);
  await game.claimAd();
  assert.equal(state.day1AdToolClaimed, true);
  const m = game.getModal();
  assert.equal(m.type, 'tool-pick');
  assert.equal(m.picks.length, 3);
  assert.equal(new Set(m.picks.map(t => t.id)).size, 3);
  game.pickTool(m.picks[0].id);
  assert.equal(state.equipped.length, 1);
  assert.equal(game.claimAd(), false);
});

check('首日/次日激励广告：自定义 Promise 桥接拒绝时不锁定，成功后可正常发奖，第 2 天可领、第 3 天不可领', async () => {
  const origBridge = runtime.window.AlchemyAdBridge;
  try {
    let allow = false;
    runtime.window.AlchemyAdBridge = {
      showRewardedAd: () => Promise.resolve({ rewarded: allow })
    };
    const state = game.reset();
    await game.claimAd();
    assert.equal(state.day1AdToolClaimed, false);
    assert.equal(state.equipped.length, 0);
    allow = true;
    await game.claimAd();
    assert.equal(state.day1AdToolClaimed, true);
    assert.equal(game.getModal().picks.length, 3);
    game.pickTool(game.getModal().picks[0].id);
    assert.equal(state.equipped.length, 1);

    const stateDay2 = game.reset();
    stateDay2.day = 2;
    await game.claimAd();
    assert.equal(stateDay2.day1AdToolClaimed, true);

    const stateDay3 = game.reset();
    stateDay3.day = 3;
    assert.equal(game.claimAd(), false);
  } finally {
    runtime.window.AlchemyAdBridge = origBridge;
  }
});

// 8. 静态交互锚点契约、window.AlchemySimConfig 覆写钩子与 Phase 3a 局末摘要导出
check('静态契约：bundle.js 与 index.html 关键按钮 ID、data 属性代理与全局导出完整配对', () => {
  const bundleCode = fs.readFileSync(path.join(release, 'bundle.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(release, 'index.html'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(release, 'bundle-manifest.json'), 'utf8'));
  new Function(bundleCode);
  for (const scriptName of manifest.scripts) {
    assert.ok(bundleCode.includes(`/* === ${scriptName} === */`), `bundle.js 缺少清单脚本: ${scriptName}`);
  }
  for (const staticId of [
    'spotEntry', 'spotEntryStart', 'spotEntrySlots', 'spotEntryStatus', 'spotEntryClearSlot',
    'spotSkipTutWrap', 'spotSkipTutorial', 'spotSlots', 'fsTopbar', 'fsMain', 'fsModalBackdrop', 'fsModal', 'fsToast'
  ]) {
    assert.ok(indexHtml.includes(`id="${staticId}"`), `index.html 缺少静态锚点 #${staticId}`);
    assert.ok(bundleCode.includes(`'${staticId}'`) || bundleCode.includes(`"${staticId}"`), `bundle.js 未引用静态锚点 #${staticId}`);
  }
  for (const btnId of [
    'btnDay1AdTool', 'btnRefine', 'btnCollect', 'btnFurnaceMouth', 'btnHoldFreeGrass',
    'btnHoldCredit', 'btnCancelHold', 'btnWagerRefine', 'btnFlipNature', 'btnNavFurnace', 'btnNavCounter',
    'btnOpenCompendiumTop', 'btnEndDayTop', 'btnMoreMenu', 'btnMenuCompendium',
    'btnResetRun', 'btnReturnToMenu', 'btnOpenUpgrades',
    'btnCloseSettlement', 'btnCloseSettlementFurnace', 'btnConfirmEndDay', 'btnCancelEndDay',
    'btnForceEndDay', 'btnCancelRent', 'btnFinishRestart', 'btnExportPlaytestSummary',
    'btnEarlyFinalSubmit', 'btnEarlyFinalSubmitCard', 'btnConfirmEarlyFinal',
    'btnOpeningStart', 'btnCloseCompendium', 'btnCloseToolPopover'
  ]) {
    assert.ok(bundleCode.includes(`id="${btnId}"`), `bundle.js 缺少关键按钮声明 id="${btnId}"`);
    assert.ok(
      bundleCode.includes(`getElementById('${btnId}')`) || bundleCode.includes(`getElementById("${btnId}")`),
      `bundle.js 缺少关键按钮事件绑定 getElementById('${btnId}')`
    );
  }
  for (const legacyId of ['btnBackRoom', 'btnEnterFurnace', 'btnRoomCasket', 'btnRoomCounter', 'btnLocationMenu', 'btnBookMenu', 'btnCloseSettlementRoom', 'btnBackFurnace', 'btnCounterEndDay']) {
    assert.ok(!bundleCode.includes(`id="${legacyId}"`), `bundle.js 不应保留已移除的旧版按钮 id="${legacyId}"`);
  }
  const fullUiHtml = bundleCode + '\n' + indexHtml;
  for (const attr of [
    'data-herb-primer', 'data-tier-pick', 'data-primer-tab', 'data-stock-tab',
    'data-guest-pick', 'data-guest-sell-rack', 'data-desk-sell', 'data-dismiss-banner',
    'data-compendium-tab', 'data-pick-tool', 'data-up', 'data-save-slot'
  ]) {
    assert.ok(fullUiHtml.includes(`${attr}=`), `缺少数据属性渲染 ${attr}`);
    assert.ok(bundleCode.includes(`[${attr}]`), `bundle.js 缺少数据属性选择器 [${attr}]`);
  }
  assert.ok(bundleCode.includes('window.AlchemySimConfig'), 'bundle.js 缺少 window.AlchemySimConfig 只读覆写入口');
  for (const apiName of ['claimDay1AdTool', 'activateSafeBuffer', 'activateRush', 'exportRunSummary']) {
    assert.ok(bundleCode.includes(apiName), `bundle.js 缺少 window.AlchemyFastSim.${apiName}`);
  }
});

check('造物行情保底来客：m_craft 当日必有能收造物的来客', () => {
  const market = { id: 'm_craft', bonus: 0.80, match: () => true };
  const craftPill = { name: '自购造物', nature: 'neutral', craftKind: 'bird', turn: 9, grossValue: 100 };
  for (const day of [2, 8, 14, 20]) {
    const customers = game.customersForDay(day, 5, market, 0, false);
    const craftBuyer = customers.find(c => c.cid.startsWith('craft-buyer-'));
    assert.ok(craftBuyer && game.match(craftBuyer, craftPill), `第 ${day} 天造物行情应至少有一位来客能收造物`);
    assert.equal(craftBuyer.bonusRate, 0.40);
    assert.equal(craftBuyer.minTurn, 9);
    assert.equal(craftBuyer.minValue, 100);
    assert.equal(game.match(craftBuyer, { name: '粗草丹', nature: 'neutral', craftKind: null, turn: 1, grossValue: 1 }), false);
  }
  const plain = { id: 'm_cool', bonus: 0.50, match: () => false };
  assert.ok(!game.customersForDay(8, 5, plain, 0, false).some(c => c.cid.startsWith('craft-buyer-')));
});

check('只读配置钩子：window.AlchemySimConfig 正确覆写终局门槛、重料倍率、基础炸炉与租金且不篡改入参', () => {
  const simConfig = Object.freeze({
    finalTurnReq: 45,
    finalPotencyReq: 90000,
    heavyPotencyMult: 1.705,
    baseExplodeOffset: -0.176,
    rentSchedule: Object.freeze({ 3: 135, 18: 6480 })
  });
  const cfgRuntime = {
    window: {
      AlchemyEconomy: require(path.join(release, 'economy.js')),
      AlchemyCrafts: require(path.join(release, 'crafts.js')),
      AlchemySpotTools: runtime.window.AlchemySpotTools,
      AlchemySimConfig: simConfig
    },
    document: { getElementById: () => null },
    localStorage: { getItem: () => null, setItem() {} },
    Math: Object.create(Math),
    setTimeout: () => 0,
    clearTimeout() {}
  };
  vm.createContext(cfgRuntime);
  vm.runInContext(source.slice(0, entry) + `
    render = renderModal = setTransientFeedback = showToast = playTone = triggerGuestBubble = clearToast = () => {};
    window.cfgTest = {
      reset: () => { state = newGameState(true); return state; },
      start: startPill,
      endDay: () => endDay(true),
      risk: pill => computeProbs(pill).risk.explode,
      match: matchCustomerForPill,
      rent: day => nextRentInfo(day)
    };
  })();`, cfgRuntime);
  const g = cfgRuntime.window.cfgTest;
  const st = g.reset();
  st.day = 4;
  st.coins = 50000;
  assert.equal(g.rent(3).amount, 135);
  assert.equal(g.rent(18).amount, 6480);
  assert.equal(g.start('heavy'), true);
  assert.equal(st.furnace.turn, 10);
  assert.equal(st.furnace.value, Math.round((24 + 9 * 9 + 2.4 * 81 + 0.09 * 729) * 1.08));
  st.furnace.turn = 12; // BREAK_CURVE[12] = 0.505, with -0.176 => 0.329, warm_wood steady * 0.85, heavy * 0.92
  assert.ok(Math.abs(g.risk(st.furnace) - (0.505 - 0.176) * 0.85 * 0.92) < 1e-9);
  assert.equal(g.match({ kind: 'final' }, { turn: 45, grossValue: 100 }), true);
  assert.equal(g.match({ kind: 'final' }, { turn: 10, grossValue: 90000 }), true);
  assert.equal(g.match({ kind: 'final' }, { turn: 44, grossValue: 89999 }), false);
  assert.equal(simConfig.finalTurnReq, 45);
});

check('Phase 3a 局末摘要：精确记录 6 组极简字段且无敏感信息', async () => {
  const state = game.reset();
  state.coins = 50000;
  await game.claimAd();
  const picks = game.getModal().picks;
  game.pickTool(picks[0].id);
  state.day = 4;
  for (let i = 0; i < 3; i++) {
    assert.equal(game.start('heavy'), true);
    values.push(0.99);
    game.step();
    game.collect();
  }
  state.day = 18;
  state.coins = 10000;
  game.endDay();
  const summary = game.exportRunSummary();
  assert.deepEqual(Object.keys(summary).sort(), [
    'day18Coins', 'draftPicks', 'durationSec', 'endDay', 'endReason', 'furnaceStarts', 'heavySurchargeCount'
  ]);
  assert.equal(summary.furnaceStarts, 3);
  assert.equal(summary.heavySurchargeCount, 1);
  assert.deepEqual(Array.from(summary.draftPicks), [picks[0].id]);
  assert.equal(summary.day18Coins, 10000);
  assert.equal(typeof summary.durationSec, 'number');
  assert.equal(summary.endDay, 19);
});

check('V223 Step 03：重料开炉 0 步时禁止收丹，催炼 1 步后可正常收丹', () => {
  const state = start([], 'heavy');
  assert.equal(state.furnace.tier, 'heavy');
  assert.equal(state.furnace.refineCount, 0);
  game.collect();
  assert.ok(state.furnace && !state.furnace.ended, '重料 0 步时 collectPill 不应收丹');
  assert.equal(state.rack.length, 0);
  values.push(0.99);
  game.step();
  assert.equal(state.furnace.refineCount, 1);
  game.collect();
  assert.equal(state.furnace, null);
  assert.equal(state.rack.length, 1);
});

check('V223 Step 03：10 转重料起手时纯阳药力严格大于赤炎、玄阴严格大于寒霜', () => {
  const startHeavyPotency = primerId => {
    const state = game.reset();
    state.day = 4;
    state.coins = 5000;
    state.upgrades.channel = 1;
    state.selectedPrimer = primerId;
    assert.equal(game.start('heavy'), true);
    return game.potency(state.furnace);
  };
  const yangSun = startHeavyPotency('yang_sun');
  const blazeFire = startHeavyPotency('blaze_fire');
  const yinLotus = startHeavyPotency('yin_lotus');
  const frostIce = startHeavyPotency('frost_ice');
  assert.ok(yangSun > blazeFire, `纯阳(${yangSun}) 应严格大于赤炎(${blazeFire})`);
  assert.ok(yinLotus > frostIce, `玄阴(${yinLotus}) 应严格大于寒霜(${frostIce})`);
});

check('V223 Step 03：免费粗草不继承高价主引的 potencyMult', () => {
  const s1 = game.reset();
  s1.upgrades.channel = 1;
  s1.selectedPrimer = 'yang_sun';
  assert.equal(game.start('free_grass'), true);
  assert.equal(s1.furnace.valueFactor, 1.0);
  values = [0.99, 0.3];
  game.step();
  const grassYangPot = game.potency(s1.furnace);

  const s2 = game.reset();
  s2.upgrades.channel = 1;
  s2.selectedPrimer = 'blaze_fire';
  assert.equal(game.start('free_grass'), true);
  assert.equal(s2.furnace.valueFactor, 1.0);
  values = [0.99, 0.3];
  game.step();
  assert.equal(grassYangPot, game.potency(s2.furnace));
});

check('V223 Step 04：余料囊与进货符普通成交永久叠层（最多5层），易宝不叠，跨炉跨天保留，卸下不生效', () => {
  const state = start(['material_pouch', 'stock_talisman']);
  state.furnace = null;
  state.customers = [
    { cid: 'tr', kind: 'treasure', nature: 'warm', minTurn: 1, minValue: 0, fulfilled: false },
    { cid: 'fin', kind: 'final', minTurn: 50, minValue: 100000, fulfilled: false },
    { cid: 'd1', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'd2', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'd3', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'd4', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'd5', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'd6', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
  ];
  state.rack = [
    { name: '易宝丹', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹1', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹2', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹3', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹4', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹5', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '丹6', nature: 'warm', turn: 5, grossValue: 100 },
  ];
  // 易宝成交不叠层
  game.sell(0, 'tr');
  game.closeModal();
  assert.equal(state.pouchRiskStacks, 0);
  assert.equal(state.talismanPotencyStacks, 0);
  // 6 笔普通成交最多叠 5 层
  for (const cid of ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']) game.sell(0, cid);
  assert.equal(state.pouchRiskStacks, 5);
  assert.equal(state.talismanPotencyStacks, 5);
  // 开重料炉验证减炸炉 (0.91^5) 与增药力 (1.10^5) 生效，且开炉与跨天后仍保留
  state.day = 4;
  assert.equal(game.start('heavy'), true);
  assert.equal(state.pouchRiskStacks, 5);
  assert.equal(state.talismanPotencyStacks, 5);
  assert.equal(state.furnace.pouchStacks, 5);
  assert.equal(state.furnace.talismanStacks, 5);
  const baseHeavyRisk = game.risk({ ...state.furnace, pouchStacks: 0 });
  assert.ok(Math.abs(game.risk(state.furnace) - baseHeavyRisk * Math.pow(0.91, 5)) < 1e-9);
  const boostedPotency = game.potency(state.furnace);
  values.push(0.99); game.step();
  game.collect();
  game.endDay();
  game.closeModal();
  assert.equal(state.pouchRiskStacks, 5);
  assert.equal(state.talismanPotencyStacks, 5);
  // 卸下法器后再开炉不再享有叠层
  state.equipped = [];
  assert.equal(game.start('heavy'), true);
  assert.equal(state.furnace.pouchStacks, 0);
  assert.equal(state.furnace.talismanStacks, 0);
  assert.ok(boostedPotency > game.potency(state.furnace) * 1.5);
});

check('V224：市价签满 6 笔普通成交 +6 成/大权重，客契册药性匹配永久叠层（最多4层×0.93）', () => {
  const state = start(['market_tag', 'client_contract']);
  state.furnace = null;
  state.customers = [
    { cid: 'n1', kind: 'demand', nature: null, minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'm1', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'm2', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'm3', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'm4', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'm5', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
  ];
  state.rack = Array.from({ length: 6 }, (_, i) => ({ name: '丹' + i, nature: 'warm', turn: 5, grossValue: 100 }));
  game.sell(0, 'n1');
  assert.equal(state.marketTagSales, 1);
  assert.equal(state.clientContractStacks, 0, '无药性要求不触发客契册叠层');
  for (const cid of ['m1', 'm2', 'm3', 'm4', 'm5']) game.sell(0, cid);
  assert.equal(state.marketTagSales, 6);
  assert.equal(state.clientContractStacks, 4);
  state.day = 4;
  assert.equal(game.start('heavy'), true);
  assert.equal(state.furnace.marketTagActive, true);
  assert.equal(state.furnace.contractStacks, 4);
  const prof = game.profile(state.furnace);
  assert.equal(prof.weights.success, 49 + 6);
  assert.equal(prof.weights.big, 8.2 + 6);
  const baseRisk = game.risk({ ...state.furnace, contractStacks: 0 });
  assert.ok(Math.abs(game.risk(state.furnace) - baseRisk * Math.pow(0.93, 4)) < 1e-9);
});

check('V225：第 12 天必定触发丹会执事独立横幅（含 12-04 台词）且不污染来客栏、不叠同日谣言', () => {
  const state = game.reset();
  state.day = 11;
  state.coins = 50000;
  game.endDay();
  assert.equal(state.day, 12);
  assert.equal(state.imperialPrepSeen, true);
  assert.ok(state.banners.some(b =>
    b.id === 'imperial-prep-12'
    && b.speaker === '丹会执事'
    && b.text.includes('皇帝正在收集长生的仙丹。炼制的轮转，丹药的药力都有很高的要求，你可得注意些。')
  ));
  assert.equal(state.customers.some(c => c.kind === 'notice'), false);
  assert.equal(state.customers.some(c => c.kind === 'rumor'), false);
  const bannerId = 'imperial-prep-12';
  game.dismissBanner(bannerId);
  assert.equal(state.banners.length, 0);
  assert.ok(state.chronicles.some(ch => ch.title && ch.text.includes('皇帝正在收集长生的仙丹')));
});

// V225 专项回归
check('V226：第 1–3 天不可开重料，第 4 天解除声望门槛且名望 5 享灵材 95 折', () => {
  const state = game.reset();
  state.coins = 50000;
  for (const d of [1, 2, 3]) {
    state.day = d;
    assert.equal(game.start('heavy'), false, `第 ${d} 天不应允许开重料`);
  }
  state.day = 4;
  state.rep = 1;
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(28 * 4.2));
  assert.equal(game.start('heavy'), true, '第 4 天名望 1 应允许开重料');
  values.push(0.99);
  game.step();
  game.collect();
  state.rep = 2;
  assert.equal(game.start('heavy'), true, '第 4 天名望 2 应允许开重料');
  values.push(0.99);
  game.step();
  game.collect();
  state.rep = 5;
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(Math.round(Math.round(28 * 0.95) * 4.2) * 1.3));
  state.heavyStartsToday = 0;
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(Math.round(28 * 0.95) * 4.2));
});

check('V225：重料 1 步药力按 1 + 0.55*(1/6) 生效，满 6 步后吃满 1.55×', () => {
  const state = start([], 'heavy');
  // 0 步：有效重料倍率 = 1.0
  const base10 = Math.round((24 + 9 * 9 + 2.4 * 81 + 0.09 * 729) * 1.08);
  assert.equal(state.furnace.value, base10);
  // 第 1 步成功 -> 11 转，refineCount = 1，有效倍率 = 1 + 0.55 * (1/6)
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.refineCount, 1);
  assert.equal(state.furnace.turn, 11);
  const expected1 = Math.round((24 + 9 * 10 + 2.4 * 100 + 0.09 * 1000) * 1.08 * (1 + 0.55 / 6));
  assert.equal(state.furnace.value, expected1);
  // 连续催炼至满 6 步（全部维持，第 6 步触发一次成功重新计算）
  for (let i = 0; i < 4; i++) { values = [0.99, 0.7]; game.step(); }
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.refineCount, 6);
  const t = state.furnace.turn - 1;
  const q = state.furnace.quality;
  const expected6 = Math.round((24 + 9 * t + 2.4 * t * t + 0.09 * t * t * t) * (1 + q * 0.08) * 1.55);
  assert.equal(state.furnace.value, expected6);
});

check('V226 P5：普通客单（demand）、豪客（rich）与大考贵客（milestone-*）统一按全额药力计价，移除 3 倍隐性封顶', () => {
  const state = start(['medicine_seal', 'ash_contract']);
  state.furnace = null;
  const highPill = { name: '高力丹', nature: 'warm', turn: 20, grossValue: 5000, riskPeak: 0.50 };
  const demandBuyer = { cid: 'cust-5-0', kind: 'demand', nature: 'warm', minTurn: 4, minValue: 200, bonusRate: 0.25 };
  const richBuyer = { cid: 'cust-5-2', kind: 'rich', nature: null, minTurn: 20, minValue: 200, bonusRate: 0.25 };
  const milestoneBuyer = { cid: 'milestone-6', arcId: 'special-bai', kind: 'milestone', nature: null, minTurn: 6, minValue: 200, bonusRate: 0.25 };
  const expectedFull = Math.round(5000 * 1.25)
    + Math.round((5000 - 200) * 0.18)
    + Math.round((5000 - 200) * 0.15);
  assert.equal(game.quote(highPill, demandBuyer), expectedFull);
  assert.equal(game.quote(highPill, richBuyer), expectedFull);
  assert.equal(game.quote(highPill, milestoneBuyer), expectedFull);
});

check('V226 P4：合格长生仙丹（64转 OR 180000药力）默认不被普通/豪客/易宝匹配，且 earlyFinalSubmit() 可直接通关', () => {
  const state = game.reset();
  state.day = 10;
  const finalPillTurn = { name: '长生转数丹', nature: 'warm', turn: 64, grossValue: 8000 };
  const finalPillPot = { name: '长生药力丹', nature: 'warm', turn: 24, grossValue: 180000 };
  const notFinal = { name: '差一步丹', nature: 'warm', turn: 63, grossValue: 179999 };
  assert.equal(game.isFinalQualified(finalPillTurn), true);
  assert.equal(game.isFinalQualified(finalPillPot), true);
  assert.equal(game.isFinalQualified(notFinal), false);
  state.rack = [finalPillTurn];
  assert.equal(game.match({ kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50 }, finalPillTurn), false);
  assert.equal(game.match({ kind: 'rich', nature: null, minTurn: 4, minValue: 50 }, finalPillTurn), false);
  assert.equal(game.match({ kind: 'treasure', minTurn: 4 }, finalPillTurn), false);
  assert.equal(game.match({ kind: 'final', minTurn: 64, minValue: 180000 }, finalPillTurn), true);
  assert.equal(game.match({ kind: 'final', minTurn: 64, minValue: 180000 }, finalPillPot), true);
  assert.equal(game.earlyFinalSubmit(), true);
  assert.equal(state.finished, true);
  assert.equal(state.finishOutcome, 'win');
  assert.equal(state.rack.length, 0);
});

check('V225：首日观礼连抽 200 次全部落在 DAY1_STARTER_POOL 内', async () => {
  game.clearMeta();
  const starterSet = new Set(['ward', 'seal', 'phoenix', 'chain', 'stone', 'lucky', 'hearth_pin', 'pulse_ring', 'cooling_tag', 'market_tag']);
  for (let i = 0; i < 200; i++) {
    values = [((i * 37) % 100) / 100, ((i * 53) % 100) / 100, ((i * 71) % 100) / 100];
    const state = game.reset();
    await game.claimAd();
    const picks = game.getModal().picks.map(t => t.id);
    assert.equal(picks.length, 3);
    for (const id of picks) {
      assert.ok(starterSet.has(id), `第 ${i} 次抽到非新人池法器: ${id}`);
      assert.notEqual(id, 'phoenix', '未解锁时首日池不应抽出返生鼎符');
    }
    game.closeModal();
    state.pendingReward = null;
  }
});

check('V225：断续索（无双仪环）维持/受损后下一步 successW + 10，用完清零', () => {
  const state = start(['broken_link']);
  const baseSuccessW = game.profile(state.furnace).weights.success;
  // 维持 -> brokenLinkBoost = true -> successW + 10
  values = [0.99, 0.7];
  game.step();
  assert.equal(state.furnace.brokenLinkBoost, true);
  assert.equal(game.profile(state.furnace).weights.success, baseSuccessW + 10);
  // 下一步成功 -> 用完清零
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.brokenLinkBoost, false);
  assert.equal(game.profile(state.furnace).weights.success, baseSuccessW);
  // 受损 -> brokenLinkBoost = true -> successW + 10
  values = [0.99, 0.99];
  game.step();
  assert.equal(state.furnace.brokenLinkBoost, true);
  assert.equal(game.profile(state.furnace).weights.success, baseSuccessW + 10);
  // 下一步成功 -> 清零
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.brokenLinkBoost, false);
  assert.equal(game.profile(state.furnace).weights.success, baseSuccessW);
});

check('V225 T-01：里程碑贵客统一使用 kind=milestone 且保留 traitRule/traitBonus 词条加价与双幕承接', () => {
  const state = game.reset();
  state.day = 3;
  const custs3 = game.customersForDay(3, 5, { id: 'm_test', bonus: 0, match: () => false });
  const m3 = custs3.find(c => c.kind === 'milestone');
  assert.ok(m3 && m3.arcId === 'special-hua' && m3.arcStage === 1);
  assert.ok(m3.traitRule === 'unscarred' && typeof m3.traitBonus === 'number' && m3.traitBonus > 0);
  state.customers = custs3;
  state.rack = [{ name: '无伤灵丹', nature: 'warm', turn: Math.max(8, m3.minTurn), grossValue: m3.minValue, scars: 0 }];
  const withTrait = game.quote(state.rack[0], m3);
  const withoutTrait = game.quote({ name: '带裂灵丹', nature: 'warm', turn: Math.max(8, m3.minTurn), grossValue: m3.minValue, scars: 1 }, m3);
  assert.equal(withTrait - withoutTrait, m3.traitBonus);

  // 完成第一幕花满堂后，第 12 天第二幕切换为承接台词；未完成则切换为遗憾台词
  state.milestoneArcs['special-hua'].stage1Result = 'done';
  const m12Done = game.customersForDay(12, 5, { id: 'm_test', bonus: 0, match: () => false }, 0, false, { milestoneArcs: state.milestoneArcs }).find(c => c.kind === 'milestone');
  assert.ok(m12Done && m12Done.arcStage === 2);
  assert.ok(m12Done.intro.includes('上回托您的福'));

  state.milestoneArcs['special-hua'].stage1Result = 'fail';
  const m12Fail = game.customersForDay(12, 5, { id: 'm_test', bonus: 0, match: () => false }, 0, false, { milestoneArcs: state.milestoneArcs }).find(c => c.kind === 'milestone');
  assert.ok(m12Fail && m12Fail.arcStage === 2);
  assert.notEqual(m12Fail.intro, m12Done.intro);
  assert.ok(m12Fail.intro.includes('上回我自己顶上台'));

  // 第 2/5/8 天结束结算时应生成次日贵客拜帖预告，第 18 天生成终考 3 日倒计时提醒
  const sPrev = game.reset();
  sPrev.coins = 50000;
  sPrev.day = 2;
  sPrev.customers = [];
  game.endDay();
  assert.ok(sPrev.lastDaySummary.nextMilestoneNotice.includes('花满堂'));
  sPrev.day = 5;
  sPrev.customers = [];
  game.endDay();
  assert.ok(sPrev.lastDaySummary.nextMilestoneNotice.includes('白小七'));
  sPrev.day = 8;
  sPrev.customers = [];
  game.endDay();
  assert.ok(sPrev.lastDaySummary.nextMilestoneNotice.includes('高全'));
  sPrev.day = 18;
  sPrev.customers = [];
  game.endDay();
  assert.ok(sPrev.lastDaySummary.imperialCountdownNotice.includes('64 转'));
  assert.ok(sPrev.lastDaySummary.imperialCountdownNotice.includes('免租冲仙丹'));
});

check('V226：赊账每日限 2 次，每次记账 50 文且不扣名望，次日重置', () => {
  const state = game.reset();
  state.rep = 1;
  state.coins = 0;
  state.furnace = null;
  assert.equal(state.creditUsesToday, 0);
  assert.equal(game.start('regular', true), true);
  assert.equal(state.rep, 1);
  assert.equal(state.creditUsesToday, 1);
  assert.equal(state.debtCoins, 50);
  game.collect();
  assert.equal(game.start('regular', true), true);
  assert.equal(state.rep, 1);
  assert.equal(state.creditUsesToday, 2);
  assert.equal(state.debtCoins, 100);
  game.collect();
  assert.equal(game.start('regular', true), false);
  assert.equal(state.creditUsesToday, 2);
  assert.equal(state.debtCoins, 100);
  assert.equal(state.furnace, null);
  assert.equal(state.finished, false);
  game.endDay();
  assert.equal(state.creditUsesToday, 0);
});

check('V225 T-05 & 队列排序：第 21 天京使固定置顶且队列按 终考>贵客>换宝客>普通客 排序', () => {
  game.reset();
  const custs21 = game.customersForDay(21, 10, { id: 'm_test', bonus: 0, match: () => false });
  assert.equal(custs21[0].cid, 'imperial-final');
  assert.equal(custs21[0].kind, 'final');
  assert.equal(custs21.some(c => c.kind === 'treasure'), false, '第 21 天不应生成换宝客');

  const shuffled = [
    { cid: 'd', kind: 'demand' },
    { cid: 't', kind: 'treasure' },
    { cid: 'm', kind: 'milestone' },
    { cid: 'f', kind: 'final' },
  ];
  const sorted = game.sortQueue(shuffled);
  assert.deepEqual(sorted.map(c => c.kind), ['final', 'milestone', 'treasure', 'demand']);
});

check('V226 P3 换宝客改制：第 2 天免费换宝（4 转），第 4 天起转为高价法器行商且保持流派倾斜', () => {
  const milestoneArcs = new Set(Object.values(game.milestones).map(m => m.arcId));
  const treasureIds = new Set(game.treasureGuests.map(g => g.id));
  for (const id of treasureIds) assert.equal(milestoneArcs.has(id), false, `${id} 不应与贵客池重叠`);

  game.reset();
  const neutralMarket = { id: 'm_test', bonus: 0, match: () => false };
  // 第 2 天固定焦半仙，免费低门槛换宝（4 转）
  const d2 = game.customersForDay(2, 5, neutralMarket);
  const t2 = d2.find(c => c.kind === 'treasure');
  assert.ok(t2 && t2.name === '焦半仙' && t2.minTurn === 4 && t2.isToolShop === false);

  // 第 4 天起换宝客改制为高价法器行商（isToolShop = true）
  const t6 = game.customersForDay(6, 5, neutralMarket, 0, false, { lastTreasureDay: 3 }).find(c => c.kind === 'treasure');
  assert.ok(t6 && t6.isToolShop === true);
  const t12 = game.customersForDay(12, 5, neutralMarket, 0, false, { lastTreasureDay: 9 }).find(c => c.kind === 'treasure');
  assert.ok(t12 && t12.isToolShop === true);
  const t17 = game.customersForDay(17, 5, neutralMarket, 0, false, { lastTreasureDay: 14 }).find(c => c.kind === 'treasure');
  assert.ok(t17 && t17.isToolShop === true);

  // 流派倾斜抽池：第 1、2 槽优先主修流派，第 3 槽补充池（返回法器定义对象数组）
  const picks = game.pickTiltedTools('special-jiao');
  assert.equal(picks.length, 3);
  const jiaoSchools = new Set(game.treasureGuests.find(g => g.id === 'special-jiao').schools);
  const primaryMatches = picks.filter(t => jiaoSchools.has(game.toolSchool[t.id]));
  assert.ok(primaryMatches.length >= 2, `焦半仙应至少给出 2 件主修流派法器，实际 ${picks.map(t => t.id).join(',')}`);

  // 前 3 顺位至少每 2~3 天触发 1 位换宝客（如第 2 天成交后，第 5 天必来第 2 位）
  const sCadence = game.reset();
  sCadence.day = 2;
  sCadence.lastTreasureDay = 2;
  sCadence.coins = 50000;
  for (const targetDay of [3, 4]) {
    sCadence.day = targetDay - 1;
    sCadence.customers = [];
    game.endDay();
  }
  if (!sCadence.customers.some(c => c.kind === 'treasure')) {
    sCadence.day = 4;
    sCadence.customers = [];
    game.endDay();
    assert.ok(sCadence.customers.some(c => c.kind === 'treasure'), '第 5 天间隔满 3 天时必生成换宝客');
  }
});

check('V225 断档兜底、存档迁移、甲/乙等结局与角色尾声', () => {
  const sBroke = game.reset();
  sBroke.day = 5;
  sBroke.coins = 10;
  sBroke.rep = 1;
  sBroke.freeGrassUsedDay = 5;
  sBroke.rack = [];
  sBroke.furnace = null;
  sBroke.creditUsesToday = 0;
  assert.equal(game.isExtremeBrokeState(), false);
  sBroke.creditUsesToday = 2;
  assert.equal(game.isExtremeBrokeState(), true);

  // V223 存档迁移：view:'room' -> 'furnace'，pendingPill 归入 rack，老数字引导步数迁移，旧告示入横幅
  const slotKey = game.saveSlotKey();
  game.setStored(slotKey, JSON.stringify({
    version: 3,
    day: 3,
    view: 'room',
    coins: 300,
    rep: 5,
    slots: 3,
    equipped: ['ward'],
    unlocked: ['ward'],
    rack: [],
    pendingPill: { name: '遗留丹', nature: 'warm', turn: 6, grossValue: 120 },
    customers: [
      { cid: 'notice-old', kind: 'notice', name: '旧告示', tag: '坊间告示', intro: '旧通知内容', fulfilled: false },
      { cid: 'd1', kind: 'demand', name: '普通客', minTurn: 1, minValue: 20, fulfilled: false },
    ],
    tutorial: { active: true, step: 2 },
  }));
  const migrated = game.loadState();
  assert.equal(migrated.view, 'furnace');
  assert.equal(migrated.pendingPill, undefined);
  assert.equal(migrated.rack.length, 1);
  assert.equal(migrated.rack[0].name, '遗留丹');
  assert.equal(migrated.tutorial.step, '6');
  assert.equal(migrated.customers.some(c => c.kind === 'notice'), false);
  assert.ok(migrated.banners.some(b => b.id === 'notice-old'));

  game.setStored(slotKey, JSON.stringify({
    version: 3,
    day: 4,
    view: 'room',
    customers: [],
    tutorial: { active: true, step: 1 },
  }));
  const migratedDay4 = game.loadState();
  assert.equal(migratedDay4.tutorial.active, false);
  assert.equal(migratedDay4.tutorial.step, 'done');
  game.setStored(slotKey, null);

  // 乙等：第 21 天直接交付京使 vs 甲等：第 15 天提前献丹
  const sB = game.reset();
  sB.day = 21;
  sB.rack = [{ name: '长生丹', nature: 'warm', turn: 64, grossValue: 180000 }];
  sB.customers = [{ cid: 'imperial-final', kind: 'final', name: '京使', minTurn: 64, minValue: 180000, fulfilled: false }];
  game.sell(0, 'imperial-final');
  assert.equal(sB.finished, true);
  assert.ok(sB.finishReason.startsWith('乙等'));

  const sA = game.reset();
  sA.day = 15;
  sA.milestoneArcs['special-hua'].stage1Result = 'done';
  sA.milestoneArcs['special-bai'].stage1Result = 'done';
  sA.treasureMet['special-jiao'] = true;
  const ep = game.epilogues();
  assert.ok(ep.length >= 1 && ep.length <= 2);
  sA.rack = [{ name: '长生丹', nature: 'warm', turn: 64, grossValue: 180000 }];
  assert.equal(game.earlyFinalSubmit(), true);
  assert.ok(sA.finishReason.startsWith('甲等'));
});

check('平性贵客按药性、转数与药力双门槛验货，前夜拜帖写明平性', () => {
  for (const [day, turn, val] of [[12, 14, 900], [15, 18, 1800]]) {
    const s = game.reset();
    s.day = day - 1;
    game.endDay();
    const guest = s.customers.find(c => c.kind === 'milestone');
    assert.match(s.lastDaySummary.nextMilestoneNotice, /平性/);
    assert.equal(game.match(guest, { turn, nature: 'neutral', grossValue: val }), true);
    assert.equal(game.match(guest, { turn, nature: 'neutral', grossValue: val - 1 }), false);
    for (const nature of ['warm', 'cool']) assert.equal(game.match(guest, { turn, nature, grossValue: val }), false);
    assert.equal(game.match(guest, { turn: turn - 1, nature: 'neutral', grossValue: val }), false);
  }
});

check('器铺掌柜第5天必到，丹器与高转丹均可按拜帖交付', () => {
  for (const id of ['m_craft', 'm_warm']) {
    const buyers = game.customersForDay(5,5,{id},0,false).filter(c=>c.isCraftBuyer);
    assert.equal(buyers.length,1);
    const c = buyers[0];
    assert.ok(game.match(c, {craftKind:'bird',turn:1,grossValue:30}));
    assert.ok(game.match(c, {turn:c.minTurn,grossValue:30}));
    assert.ok(!game.match(c, {turn:c.minTurn-1,grossValue:300}));
  }
});

check('V226：首次欠租不扣名望，差额记账进入次日，再欠一次封灶关张', () => {
  for (const rep of [1, 2, 3]) {
    const s = game.reset();
    Object.assign(s, { day: 3, rep, coins: 50 });
    game.endDay();
    assert.equal(s.rep, rep);
    assert.equal(s.finished, false);
    assert.equal(s.day, 4);
    assert.equal(s.misses, 1);
    assert.equal(s.debtCoins, 100);
    Object.assign(s, { day: 6, coins: 50 });
    game.endDay();
    assert.equal(s.finished, true);
    assert.match(s.finishReason, /再欠铺租/);
  }
});

check('日结列明实际支出、余钱和声望，前堂回礼仅能收取一次', () => {
  const s=game.reset();
  game.start('regular');
  s.furnace=null;
  game.endDay();
  assert.equal(s.lastDaySummary.spent,28);
  assert.equal(s.lastDaySummary.balance,52);
  s.day=15;
  s.coins=5100;
  s.customers=game.customersForDay(15,5,s.market,0,false);
  s.customers.find(c=>c.kind==='milestone').fulfilled=true;
  game.endDay();
  assert.equal(s.lastDaySummary.spent,5000);
  assert.equal(s.lastDaySummary.rep,1);
  const b=s.banners.find(b=>b.gift);
  assert.ok(b);
  game.dismissBanner(b.id);
  game.dismissBanner(b.id);
  assert.equal(s.coins,115);
  assert.equal(s.chronicles.filter(c=>c.title===b.title).length,1);
});

check('旧档平性订单、当天账本与未领来信恢复', () => {
  const s = game.reset();
  s.day = 12;
  s.customers = game.customersForDay(12,5,s.market,0,false);
  const hua = s.customers.find(c => c.kind === 'milestone');
  hua.nature = null;
  s.todaySummary = {earned:45,sold:1};
  s.banners = [{id:'letter-15',gift:15,title:'来信',text:'回礼'}];
  game.setStored(game.saveSlotKey(),JSON.stringify(s));
  const loaded = game.loadState();
  assert.equal(loaded.customers.find(c=>c.kind==='milestone').nature,'neutral');
  assert.equal(loaded.todaySummary.partial,true);
  assert.equal(loaded.todaySummary.earned,45);
  game.dismissBanner('letter-15');
  const after=game.loadState();
  game.dismissBanner('letter-15');
  assert.equal(after.coins,95);
  assert.equal(after.banners.length,0);
});

check('后日谈给实际换宝客留位，未成交的贵客不挤掉成交者', () => {
  const s=game.reset();
  s.milestoneArcs['special-hua'].stage1Result='fail';
  s.milestoneArcs['special-bai'].stage1Result='fail';
  s.milestoneArcs['imperial-gao'].stage1Result='done';
  s.treasureMet['special-cui']=true;
  const names=game.epilogues().map(n=>n.name).join(' ');
  assert.match(names,/高全/);
  assert.match(names,/崔抱卷/);
});

// ================= V226 核心系统五项重构（P1 ~ P5 + 局外传承）专项校验 =================

check('V226 P2：移除第 21 天死铺租，第 19–21 天免租冲仙丹且不再预告 22,000 铺租', () => {
  for (const [day, expectedDay, expectedAmount] of [
    [1, 3, 150], [3, 3, 150], [4, 6, 380], [9, 9, 850], [12, 12, 1800], [15, 15, 5000], [18, 18, 11500]
  ]) {
    const r = game.nextRent(day);
    assert.equal(r.targetDay, expectedDay);
    assert.equal(r.amount, expectedAmount);
    assert.equal(r.noMoreRent, false);
  }
  for (const day of [19, 20, 21]) {
    const r = game.nextRent(day);
    assert.equal(r.targetDay, null);
    assert.equal(r.amount, 0);
    assert.equal(r.noMoreRent, true);
  }
  const s = game.reset();
  s.day = 19;
  s.coins = 50;
  game.endDay();
  assert.equal(s.day, 20);
  assert.equal(s.coins, 50);
  assert.equal(s.misses, 0);
});

check('V226 P1：炉符仅绑在单颗丹药上，开新炉归零、收丹保留、回炉续炼继承且不重复领余火/缓冲，支持旧档迁移', () => {
  const s = start([], 'regular');
  assert.equal(s.furnace.ritualCharge, 0);
  assert.equal(s.ritualCharge, undefined);
  // 连续 3 步催炼：仅当前丹药 ritualCharge 递增
  for (let i = 0; i < 3; i++) {
    values = [0.99, 0.3];
    game.step();
  }
  assert.equal(s.furnace.ritualCharge, 3);
  const pillId = s.furnace.id;
  const savedTurn = s.furnace.turn;
  const savedFactor = s.furnace.valueFactor;
  const savedCost = s.furnace.costPaid;
  const savedRefineCount = s.furnace.refineCount;
  const savedYuanPool = s.furnace.yuanPool;
  game.collect();
  assert.equal(s.rack.length, 1);
  assert.equal(s.rack[0].ritualCharge, 3);

  // 新开另一炉：新丹从 0 符起，不继承前丹炉符
  assert.equal(game.start('regular'), true);
  assert.equal(s.furnace.ritualCharge, 0);
  // 免费粗草不充能（收丹腾空后试一次）
  values = [0.99, 0.7];
  game.step();
  game.collect();
  assert.equal(game.start('free_grass'), true);
  values = [0.99, 0.7];
  game.step();
  assert.equal(s.furnace.ritualCharge, 0);
  game.collect();

  // 放置余火/转数/缓冲陷阱，验证回炉续炼不重复领取、不扣铜钱、不变更 tier
  s.ashCarry = 888;
  s.ashTurnCarry = 5;
  s.nextRiskBuffer = 3;
  const coinsBefore = s.coins;
  assert.equal(game.reforge(0), true);
  assert.equal(s.coins, coinsBefore);
  assert.equal(s.ashCarry, 888);
  assert.equal(s.ashTurnCarry, 5);
  assert.equal(s.nextRiskBuffer, 3);
  assert.equal(s.furnace.id, pillId);
  assert.equal(s.furnace.turn, savedTurn);
  assert.equal(s.furnace.tier, 'regular');
  assert.equal(s.furnace.valueFactor, savedFactor);
  assert.equal(s.furnace.costPaid, savedCost);
  assert.equal(s.furnace.refineCount, savedRefineCount);
  assert.equal(s.furnace.yuanPool, savedYuanPool);
  assert.equal(s.furnace.ritualCharge, 3);
  assert.equal(s.furnace.ended, false);
  assert.equal(s.furnace.grossValue, undefined);

  // 同一颗丹药冲刺清零后可继续 0 -> 9 多轮充能
  s.furnace.ritualCharge = 9;
  assert.equal(game.canUseRitual(), true);
  values = [0.7, 0.7, 0.7, 0.7, 0.7];
  assert.equal(game.rush(), true);
  assert.equal(s.furnace.ritualCharge, 0);
  values = [0.99, 0.7];
  game.step();
  assert.equal(s.furnace.ritualCharge, 1);

  // 造物与满百转丹禁止回炉
  game.collect();
  s.rack.push({ name: '鸟造物', craftKind: 'bird', turn: 5, grossValue: 100 });
  s.rack.push({ name: '百转丹', nature: 'warm', turn: 100, grossValue: 99999 });
  assert.equal(game.reforge(s.rack.length - 2), false);
  assert.equal(game.reforge(s.rack.length - 1), false);

  // 旧存档迁移：顶层 ritualCharge 仅迁移一次到当前 furnace
  const key = game.saveSlotKey();
  const legacySave = game.reset();
  assert.equal(game.start('regular'), true);
  delete legacySave.furnace.ritualCharge;
  legacySave.ritualCharge = 7;
  game.setStored(key, JSON.stringify(legacySave));
  const migrated = game.loadState();
  assert.equal(migrated.furnace.ritualCharge, 7);
  assert.equal(migrated.ritualCharge, undefined);
  game.setStored(key, null);
});

check('V226 P3：法器万级三档定价、递增加价、高价行商购买/好丹全额抵价与旧法器 55% 典当', () => {
  game.clearMeta();
  const ranges = { common: [5000, 10000], core: [15000, 30000], legendary: [30000, 50000] };
  for (const t of runtime.window.AlchemySpotTools) {
    assert.ok(ranges[t.tier], `${t.id} 缺少合法品阶 tier`);
    const [lo, hi] = ranges[t.tier];
    assert.ok(t.price >= lo && t.price <= hi, `${t.id} 基础价格 ${t.price} 超出 ${t.tier} 区间 [${lo}, ${hi}]`);
  }

  const s = game.reset();
  s.day = 8;
  s.rep = 3;
  s.repRewardsClaimed = [6, 8, 10];
  s.coins = 100000;
  const shopCust = {
    cid: 'treasure-8', treasureId: 'special-jiao', name: '焦半仙', kind: 'treasure',
    isToolShop: true, shopPicks: ['stone', 'ward', 'phoenix'], rerollCount: 0, fulfilled: false
  };
  s.customers = [shopCust];

  // 首件普通档无加价，且不推高后续核心/传说档涨价：stone = 7500，toolsBoughtCount 保持 0
  assert.equal(game.getToolBuyPrice('stone'), 7500);
  assert.equal(game.buyToolFromShop('treasure-8', 'stone', -1), true);
  assert.equal(s.coins, 100000 - 7500);
  assert.equal(s.toolsBoughtCount, 0);
  assert.ok(s.equipped.includes('stone'));

  // 购买核心档前价格不涨：ward 仍为 16000
  assert.equal(game.getToolBuyPrice('ward'), 16000);
  const shopCust2 = {
    cid: 'treasure-11', treasureId: 'special-qin', name: '秦玉蝉', kind: 'treasure',
    isToolShop: true, shopPicks: ['ward', 'chain', 'phoenix'], rerollCount: 0, fulfilled: false
  };
  s.customers = [shopCust2];
  // 展架放入一颗高药力成品丹，按 药力 × 名望倍率（rep=3 -> 1.1）全额抵扣货款（10000 * 1.1 = 11000）
  s.market = { id: 'test', bonus: 0, match: () => false };
  s.rack = [{ name: '抵价好丹', nature: 'warm', turn: 24, grossValue: 10000 }];
  const tradeVal = game.pillTradeInValue(s.rack[0]);
  assert.equal(tradeVal, 11000);
  const coinsBeforeTrade = s.coins;
  assert.equal(game.buyToolFromShop('treasure-11', 'ward', 0), true);
  assert.equal(s.rack.length, 0);
  assert.equal(s.coins, coinsBeforeTrade - (16000 - 11000));
  assert.equal(s.toolsBoughtCount, 1);

  // 核心档购入后触发 ×1.35 递增加价（取百位整数）：phoenix 36000 * 1.35 = 48600
  assert.equal(game.getToolBuyPrice('phoenix'), Math.round((36000 * 1.35) / 100) * 100);

  // 丹药市价高于法器价格时直接成交且消耗该丹（不扣额外铜钱）
  const shopCust3 = {
    cid: 'treasure-14', treasureId: 'special-cui', name: '崔抱卷', kind: 'treasure',
    isToolShop: true, shopPicks: ['failed_contract', 'ember_tray', 'cooling_tag'], rerollCount: 0, fulfilled: false
  };
  s.customers = [shopCust3];
  s.rack = [{ name: '超值珍丹', nature: 'warm', turn: 35, grossValue: 50000 }];
  const coinsBeforeOver = s.coins;
  assert.equal(game.buyToolFromShop('treasure-14', 'failed_contract', 0), true);
  assert.equal(s.rack.length, 0);
  assert.equal(s.coins, coinsBeforeOver);

  // 普通档典当按 75% 返还，核心/传说档按 55% 返还
  assert.equal(game.getToolPawnPrice('stone'), Math.round(7500 * 0.75));
  const coinsBeforePawn = s.coins;
  assert.equal(game.getToolPawnPrice('ward'), Math.round(16000 * 0.55));
  assert.equal(game.pawnTool('ward'), true);
  assert.equal(s.equipped.includes('ward'), false);
  assert.equal(s.coins, coinsBeforePawn + 8800);
  const coinsBeforeCommonPawn = s.coins;
  assert.equal(game.pawnTool('stone'), true);
  assert.equal(s.coins, coinsBeforeCommonPawn + Math.round(7500 * 0.75));
});

check('V226 P5：普通客按天数双卡转数与药力，豪客分轨为高转豪客与高药力豪客', () => {
  game.clearMeta();
  game.reset();
  const neutralMarket = { id: 'm_test', bonus: 0, match: () => false };

  // 普通客分阶段转数阶梯：Day 1-6 (2-6转), Day 7-13 (8-16转), Day 14-21 (18-28转)
  for (const [day, lo, hi] of [[2, 2, 6], [6, 2, 6], [7, 8, 16], [13, 8, 16], [14, 18, 28], [20, 18, 28]]) {
    values = [0.99, 0.99, 0.99, 0.99];
    const custs = game.customersForDay(day, 5, neutralMarket, 0, false);
    const demands = custs.filter(c => c.kind === 'demand' && !c.isCraftBuyer);
    assert.ok(demands.length >= 1, `第 ${day} 天应有普通客`);
    for (const d of demands) {
      assert.ok(d.minTurn >= lo && d.minTurn <= hi, `第 ${day} 天普通客转数 ${d.minTurn} 应在 [${lo}, ${hi}]`);
      assert.ok(d.minValue >= 30, `第 ${day} 天普通客药力门槛应同步匹配`);
    }
  }

  // 豪客交替双轨：偶数日高转豪客（中期 20+ 转、后期 35+ 转），奇数日高药力豪客（中期 3000+、后期 15000+）
  values = [0.01, 0.01, 0.01];
  const rMidTurn = game.customersForDay(10, 8, neutralMarket, 1, false).find(c => c.kind === 'rich');
  assert.ok(rMidTurn && rMidTurn.richTrack === 'turn' && rMidTurn.minTurn >= 20);
  values = [0.01, 0.01, 0.01];
  const rLateTurn = game.customersForDay(16, 8, neutralMarket, 1, false).find(c => c.kind === 'rich');
  assert.ok(rLateTurn && rLateTurn.richTrack === 'turn' && rLateTurn.minTurn >= 35);
  values = [0.01, 0.01, 0.01];
  const rMidPot = game.customersForDay(9, 8, neutralMarket, 1, false).find(c => c.kind === 'rich');
  assert.ok(rMidPot && rMidPot.richTrack === 'potency' && rMidPot.minValue >= 3000);
  values = [0.01, 0.01, 0.01];
  const rLatePot = game.customersForDay(17, 8, neutralMarket, 1, false).find(c => c.kind === 'rich');
  assert.ok(rLatePot && rLatePot.richTrack === 'potency' && rLatePot.minValue >= 15000);
});

check('V226 P4 局外传承：独立键 nta_spot_meta_v1 结算累加与 7 项传承效果生效', () => {
  game.clearMeta();
  // 模拟一局通关结算传承点
  const s1 = game.reset();
  s1.day = 15;
  s1.stats.maxTurn = 64;
  s1.stats.totalRevenue = 25000;
  s1.rack = [{ name: '长生仙丹', nature: 'warm', turn: 64, grossValue: 50000 }];
  assert.equal(game.earlyFinalSubmit(), true);
  const meta1 = game.getMeta();
  assert.ok(meta1.legacyPoints > 0 && meta1.runsCompleted === 1);
  assert.ok(game.getStored('nta_spot_meta_v1'), '应持久化至 nta_spot_meta_v1');

  // 充入足够传承点，购买全部 7 类传承并逐一验证效果
  const boosted = { ...meta1, legacyPoints: 3000 };
  game.setStored('nta_spot_meta_v1', JSON.stringify(boosted));
  for (const id of ['reroll_unlock', 'slot6_unlock', 'start_coins', 'start_coins', 'free_reroll', 'base_potency', 'high_turn_guard', 'tool_discount']) {
    const res = game.buyMetaUpgrade(id);
    assert.equal(res.ok, true, `购买传承 ${id} 应成功`);
  }

  const s2 = game.reset();
  // start_coins 2 级：80 + 300 = 380
  assert.equal(s2.coins, 380);
  // slot6_unlock：第 6 槽局内售价 12000 文
  s2.slots = 5;
  s2.coins = 11999;
  game.buyUpgrade('slot');
  assert.equal(s2.slots, 5);
  s2.coins = 12000;
  game.buyUpgrade('slot');
  assert.equal(s2.slots, 6);
  // tool_discount 1 级 (-5%)：stone 7500 * 0.95 = 7125 -> 7100
  assert.equal(game.getToolBuyPrice('stone'), 7100);
  // free_reroll + reroll_unlock：首重随 0 文，次重随 1000 文
  const shop = {
    cid: 'treasure-8', treasureId: 'special-jiao', name: '焦半仙', kind: 'treasure',
    isToolShop: true, shopPicks: ['stone', 'ward', 'phoenix'], rerollCount: 0, fulfilled: false
  };
  s2.customers = [shop];
  s2.coins = 5000;
  assert.equal(game.getShopRerollCost(shop), 0);
  assert.equal(game.rerollToolShop('treasure-8'), true);
  assert.equal(s2.coins, 5000);
  assert.equal(game.getShopRerollCost(shop), 1000);
  assert.equal(game.rerollToolShop('treasure-8'), true);
  assert.equal(s2.coins, 4000);
  assert.equal(game.getShopRerollCost(shop), 2000);
  // high_turn_guard 1 级 (-2% @ 30转+) & base_potency 1 级 (+5%)
  s2.coins = 5000;
  assert.equal(game.start('regular'), true);
  assert.equal(s2.furnace.value, Math.round(24 * 1.05));
  s2.furnace.turn = 30;
  const guardedRisk = game.risk(s2.furnace);
  game.clearMeta();
  const bareRisk = game.risk(s2.furnace);
  assert.ok(Math.abs((bareRisk - guardedRisk) - 0.02) < 1e-9, `30转炸炉率应降低 2%，实测差值 ${bareRisk - guardedRisk}`);
});

// ================= V226 名望系统方案二改造、动态贺礼与去 0.58 专项校验 =================

check('V226 名望纯正向：开局 1 级、仅豪客/贵客 +1、旧档兼容不降级', () => {
  const s = game.reset();
  assert.equal(s.rep, 1);
  assert.equal(s.todaySummary.openingRep, 1);
  assert.equal(s.creditUsesToday, 0);

  // 普通客即使交 10 转+ 丹也不加名望
  s.furnace = null;
  s.customers = [
    { cid: 'd10', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'tr', kind: 'treasure', nature: null, minTurn: 4, minValue: 0, bonusRate: 0, fulfilled: false },
    { cid: 'r1', kind: 'rich', nature: null, minTurn: 4, minValue: 50, bonusRate: 0.45, fulfilled: false },
    { cid: 'm1', kind: 'milestone', nature: 'warm', minTurn: 4, minValue: 50, bonusRate: 0.5, fulfilled: false },
  ];
  s.rack = [
    { name: '普通十转', nature: 'warm', turn: 12, grossValue: 200 },
    { name: '换宝丹', nature: 'warm', turn: 6, grossValue: 100 },
    { name: '豪客丹', nature: 'warm', turn: 6, grossValue: 100 },
    { name: '贵客丹', nature: 'warm', turn: 6, grossValue: 100 },
  ];
  game.sell(0, 'd10');
  assert.equal(s.rep, 1);
  // 第 2 天换宝客成交不加名望
  game.sell(0, 'tr');
  game.closeModal();
  assert.equal(s.rep, 1);
  // 豪客与里程碑贵客各 +1
  game.sell(0, 'r1');
  assert.equal(s.rep, 2);
  game.sell(0, 'm1');
  assert.equal(s.rep, 3);

  // 第 4 天法器行商购入不加名望
  s.day = 4;
  s.coins = 50000;
  s.customers = [{
    cid: 'treasure-4', treasureId: 'special-jiao', name: '焦半仙', kind: 'treasure',
    isToolShop: true, shopPicks: ['stone', 'ward', 'phoenix'], rerollCount: 0, fulfilled: false
  }];
  assert.equal(game.buyToolFromShop('treasure-4', 'stone', -1), true);
  assert.equal(s.rep, 3);

  // 旧档兼容：rep=0 归一化为 1，rep=5 保持 5
  const key = game.saveSlotKey();
  const save0 = game.reset();
  save0.rep = 0;
  delete save0.creditUsesToday;
  game.setStored(key, JSON.stringify(save0));
  const loaded0 = game.loadState();
  assert.equal(loaded0.rep, 1);
  assert.equal(loaded0.creditUsesToday, 0);

  const save5 = game.reset();
  save5.rep = 5;
  game.setStored(key, JSON.stringify(save5));
  const loaded5 = game.loadState();
  assert.equal(loaded5.rep, 5);
  game.setStored(key, null);
});

check('V226 豪客概率溢出：低名望不再禁豪客，高名望可同日迎来双豪客（一转一向一药力向）', () => {
  const neutralMarket = { id: 'm_test', bonus: 0, match: () => false };
  // 低名望 rep=1，roll 极小值仍可出现豪客
  values = [0.01];
  const lowRepCusts = game.customersForDay(4, 1, neutralMarket, 0, false);
  assert.ok(lowRepCusts.some(c => c.kind === 'rich'), '名望 1 时不应禁止豪客');

  // 高名望 day=10, rep=9, plaque=2: richChance = 0.65 + 0.65 + 0.30 = 1.60
  values = [0.1, 0.1];
  const highRepCusts = game.customersForDay(10, 9, neutralMarket, 2, false);
  const richList = highRepCusts.filter(c => c.kind === 'rich');
  assert.equal(richList.length, 2, '溢出概率应触发第 2 位豪客');
  assert.deepEqual(new Set(richList.map(c => c.richTrack)), new Set(['turn', 'potency']));
  assert.notEqual(richList[0].name, richList[1].name);
  assert.notEqual(richList[0].portrait, richList[1].portrait);
});

check('V226 动态贺礼：6/8/10 档随法器数与升级总级数缩放，且跨档一次补领', () => {
  const s = game.reset();
  s.furnace = null;
  s.equipped = [];
  s.slots = 3;
  s.upgrades = { furnaceSpeed: 0, plaque: 0, channel: 0 };
  assert.equal(game.calcRepMilestoneGift(6), 400);
  assert.equal(game.calcRepMilestoneGift(8), 1200);
  assert.equal(game.calcRepMilestoneGift(10), 3000);

  // 2 件法器 + 3 级扩建（slot+1, speed+1, plaque+1）=> 系数 1 + 0.70 + 0.75 = 2.45
  s.equipped = ['stone', 'ward'];
  s.slots = 4;
  s.upgrades = { furnaceSpeed: 1, plaque: 1, channel: 0 };
  const expected6 = Math.round((400 * 2.45) / 100) * 100;   // 1000
  const expected8 = Math.round((1200 * 2.45) / 100) * 100;  // 2900
  const expected10 = Math.round((3000 * 2.45) / 100) * 100; // 7400
  assert.equal(game.calcRepMilestoneGift(6), expected6);
  assert.equal(game.calcRepMilestoneGift(8), expected8);
  assert.equal(game.calcRepMilestoneGift(10), expected10);

  // 跨档补领：从 rep=10 一次性发放 6/8/10 全部三档
  const beforeCoins = s.coins;
  s.rep = 10;
  s.repRewardsClaimed = [];
  assert.equal(game.checkRepToolMilestone(), true);
  assert.deepEqual(Array.from(s.repRewardsClaimed), [6, 8, 10]);
  assert.equal(s.coins, beforeCoins + expected6 + expected8 + expected10);
  assert.equal(game.checkRepToolMilestone(), false);
});

check('V226 去 0.58 压价：pillTradeInValue 精确等于 药力×名望倍率，pillMarketQuote 无 0.58', () => {
  const s = game.reset();
  assert.equal(game.pillTradeInValue(null), 0);
  s.market = { id: 'test', bonus: 0, match: () => false };
  const pill = { name: '测价丹', nature: 'warm', turn: 10, grossValue: 1000 };
  const buyer = { cid: 'b', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  for (const [rep, mult] of [[1, 1.0], [3, 1.1], [6, 1.25], [9, 1.4]]) {
    s.rep = rep;
    assert.equal(game.repTierInfo(rep).mult, mult);
    assert.equal(game.pillTradeInValue(pill), Math.max(1, Math.round(1000 * mult)));
    assert.equal(game.quote(pill, buyer), Math.round(1000 * mult));
  }
});

check('前堂独立摆件槽：前堂器械安放 counterTools 不占炉前槽且正常生效，旧存档自动迁移', () => {
  const s = game.reset();
  s.market = { id: 'test', bonus: 0, match: () => false };
  const pill = { name: '测价丹', nature: 'warm', turn: 10, grossValue: 1000 };
  const buyer = { cid: 'b', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  const baseQuote = game.quote(pill, buyer);
  const basePrice = game.price('warm_wood', 'regular');
  s.counterTools = ['cooling_tag', 'material_scale'];
  assert.equal(s.equipped.length, 0);
  assert.equal(game.quote(pill, buyer), Math.round(baseQuote * 1.1));
  assert.equal(game.price('warm_wood', 'regular'), Math.max(1, Math.round(basePrice * 0.75)));

  // 旧存档迁移：equipped 里的前堂器械自动挪进 counterTools，炼丹法器留在 equipped
  const key = game.saveSlotKey();
  const legacy = game.reset();
  legacy.equipped = ['ward', 'cooling_tag', 'market_tag', 'medicine_seal'];
  delete legacy.counterTools;
  legacy.reserve = [];
  game.setStored(key, JSON.stringify(legacy));
  const loaded = game.loadState();
  assert.deepEqual(Array.from(loaded.equipped), ['ward']);
  assert.deepEqual(Array.from(loaded.counterTools), ['cooling_tag', 'market_tag']);
  assert.deepEqual(Array.from(loaded.reserve), ['medicine_seal']);
  game.setStored(key, null);
});

check('换宝客分货架出货：固定 2 件炉前 + 1 件前堂，候选不足时自动补足', () => {
  game.clearMeta();
  const s = game.reset();
  for (const gid of ['special-jiao', 'special-qin', 'special-cui']) {
    const cust = { cid: `t-${gid}`, treasureId: gid, kind: 'treasure', isToolShop: true, shopPicks: null };
    const picks = game.ensureToolShopPicks(cust);
    assert.equal(picks.length, 3, `${gid} 应出 3 件`);
    const furnaceCnt = picks.filter(t => !game.isCounterTool(t.id)).length;
    const counterCnt = picks.filter(t => game.isCounterTool(t.id)).length;
    assert.equal(furnaceCnt, 2, `${gid} 应含 2 件炉前法器，实际 ${picks.map(t => t.id).join(',')}`);
    assert.equal(counterCnt, 1, `${gid} 应含 1 件前堂器械，实际 ${picks.map(t => t.id).join(',')}`);
  }

  // 当已持有全部前堂器械时，自动由炉前池补足 3 件
  s.counterTools = runtime.window.AlchemySpotTools.filter(t => game.isCounterTool(t.id)).map(t => t.id);
  const picksFallback = game.pickTiltedTools('special-qin');
  assert.equal(picksFallback.length, 3);
  assert.equal(picksFallback.filter(t => !game.isCounterTool(t.id)).length, 3);
});

check('V226 新增 4 件炉前法器：聚符炉、连锋镜、锻器锤、衡火秤', () => {
  game.clearMeta();
  // 1. 聚符炉 rite_censer：大成/维持额外 +1 充能，不超过 9 格，免炸冲刺期间不触发
  const s1 = start(['rite_censer']);
  Object.assign(s1.furnace, { turn: 5, ritualCharge: 2 });
  values = [0.99, 0.01]; // big
  assert.equal(game.step(), 'big');
  assert.equal(s1.furnace.ritualCharge, 4, '大成应共充能 +2');
  values = [0.99, 0.80]; // hold
  assert.equal(game.step(), 'hold');
  assert.equal(s1.furnace.ritualCharge, 6, '维持应共充能 +2');
  s1.furnace.ritualCharge = 8;
  values = [0.99, 0.80]; // hold
  game.step();
  assert.equal(s1.furnace.ritualCharge, 9, '充能上限为 9');
  s1.furnace.ritualCharge = 0;
  s1.furnace.ritualSafe = 2;
  values = [0.01]; // big during rush
  assert.equal(game.step(), 'big');
  assert.equal(s1.furnace.ritualCharge, 0, '免炸冲刺期间聚符炉不充能');

  // 2. 连锋镜 rush_mirror：冲刺步数 5->6（极速丹炉 7->8），冲刺期间成功/大成按 preStepValue*12% 攒余火
  const s2 = start(['rush_mirror']);
  Object.assign(s2.furnace, { turn: 10, value: 1000, yuanHigh: 1e9, yuanNode: 1, ritualCharge: 9, ritualSafe: 0 });
  const expectedPool = Math.round(1000 * 0.12);
  values = Array(20).fill(0.3); // success throughout
  s2.furnace.ritualSafe = 1;
  game.step();
  assert.equal(s2.furnace.yuanPool, expectedPool, '冲刺成功应按基础药力 12% 攒余火');
  s2.furnace.ritualSafe = 0;
  s2.furnace.ritualCharge = 9;
  s2.furnace.turn = 10;
  s2.furnace.yuanNode = 1;
  s2.furnace.yuanPool = 0;
  values = Array(30).fill(0.3);
  const baseRushTurn = s2.furnace.turn;
  assert.equal(game.rush(), true);
  assert.equal(s2.furnace.turn, baseRushTurn + 6, '连锋镜应将默认 5 步冲刺增至 6 步');
  s2.upgrades.furnaceSpeed = 1;
  s2.furnace.ritualCharge = 9;
  s2.furnace.ritualSafe = 0;
  s2.furnace.turn = 10;
  values = Array(30).fill(0.3);
  assert.equal(game.rush(), true);
  assert.equal(s2.furnace.turn, 18, '极速丹炉下连锋镜应将 7 步冲刺增至 8 步');

  // 3. 锻器锤 forge_hammer：丹器炸炉率 ×0.78 且大成权重 +12，普通丹无效
  const s3 = start([]);
  Object.assign(s3.furnace, { turn: 12, craftKind: null });
  const normalRiskBase = game.risk(s3.furnace);
  const normalBigBase = game.profile(s3.furnace).weights.big;
  s3.equipped = ['forge_hammer'];
  assert.ok(Math.abs(game.risk(s3.furnace) - normalRiskBase) < 1e-9);
  assert.equal(game.profile(s3.furnace).weights.big, normalBigBase);
  s3.furnace.craftKind = 'lion';
  assert.ok(Math.abs(game.risk(s3.furnace) - normalRiskBase * 0.78) < 1e-9);
  assert.equal(game.profile(s3.furnace).weights.big, normalBigBase + 12);

  // 4. 衡火秤 ember_scale：维持叠层上限 2，下次成功/大成消耗全部层数使 valueFactor *= 1 + 0.22 * stacks
  const s4 = start(['ember_scale']);
  Object.assign(s4.furnace, { turn: 10, valueFactor: 1.0, emberScaleStacks: 0 });
  values = [0.99, 0.80, 0.99, 0.80, 0.99, 0.80]; // 3 holds
  assert.equal(game.step(), 'hold');
  assert.equal(s4.furnace.emberScaleStacks, 1);
  assert.equal(game.step(), 'hold');
  assert.equal(s4.furnace.emberScaleStacks, 2);
  assert.equal(game.step(), 'hold');
  assert.equal(s4.furnace.emberScaleStacks, 2, '蓄势上限 2 层');
  values = [0.99, 0.30]; // success
  assert.equal(game.step(), 'success');
  assert.equal(s4.furnace.emberScaleStacks, 0, '成功应消耗全部层数');
  assert.ok(Math.abs(s4.furnace.valueFactor - 1.44) < 1e-9, `2 层蓄势应 ×1.44，实际 ${s4.furnace.valueFactor}`);
});

check('V226 新增 4 件前堂器械：风向铃、金字匾、招客簿、陈香坛', () => {
  game.clearMeta();
  // 均属于前堂器械
  for (const id of ['market_bell', 'gold_plaque', 'guest_ledger', 'cellar_jar']) {
    assert.equal(game.isCounterTool(id), true, `${id} 应归入前堂器械`);
  }

  // 1. 风向铃 market_bell：顺行情加价翻倍，逆行情普通售丹 +5%
  const s1 = game.reset();
  s1.rep = 1;
  s1.market = { id: 'm_warm', bonus: 0.45, match: p => p.nature === 'warm' };
  const warmPill = { name: '热丹', nature: 'warm', turn: 8, grossValue: 1000 };
  const coolPill = { name: '寒丹', nature: 'cool', turn: 8, grossValue: 1000 };
  const warmBuyer = { cid: 'bw', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  const coolBuyer = { cid: 'bc', kind: 'demand', nature: 'cool', minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  s1.counterTools = ['market_bell'];
  assert.equal(game.quote(warmPill, warmBuyer), Math.round(1000 * (1 + 0.45 * 2)));
  assert.equal(game.quote(coolPill, coolBuyer), Math.round(1000 * (1 + 0.05)));

  // 2. 金字匾 gold_plaque：名望倍率增益 ×1.5，每日首笔 18 转+ 成交额外 +1 名望
  const s2 = game.reset();
  s2.day = 10;
  s2.rep = 6; // baseRepMult = 1.25 -> 1 + 0.25 * 1.5 = 1.375
  s2.repRewardsClaimed = [6, 8, 10];
  s2.market = { id: 'test', bonus: 0, match: () => false };
  s2.counterTools = ['gold_plaque'];
  const p18a = { name: '十八转甲', nature: 'warm', turn: 18, grossValue: 1000 };
  const p18b = { name: '十八转乙', nature: 'warm', turn: 18, grossValue: 1000 };
  const dA = { cid: 'da', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  const dB = { cid: 'db', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  assert.equal(game.quote(p18a, dA), Math.round(1000 * 1.375));
  s2.customers = [dA, dB];
  s2.rack = [p18a, p18b];
  game.sell(0, 'da');
  assert.equal(s2.rep, 7, '当日首笔 18 转+ 成交应额外 +1 名望');
  game.sell(0, 'db');
  assert.equal(s2.rep, 7, '同日第二笔 18 转+ 不重复加名望');
  s2.day = 11;
  const p18c = { name: '十八转丙', nature: 'warm', turn: 18, grossValue: 1000 };
  const dC = { cid: 'dc', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  s2.customers = [dC];
  s2.rack = [p18c];
  game.sell(0, 'dc');
  assert.equal(s2.rep, 8, '次日首笔 18 转+ 再次 +1 名望');

  // 3. 招客簿 guest_ledger：普通客最低转数 -2（最低 1 转），豪客/贵客不变；每日首次免费刷新换宝客
  const s3 = game.reset();
  s3.day = 8;
  s3.coins = 5000;
  s3.counterTools = ['guest_ledger'];
  const lowDemand = { cid: 'ld', kind: 'demand', nature: 'warm', minTurn: 5, minValue: 50, bonusRate: 0, fulfilled: false };
  const min1Demand = { cid: 'm1d', kind: 'demand', nature: 'warm', minTurn: 2, minValue: 50, bonusRate: 0, fulfilled: false };
  const richGuest = { cid: 'rg', kind: 'rich', nature: null, minTurn: 10, minValue: 50, bonusRate: 0.45, fulfilled: false };
  assert.equal(game.match(lowDemand, { nature: 'warm', turn: 3, grossValue: 100 }), true);
  assert.equal(game.match(lowDemand, { nature: 'warm', turn: 2, grossValue: 100 }), false);
  assert.equal(game.match(min1Demand, { nature: 'warm', turn: 1, grossValue: 100 }), true);
  assert.equal(game.match(richGuest, { nature: 'warm', turn: 8, grossValue: 100 }), false);
  const shop = { cid: 'ts', treasureId: 'special-jiao', name: '焦半仙', kind: 'treasure', isToolShop: true, shopPicks: ['stone', 'ward', 'cooling_tag'], rerollCount: 0, fulfilled: false };
  s3.customers = [shop];
  assert.equal(game.canRerollToolShop(), true);
  assert.equal(game.getShopRerollCost(shop), 0);
  assert.equal(game.rerollToolShop('ts'), true);
  assert.equal(s3.coins, 5000, '招客簿每日首次刷新应免费');
  assert.equal(game.canRerollToolShop(), false, '未解锁传承重随时，同日用完免费刷新后不可再免费刷');
  s3.day = 9;
  assert.equal(game.canRerollToolShop(), true, '次日招客簿恢复免费刷新');

  // 4. 陈香坛 cellar_jar：隔夜留存每多 1 日 +8%，最多叠 3 日（+24%），不限每日首枚
  const s4 = game.reset();
  s4.day = 10;
  s4.rep = 1;
  s4.market = { id: 'test', bonus: 0, match: () => false };
  s4.counterTools = ['cellar_jar'];
  const dBuyer = { cid: 'cb', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false };
  assert.equal(game.quote({ name: '今日丹', nature: 'warm', turn: 5, grossValue: 1000, collectedDay: 10 }, dBuyer), 1000);
  assert.equal(game.quote({ name: '隔1日', nature: 'warm', turn: 5, grossValue: 1000, collectedDay: 9 }, dBuyer), 1080);
  assert.equal(game.quote({ name: '隔2日', nature: 'warm', turn: 5, grossValue: 1000, collectedDay: 8 }, dBuyer), 1160);
  assert.equal(game.quote({ name: '隔3日', nature: 'warm', turn: 5, grossValue: 1000, collectedDay: 7 }, dBuyer), 1240);
  assert.equal(game.quote({ name: '隔5日', nature: 'warm', turn: 5, grossValue: 1000, collectedDay: 5 }, dBuyer), 1240);
  // 同日第二枚隔夜丹同样享受加成（不限首枚）
  const dBuyer2 = { cid: 'cb2', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false };
  s4.customers = [dBuyer, dBuyer2];
  s4.rack = [
    { name: '陈丹一', nature: 'warm', turn: 5, grossValue: 1000, collectedDay: 7 },
    { name: '陈丹二', nature: 'warm', turn: 5, grossValue: 1000, collectedDay: 8 }
  ];
  const coins0 = s4.coins;
  game.sell(0, 'cb');
  game.sell(0, 'cb2');
  assert.equal(s4.coins, coins0 + 1240 + 1160);
});

check('V226 局外法器解锁：未解锁不进商店/选器，条件达成即时解锁，兼容旧存档', () => {
  // 旧 meta 存档不含 unlockedTools 字段时向后兼容
  game.setStored('nta_spot_meta_v1', JSON.stringify({ version: 1, legacyPoints: 10, totalEarned: 10, runsCompleted: 1, upgrades: {} }));
  const compatMeta = game.getMeta();
  assert.deepEqual(Array.from(compatMeta.unlockedTools), []);

  game.clearMeta();
  const lockedIds = ['rush_mirror', 'ember_scale', 'gold_plaque', 'guest_ledger'];
  const defaultOpenIds = ['rite_censer', 'forge_hammer', 'broker_scale', 'cellar_jar'];
  for (const id of defaultOpenIds) assert.equal(game.isToolUnlocked(id), true, `${id} 应默认开放`);
  for (const id of lockedIds) assert.equal(game.isToolUnlocked(id), false, `${id} 初始应未解锁`);

  // 未解锁法器不会出现在换宝客货单与奖励选器中
  const s = game.reset();
  for (let i = 0; i < 40; i++) {
    const cust = { cid: `t-${i}`, treasureId: ['special-jiao', 'special-qin', 'special-cui'][i % 3], kind: 'treasure', isToolShop: true, shopPicks: null };
    const picks = game.ensureToolShopPicks(cust);
    for (const p of picks) assert.ok(!lockedIds.includes(p.id), `未解锁法器 ${p.id} 不应出现在商店`);
    game.openToolPickModal('测试', '测试', lockedIds.concat(defaultOpenIds));
    const mPicks = game.getModal().picks;
    for (const p of mPicks) assert.ok(!lockedIds.includes(p.id), `未解锁法器 ${p.id} 不应出现在奖励选器`);
    game.closeModal();
  }

  // 1. 单局累计开启免炸冲刺满 3 次 -> 解锁 rush_mirror
  const sRush = start([]);
  for (let i = 0; i < 3; i++) {
    sRush.furnace.ritualCharge = 9;
    sRush.furnace.ritualSafe = 0;
    sRush.furnace.turn = 5;
    values = Array(30).fill(0.3);
    assert.equal(game.rush(), true);
  }
  assert.equal(game.isToolUnlocked('rush_mirror'), true);
  assert.ok(game.getMeta().unlockedTools.includes('rush_mirror'));

  // 2. 单炉连续 6 步未受损 -> 解锁 ember_scale
  const sStreak = start([]);
  Object.assign(sStreak.furnace, { turn: 5, safeStreak: 5 });
  values = [0.99, 0.3];
  assert.equal(game.step(), 'success');
  assert.equal(game.isToolUnlocked('ember_scale'), true);

  // 3. 单局名望达 6 -> 解锁 gold_plaque
  const sRep = game.reset();
  sRep.rep = 5;
  sRep.customers = [{ cid: 'r6', kind: 'rich', nature: null, minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false }];
  sRep.rack = [{ name: '升望丹', nature: 'warm', turn: 5, grossValue: 100 }];
  game.sell(0, 'r6');
  assert.equal(sRep.rep, 6);
  assert.equal(game.isToolUnlocked('gold_plaque'), true);

  // 4. 单局累计普通售丹满 12 笔 -> 解锁 guest_ledger
  const sSold = game.reset();
  sSold.stats.sold = 11;
  sSold.customers = [{ cid: 's12', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false }];
  sSold.rack = [{ name: '第十二丹', nature: 'warm', turn: 5, grossValue: 100 }];
  game.sell(0, 's12');
  assert.equal(sSold.stats.sold, 12);
  assert.equal(game.isToolUnlocked('guest_ledger'), true);
});

// ================= V226 阶段 2：16 件新法器与 28 件解锁树专项校验 =================

check('阶段2 炉前法器：符息铃乘算降炸、冲锋砧收尾爆发、引灵印冲刺加转与余温护盾', () => {
  game.clearMeta();
  // 符息铃 talisman_bell：0/5/9 格按 1 - 0.02*charge 乘算，冲刺清零后恢复原风险
  const s1 = start([]);
  Object.assign(s1.furnace, { turn: 12, ritualCharge: 0 });
  const bareRisk = game.risk(s1.furnace);
  s1.equipped = ['talisman_bell'];
  assert.ok(Math.abs(game.risk(s1.furnace) - bareRisk) < 1e-9);
  s1.furnace.ritualCharge = 5;
  assert.ok(Math.abs(game.risk(s1.furnace) - bareRisk * 0.90) < 1e-9);
  s1.furnace.ritualCharge = 9;
  assert.ok(Math.abs(game.risk(s1.furnace) - bareRisk * 0.82) < 1e-9);
  values = Array(10).fill(0.7);
  assert.equal(game.rush(), true);
  assert.equal(s1.furnace.ritualCharge, 0);
  assert.ok(Math.abs(game.risk(s1.furnace) - bareRisk) < 1e-9);

  // 冲锋砧 rush_anvil + 引灵印 spark_seal
  const s2 = start(['rush_anvil', 'spark_seal']);
  Object.assign(s2.furnace, { turn: 10, valueFactor: 1.0, ritualSafe: 2, sparkShield: false });
  // 冲刺第 1 步（非末步）维持：引灵印额外 +1 转
  values = [0.7];
  assert.equal(game.step(), 'hold');
  assert.equal(s2.furnace.turn, 11);
  assert.equal(s2.furnace.sparkShield, false);
  // 冲刺末步（ritualSafe=1）成功：基础 +1 + 冲锋砧 +2 + 引灵印 +1 = +4 转，valueFactor *= 1.35，结束获余温护盾
  values = [0.3];
  assert.equal(game.step(), 'success');
  assert.equal(s2.furnace.turn, 15);
  assert.ok(Math.abs(s2.furnace.valueFactor - 1.35) < 1e-9);
  assert.equal(s2.furnace.sparkShield, true);
  // 冲刺外风险减半，执行 1 次有险催炼后消耗
  s2.equipped = [];
  const noShieldRisk = game.risk({ ...s2.furnace, sparkShield: false });
  assert.ok(Math.abs(game.risk(s2.furnace) - noShieldRisk * 0.5) < 1e-9);
  values = [0.99, 0.7];
  game.step();
  assert.equal(s2.furnace.sparkShield, false);
  // 引灵印冲刺中受损不额外 +1 转
  s2.equipped = ['spark_seal'];
  s2.furnace.ritualSafe = 2;
  const turnBeforeDmg = s2.furnace.turn;
  values = [0.99];
  assert.equal(game.step(), 'damage');
  assert.equal(s2.furnace.turn, Math.max(1, turnBeforeDmg - 1));
});

check('阶段2 炉前法器：阴阳扇翻药性、寒髓灯连稳上限5次、炽阳核热丹大成爆发', () => {
  game.clearMeta();
  // 阴阳扇 yin_yang_fan
  const s1 = start(['yin_yang_fan']);
  assert.equal(s1.furnace.nature, 'warm');
  assert.equal(game.flipNature(), true);
  assert.equal(s1.furnace.nature, 'cool');
  assert.ok(Math.abs(s1.furnace.valueFactor - 1.15) < 1e-9);
  assert.equal(game.flipNature(), false, '单炉限翻 1 次');
  s1.furnace.nature = 'neutral';
  s1.furnace.yinYangFlipped = false;
  assert.equal(game.flipNature(), false, '平性丹不可翻');

  // 寒髓灯 frost_core
  const s2 = start(['frost_core']);
  s2.furnace.nature = 'cool';
  s2.furnace.valueFactor = 1.0;
  // 连 2 步未受损触发第 1 次
  values = [0.99, 0.3, 0.99, 0.7];
  game.step();
  assert.equal(s2.furnace.frostCoreCount, 0);
  game.step();
  assert.equal(s2.furnace.frostCoreCount, 1);
  assert.ok(Math.abs(s2.furnace.valueFactor - 1.08) < 1e-9);
  // 再 1 步维持后受损：重置连击计数，但保留已得药力倍数
  values = [0.99, 0.7, 0.99, 0.99];
  game.step();
  assert.equal(s2.furnace.frostCoreStreak, 1);
  const fBeforeDmg = s2.furnace.valueFactor;
  game.step();
  assert.equal(s2.furnace.frostCoreStreak, 0);
  assert.equal(s2.furnace.frostCoreCount, 1);
  assert.ok(s2.furnace.valueFactor > 0 && Math.abs(s2.furnace.valueFactor - fBeforeDmg * 0.72) < 1e-9);
  // 连续触发至上限 5 次后不再累加
  for (let i = 0; i < 12; i++) {
    values = [0.99, 0.7];
    game.step();
  }
  assert.equal(s2.furnace.frostCoreCount, 5);

  // 炽阳核 blazing_core
  const s3 = start(['blazing_core']);
  Object.assign(s3.furnace, { nature: 'warm', turn: 15, valueFactor: 1.0 });
  const r = game.risk(s3.furnace);
  const tiers = Math.floor((r * 100 + 1e-9) / 10);
  assert.ok(tiers >= 2, '15 转热丹应至少满 2 档炸炉率');
  values = [0.99, 0.01]; // big
  assert.equal(game.step(), 'big');
  assert.equal(s3.furnace.turn, 18, '大成基础 +2 转 + 炽阳核 +1 转 = +3 转');
  assert.ok(Math.abs(s3.furnace.valueFactor - (1 + 0.05 * tiers) * 1.11) < 1e-9);
});

check('阶段2 炉前法器：九转镜无伤翻倍/带伤跳转、血玉釜 18 转压转暴涨药力、险运骰高险改判', () => {
  game.clearMeta();
  // 九转镜：无伤翻倍
  const s1 = start(['nine_fold_mirror']);
  Object.assign(s1.furnace, { turn: 8, scars: 0, yuanNode: 0, yuanPool: 100, yuanBonus: 0, yuanHigh: 1e9 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(s1.furnace.turn, 9);
  assert.equal(s1.furnace.yuanBonus, 200);
  // 九转镜：带伤额外 +2 转且不重复触发同一节点
  Object.assign(s1.furnace, { turn: 17, scars: 1, yuanNode: 1, yuanPool: 100, yuanBonus: 0, yuanHigh: 1e9 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(s1.furnace.turn, 20);
  assert.equal(s1.furnace.yuanNode, 2);

  // 血玉釜 blood_jade：18 转起大成不加转，按 delta * 2.4 折算 valueFactor 并攒 30% 余火
  const s2 = start(['blood_jade']);
  Object.assign(s2.furnace, { turn: 18, valueFactor: 1.0, yuanPool: 0, yuanNode: 2, yuanHigh: 1e9 });
  const beforePot = s2.furnace.value;
  const calc = (turn, q, factor) => {
    const t = turn - 1;
    return Math.round((24 + 9 * t + 2.4 * t * t + 0.09 * t * t * t) * (1 + q * 0.08) * factor);
  };
  values = [0.99, 0.01]; // big
  assert.equal(game.step(), 'big');
  assert.equal(s2.furnace.turn, 18, '18 转起血玉釜大成不增加转数');
  const b0 = calc(18, 2, 1.0);
  const h0 = calc(20, 2, 1.11);
  const expectedFactor = (b0 + (h0 - b0) * 2.4) / b0;
  assert.ok(Math.abs(s2.furnace.valueFactor - expectedFactor) < 1e-6);
  assert.equal(s2.furnace.yuanPool, Math.round(beforePot * 0.30));

  // 险运骰 gamble_dice
  const s3 = start(['gamble_dice']);
  Object.assign(s3.furnace, { turn: 15 });
  assert.ok(game.risk(s3.furnace) >= 0.25);
  values = [0.99, 0.70, 0.2]; // hold -> 0.2 < 0.5 -> big
  assert.equal(game.step(), 'big');
  values = [0.99, 0.70, 0.8]; // hold -> 0.8 >= 0.5 -> damage
  assert.equal(game.step(), 'damage');
  // 冲刺期间不触发险运骰
  s3.furnace.ritualSafe = 2;
  values = [0.70];
  assert.equal(game.step(), 'hold');
});

check('阶段2 炉前法器：淬疤刀、灵坯匣、镇器心收丹与下炉惩罚', () => {
  game.clearMeta();
  // 淬疤刀 scar_blade
  const s1 = start(['scar_blade']);
  Object.assign(s1.furnace, { turn: 12, value: 1000, valueFactor: 1.0, scars: 3 });
  game.collect();
  assert.equal(s1.rack[0].grossValue, Math.round(1000 * 1.54));
  assert.equal(game.start('regular'), true);
  Object.assign(s1.furnace, { turn: 12, scars: 0 });
  const penRisk = game.risk(s1.furnace);
  s1.furnace.scarBladePenaltySteps = 0;
  const cleanRisk = game.risk(s1.furnace);
  assert.ok(Math.abs(penRisk - cleanRisk * 1.06) < 1e-9);
  s1.furnace.scarBladePenaltySteps = 3;
  // 免炸步不消耗惩罚步数
  s1.furnace.ritualSafe = 1;
  values = [0.7];
  game.step();
  assert.equal(s1.furnace.scarBladePenaltySteps, 3);
  // 有险步消耗 1 次
  values = [0.99, 0.7];
  game.step();
  assert.equal(s1.furnace.scarBladePenaltySteps, 2);

  // 灵坯匣 spirit_mold + 镇器心 kiln_heart
  const s2 = start(['spirit_mold', 'kiln_heart']);
  Object.assign(s2.furnace, { craftKind: 'lion', turn: 18, value: 1000, valueFactor: 1.0, scars: 2, spiritMoldStacks: 2, yuanPool: 1000, yuanBonus: 0, yuanNode: 2, yuanHigh: 1e9 });
  values = [0.99, 0.01]; // big -> spiritMoldStacks = 3
  assert.equal(game.step(), 'big');
  assert.equal(s2.furnace.spiritMoldStacks, 3);
  const valBeforeCollect = s2.furnace.value;
  const poolBeforeCollect = s2.furnace.yuanPool;
  game.collect();
  const craft = s2.rack[0];
  assert.equal(craft.scars, 1, '灵坯匣应免计 1 层伤痕');
  assert.equal(craft.kilnHeartForged, true);
  assert.equal(craft.grossValue, Math.round(valBeforeCollect * 1.25) + Math.min(12000, Math.round(poolBeforeCollect * 1.2)));
  const buyer = { cid: 'cb', kind: 'demand', nature: null, minTurn: 1, minValue: 100, bonusRate: 0, fulfilled: false };
  s2.market = { id: 'test', bonus: 0, match: () => false };
  assert.equal(game.quote(craft, buyer), Math.round(craft.grossValue * 1.25));
});

check('阶段2 前堂器械：倒爷秤、玉算盘、贵宾帖、镇店账', () => {
  game.clearMeta();
  // 1. 倒爷秤 broker_scale：明日行情切日转正，隔夜顺行情 +16%
  const s1 = game.reset();
  s1.day = 5;
  s1.counterTools = ['broker_scale'];
  const expectedToday = s1.tomorrowMarket.id;
  s1.customers = [];
  game.endDay();
  assert.equal(s1.day, 6);
  assert.equal(s1.market.id, expectedToday, '切日时明日行情应准确转为今日行情');
  s1.market = { id: 'm_warm', bonus: 0.45, match: p => p.nature === 'warm' };
  const wb = { cid: 'wb', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false };
  assert.equal(game.quote({ name: '隔夜热丹', nature: 'warm', turn: 6, grossValue: 1000, collectedDay: 5 }, wb), Math.round(1000 * 1.45 * 1.16));
  assert.equal(game.quote({ name: '当日热丹', nature: 'warm', turn: 6, grossValue: 1000, collectedDay: 6 }, wb), Math.round(1000 * 1.45));

  // 2. 玉算盘 abacus_jade：展架留丹 >=1 (+14%)，商店购价 -12% 向下取整
  const s2 = game.reset();
  s2.counterTools = ['abacus_jade'];
  s2.market = { id: 'test', bonus: 0, match: () => false };
  const dBuyer = { cid: 'db', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false };
  s2.rack = [{ name: '丹1', nature: 'warm', turn: 6, grossValue: 1000 }, { name: '丹2', nature: 'warm', turn: 6, grossValue: 1000 }];
  assert.equal(game.quote(s2.rack[0], dBuyer), 1140);
  s2.rack = [{ name: '丹1', nature: 'warm', turn: 6, grossValue: 1000 }];
  assert.equal(game.quote(s2.rack[0], dBuyer), 1000);
  assert.equal(game.getToolBuyPrice('stone'), Math.max(1, Math.floor(7500 * 0.88)));

  // 3. 贵宾帖 vip_token：额外追加 1 位豪客且所有豪客 bonusRate +0.15，热/寒/丹器成交每日首笔 +1 名望
  const s3 = game.reset();
  s3.day = 8;
  s3.rep = 1;
  s3.market = { id: 'test', bonus: 0, match: () => false };
  const baseRichCount = game.customersForDay(8, 1, s3.market, 0, false, { hasVipToken: false }).filter(c => c.kind === 'rich').length;
  s3.counterTools = ['vip_token'];
  const vipCusts = game.customersForDay(8, 1, s3.market, 0, false);
  const vipRich = vipCusts.filter(c => c.kind === 'rich');
  assert.equal(vipRich.length, baseRichCount + 1, '贵宾帖应额外追加 1 位豪客');
  for (const r of vipRich) assert.ok(r.bonusRate >= 0.60, `豪客 bonusRate 应提高 0.15，实际 ${r.bonusRate}`);
  s3.customers = [
    { cid: 'w1', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'w2', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false }
  ];
  s3.rack = [
    { name: '热丹1', nature: 'warm', turn: 6, grossValue: 100 },
    { name: '热丹2', nature: 'warm', turn: 6, grossValue: 100 }
  ];
  game.sell(0, 'w1');
  assert.equal(s3.rep, 2);
  game.sell(0, 'w2');
  assert.equal(s3.rep, 2, '贵宾帖每日限 1 次额外名望');

  // 4. 镇店账 seal_ledger：切日茶水费 300/枚（上限 1200）、+1 名望、展陈每多 1 日 +10%（上限 3 日）
  const s4 = game.reset();
  s4.day = 10;
  s4.rep = 1;
  s4.coins = 500;
  s4.counterTools = ['seal_ledger'];
  s4.market = { id: 'test', bonus: 0, match: () => false };
  s4.rack = Array.from({ length: 5 }, (_, i) => ({ name: '高转丹' + i, nature: 'warm', turn: 18, grossValue: 1000, collectedDay: 10 }));
  s4.customers = [];
  game.endDay();
  assert.equal(s4.day, 11);
  assert.equal(s4.coins, 500 + 1200, '5 枚 18 转+ 丹药茶水费应封顶 1200 文');
  assert.equal(s4.rep, 2, '切日存在 18 转+ 丹药应额外 +1 名望');
  const sb = { cid: 'sb', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false };
  assert.equal(game.quote({ name: '陈1', nature: 'warm', turn: 18, grossValue: 1000, collectedDay: 10 }, sb), 1100);
  assert.equal(game.quote({ name: '陈3', nature: 'warm', turn: 18, grossValue: 1000, collectedDay: 8 }, sb), 1300);
  assert.equal(game.quote({ name: '陈5', nature: 'warm', turn: 18, grossValue: 1000, collectedDay: 6 }, sb), 1300);
});

check('阶段2 成就解锁树代表性校验：断续索/玉算盘/归险尺/镇器心/镇店账等', () => {
  game.clearMeta();
  // broken_link：单炉连成 4 次（无需双仪环）
  const s1 = start([]);
  values = [0.99, 0.3, 0.99, 0.3, 0.99, 0.3, 0.99, 0.3];
  for (let i = 0; i < 4; i++) game.step();
  assert.equal(game.isToolUnlocked('broken_link'), true);

  // abacus_jade：商店购满 3 件（含普通档）
  const s2 = game.reset();
  s2.coins = 200000;
  for (const [idx, tid] of [[0, 'stone'], [1, 'talisman_bell'], [2, 'spirit_mold']]) {
    const cid = `ts-${idx}`;
    s2.customers = [{ cid, treasureId: 'special-jiao', name: '焦半仙', kind: 'treasure', isToolShop: true, shopPicks: [tid], rerollCount: 0, fulfilled: false }];
    assert.equal(game.buyToolFromShop(cid, tid, -1), true);
  }
  assert.equal(game.isToolUnlocked('abacus_jade'), true);

  // risk_ruler：余火 >= 800 跨过九转节点
  const s3 = start([]);
  Object.assign(s3.furnace, { turn: 8, yuanNode: 0, yuanPool: 850, yuanHigh: 1e9 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(game.isToolUnlocked('risk_ruler'), true);

  // kiln_heart：炼成单件药力 >= 800 丹器
  const s4 = start([]);
  Object.assign(s4.furnace, { craftKind: 'bird', turn: 10, value: 900, yuanBonus: 0 });
  game.collect();
  assert.equal(game.isToolUnlocked('kiln_heart'), true);

  // seal_ledger：累计售出 3 枚隔夜丹
  const s5 = game.reset();
  s5.day = 10;
  s5.customers = [
    { cid: 'o1', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'o2', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false },
    { cid: 'o3', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50, bonusRate: 0, fulfilled: false }
  ];
  s5.rack = [
    { name: '隔1', nature: 'warm', turn: 5, grossValue: 100, collectedDay: 9 },
    { name: '隔2', nature: 'warm', turn: 5, grossValue: 100, collectedDay: 9 },
    { name: '隔3', nature: 'warm', turn: 5, grossValue: 100, collectedDay: 8 }
  ];
  game.sell(0, 'o1');
  game.sell(0, 'o2');
  game.sell(0, 'o3');
  assert.equal(game.isToolUnlocked('seal_ledger'), true);

  // yin_yang_fan：热寒各售 2 枚
  const s6 = game.reset();
  s6.customers = [
    { cid: 'h1', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false },
    { cid: 'h2', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false },
    { cid: 'c1', kind: 'demand', nature: 'cool', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false },
    { cid: 'c2', kind: 'demand', nature: 'cool', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false }
  ];
  s6.rack = [
    { name: '热1', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '热2', nature: 'warm', turn: 5, grossValue: 100 },
    { name: '寒1', nature: 'cool', turn: 5, grossValue: 100 },
    { name: '寒2', nature: 'cool', turn: 5, grossValue: 100 }
  ];
  game.sell(0, 'h1');
  game.sell(0, 'h2');
  game.sell(0, 'c1');
  game.sell(0, 'c2');
  assert.equal(game.isToolUnlocked('yin_yang_fan'), true);
});

// 阶段 3：5 种开局丹炉（定义、特性、代价、槽位、旧档兼容、双轨解锁）
check('阶段3 丹炉定义完整性与默认仅解锁标准炉', () => {
  game.clearMeta();
  const defs = Array.from(game.getFurnaceDefs());
  assert.deepEqual(defs.map(d => d.id), ['standard', 'fierce', 'merchant', 'artificer', 'talisman']);
  for (const d of defs) {
    assert.ok(d.name && d.tag && d.pros && d.cons && d.unlockHint, `丹炉字段缺失: ${d.id}`);
  }
  const meta = game.getMeta();
  assert.deepEqual(Array.from(meta.unlockedFurnaces), ['standard']);
  assert.equal(meta.selectedFurnaceId, 'standard');
  assert.equal(game.isFurnaceUnlocked('standard'), true);
  assert.equal(game.isFurnaceUnlocked('fierce'), false);
  assert.equal(game.selectMetaFurnace('fierce'), false, '未解锁炉型不可选中');
  const s = game.newGameState(true);
  assert.equal(s.furnaceType, 'standard');
  assert.equal(s.slots, 3);
});

check('阶段3 凶火裂炉：炸炉率×1.25、余火积蓄翻倍（跨节不额外翻倍）、受损保留0.90', () => {
  const sStd = game.reset(true, 'standard');
  sStd.oldTalismanUsed = true;
  sStd.coins = 5000;
  sStd.market = { id: 'test', bonus: 0, match: () => false };
  game.start('regular');
  Object.assign(sStd.furnace, { turn: 12, yuanNode: 1, yuanHigh: 0, yuanPool: 0, value: 100 });
  const stdRisk = game.risk(sStd.furnace);
  values = [0.99, 0.3];
  game.step();
  const stdPool = sStd.furnace.yuanPool;
  const stdVal = sStd.furnace.value;

  const sF = game.reset(true, 'fierce');
  sF.oldTalismanUsed = true;
  sF.coins = 5000;
  sF.market = { id: 'test', bonus: 0, match: () => false };
  game.start('regular');
  Object.assign(sF.furnace, { turn: 12, yuanNode: 1, yuanHigh: 0, yuanPool: 0, value: 100 });
  const fierceRisk = game.risk(sF.furnace);
  assert.ok(Math.abs(fierceRisk - stdRisk * 1.25) < 1e-9, `凶火炸炉率应为标准×1.25，实际 ${fierceRisk} vs ${stdRisk}`);
  values = [0.99, 0.3];
  game.step();
  assert.ok(Math.abs(sF.furnace.value - stdVal) < 1e-9);
  assert.ok(Math.abs(sF.furnace.yuanPool - sF.furnace.value * fierceRisk * 2) < 1e-9, '凶火每步余火应为 value * rawExplode * 2');
  assert.ok(sF.furnace.yuanPool > stdPool * 2, '凶火余火积蓄应严格大于标准 2 倍');

  // 跨节入药 nodeGain 不再额外翻倍
  Object.assign(sF.furnace, { turn: 8, yuanNode: 0, yuanPool: 500, yuanBonus: 0, yuanHigh: 1e9 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(sF.furnace.yuanBonus, 500, '跨节入药 nodeGain 不应再次翻倍');

  // 常规受损保留率 0.90（标准炉 0.72）
  Object.assign(sF.furnace, { turn: 12, value: 1000, valueFactor: 1, proto: 'steady', yuanHigh: 1e9 });
  values = [0.99, 0.99];
  game.step();
  assert.equal(sF.furnace.value, 900, '凶火裂炉常规受损应保留 90% 药力');
  assert.ok(Math.abs(sF.furnace.valueFactor - 0.90) < 1e-9);
});

check('阶段3 商贾百宝炉：开局2槽可120文扩3、上限-1、前堂3槽、行情×1.5、首日赠宝保底前堂件', async () => {
  game.clearMeta();
  const s = game.reset(true, 'merchant');
  assert.equal(s.furnaceType, 'merchant');
  assert.equal(s.slots, 2);
  assert.equal(game.maxSlotsUnlocked(), 4, '无六槽传承时商贾炉上限应为 4');
  assert.equal(game.getCounterToolSlots(), 3);

  // 120 文扩建至 3 槽
  s.coins = 120;
  game.buyUpgrade('slot');
  assert.equal(s.slots, 3);
  assert.equal(s.coins, 0);

  // 有六槽传承时商贾炉上限为 5
  game.setStored('nta_spot_meta_v1', JSON.stringify({
    version: 1, legacyPoints: 0, totalEarned: 0, runsCompleted: 0,
    upgrades: { slot6_unlock: 1 }, unlockedTools: [], unlockedFurnaces: ['standard', 'merchant'], selectedFurnaceId: 'merchant', furnaceWins: {}
  }));
  assert.equal(game.maxSlotsUnlocked(), 5, '有六槽传承时商贾炉上限应为 5');

  // 前堂器械槽可装备 3 件
  s.reserve = ['cooling_tag', 'market_tag', 'medicine_seal'];
  assert.equal(game.equipFromReserve(0), true);
  assert.equal(game.equipFromReserve(0), true);
  assert.equal(game.equipFromReserve(0), true);
  assert.equal(Array.from(s.counterTools).length, 3);

  // 今日行情匹配加成 ×1.5
  s.counterTools = [];
  s.rep = 1;
  s.market = { id: 'm_warm', bonus: 0.40, match: p => p.nature === 'warm' };
  const cust = { cid: 'c1', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false };
  const warmPill = { name: '热丹', nature: 'warm', turn: 5, grossValue: 1000 };
  assert.equal(game.quote(warmPill, cust), 1600, '商贾炉命中 40% 行情应放大至 +60%');

  // 第 1 天赠宝连抽 40 次均必含至少 1 件前堂器械
  for (let i = 0; i < 40; i++) {
    values = [((i * 19) % 100) / 100, ((i * 41) % 100) / 100, ((i * 67) % 100) / 100];
    const ms = game.reset(true, 'merchant');
    await game.claimAd();
    const picks = Array.from(game.getModal().picks).map(t => t.id);
    assert.equal(picks.length, 3);
    assert.ok(picks.some(id => game.isCounterTool(id)), `第 ${i} 次赠宝缺少前堂器械: ${picks.join(',')}`);
    game.closeModal();
    ms.pendingReward = null;
  }
});

check('阶段3 玄铁器炉：首日解锁丹器、坯料7折、大成权重×1.25、普通丹药估值-10%', () => {
  const sStd = game.reset(true, 'standard');
  const craftStdCost = game.price('bird', 'regular');
  sStd.oldTalismanUsed = true;
  sStd.coins = 5000;
  sStd.selectedPrimer = 'bird';
  sStd.market = { id: 'test', bonus: 0, match: () => false };
  game.start('regular');
  const stdCraftBigW = game.profile(sStd.furnace).weights.big;

  const sA = game.reset(true, 'artificer');
  assert.equal(sA.craftUnlockNotified, true);
  assert.equal(game.price('bird', 'regular'), Math.round(craftStdCost * 0.7), '丹器坯料应为 7 折');
  sA.oldTalismanUsed = true;
  sA.coins = 5000;
  sA.selectedPrimer = 'bird';
  sA.market = { id: 'test', bonus: 0, match: () => false };
  game.start('regular');
  assert.ok(sA.furnace.craftKind === 'bird', '第 1 天应可直接开炼丹器');
  const artCraftBigW = game.profile(sA.furnace).weights.big;
  assert.ok(Math.abs(artCraftBigW - stdCraftBigW * 1.25) < 1e-9, `丹器大成权重应×1.25，实际 ${artCraftBigW} vs ${stdCraftBigW}`);

  const cust = { cid: 'c1', kind: 'demand', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false };
  const pill = { name: '热丹', nature: 'warm', turn: 5, grossValue: 1000 };
  const craft = { name: '青雀', nature: 'neutral', craftKind: 'bird', turn: 5, grossValue: 1000 };
  assert.equal(game.quote(pill, cust), 900, '玄铁器炉普通丹药基础估值应 -10%');
  assert.equal(game.quote(craft, cust), 1000, '玄铁器炉丹器不应被 -10%');
});

check('阶段3 符箓灵炉：护炉符上限8、冲刺期success/big倍率×1.08、非冲刺炸炉率×1.12', () => {
  const sStd = game.reset(true, 'standard');
  sStd.oldTalismanUsed = true;
  sStd.coins = 5000;
  game.start('regular');
  Object.assign(sStd.furnace, { turn: 12 });
  const stdRisk = game.risk(sStd.furnace);

  const sT = game.reset(true, 'talisman');
  assert.equal(game.getRitualChargeMax(), 8);
  sT.oldTalismanUsed = true;
  sT.coins = 5000;
  sT.market = { id: 'test', bonus: 0, match: () => false };
  game.start('regular');
  Object.assign(sT.furnace, { turn: 12, ritualCharge: 7 });
  assert.equal(game.canUseRitual(), false);
  assert.ok(Math.abs(game.risk(sT.furnace) - stdRisk * 1.12) < 1e-9, '非冲刺期炸炉率应×1.12');
  sT.furnace.ritualCharge = 8;
  assert.equal(game.canUseRitual(), true, '8 格即满可开免炸冲刺');

  // 冲刺期炸炉率为 0 且 success/big 使 valueFactor *= 1.08
  Object.assign(sT.furnace, { ritualSafe: 3, valueFactor: 1.0, proto: 'steady' });
  assert.equal(game.risk(sT.furnace), 0, '冲刺期炸炉率应为 0');
  values = [0.3];
  game.step();
  assert.ok(Math.abs(sT.furnace.valueFactor - 1.08) < 1e-9, `冲刺期 success 应使 valueFactor×1.08，实际 ${sT.furnace.valueFactor}`);
  values = [0.01];
  game.step();
  assert.ok(Math.abs(sT.furnace.valueFactor - (1.08 * 1.08 * 1.11)) < 1e-9, `冲刺期 big 应叠加×1.08与大成×1.11，实际 ${sT.furnace.valueFactor}`);
});

check('阶段3 旧存档兼容：缺 furnaceType 与局外丹炉字段时自动回填 standard', () => {
  game.setStored('nta_spot_meta_v1', JSON.stringify({
    version: 1, legacyPoints: 50, totalEarned: 50, runsCompleted: 1, upgrades: {}, unlockedTools: []
  }));
  const meta = game.getMeta();
  assert.deepEqual(Array.from(meta.unlockedFurnaces), ['standard']);
  assert.equal(meta.selectedFurnaceId, 'standard');
  assert.deepEqual(Object.entries(meta.furnaceWins), []);

  const legacyRun = {
    version: 4, day: 5, coins: 200, rep: 2, rack: [], customers: [], equipped: [], reserve: []
  };
  game.setStored(game.saveSlotKey(), JSON.stringify(legacyRun));
  const loaded = game.loadState();
  assert.equal(loaded.furnaceType, 'standard');
  assert.deepEqual(Array.from(loaded.newlyUnlockedFurnaces), []);
});

check('阶段3 双轨解锁：通关次数轨与特色打法轨均能解锁新丹炉并写入 furnaceWins', () => {
  // 特色轨 1：单局炸炉/挡炸 >= 3 解锁 fierce
  game.clearMeta();
  const s1 = game.reset(true, 'standard');
  s1.finished = true;
  s1.finishOutcome = 'lose';
  s1.stats.explosionOrBlocked = 3;
  game.settleRunLegacyPoints();
  assert.equal(game.isFurnaceUnlocked('fierce'), true);
  assert.equal(game.isFurnaceUnlocked('merchant'), false);

  // 特色轨 2：单局总收入 >= 15000 解锁 merchant
  game.clearMeta();
  const s2 = game.reset(true, 'standard');
  s2.finished = true;
  s2.finishOutcome = 'lose';
  s2.stats.totalRevenue = 15000;
  game.settleRunLegacyPoints();
  assert.equal(game.isFurnaceUnlocked('merchant'), true);

  // 特色轨 3：丹器终考通关解锁 artificer（且累计 1 胜解锁 fierce/merchant）
  game.clearMeta();
  const s3 = game.reset(true, 'standard');
  s3.rack = [{ name: '终考造物', craftKind: 'bird', nature: 'neutral', turn: 64, grossValue: 200000 }];
  assert.equal(game.earlyFinalSubmit(), true);
  assert.equal(game.isFurnaceUnlocked('fierce'), true);
  assert.equal(game.isFurnaceUnlocked('merchant'), true);
  assert.equal(game.isFurnaceUnlocked('artificer'), true);
  assert.equal(game.isFurnaceUnlocked('talisman'), false);
  assert.equal(game.getMeta().furnaceWins.standard, 1);

  // 特色轨 4：冲刺 >= 3 且通关解锁 talisman
  game.clearMeta();
  const s4 = game.reset(true, 'standard');
  s4.finished = true;
  s4.finishOutcome = 'win';
  s4.rushCount = 3;
  game.settleRunLegacyPoints();
  assert.equal(game.isFurnaceUnlocked('talisman'), true);

  // 通关次数轨：累计通关 3 局解锁全部 5 座
  game.clearMeta();
  for (let i = 1; i <= 3; i++) {
    const sw = game.reset(true, 'standard');
    sw.finished = true;
    sw.finishOutcome = 'win';
    sw.rushCount = 0;
    sw.finishWithCraft = false;
    game.settleRunLegacyPoints();
    assert.equal(game.getMeta().furnaceWins.standard, i);
    if (i === 1) {
      assert.equal(game.isFurnaceUnlocked('fierce'), true);
      assert.equal(game.isFurnaceUnlocked('merchant'), true);
      assert.equal(game.isFurnaceUnlocked('artificer'), false);
    } else if (i === 2) {
      assert.equal(game.isFurnaceUnlocked('artificer'), true);
      assert.equal(game.isFurnaceUnlocked('talisman'), false);
    } else if (i === 3) {
      assert.equal(game.isFurnaceUnlocked('talisman'), true);
    }
  }
  assert.equal(Array.from(game.getMeta().unlockedFurnaces).length, 5);
});

// ================= V226 阶段4 1～8 阶进阶考级 =================

check('阶段4 考级定义完整性、旧档回填、老玩家自动解锁与选阶越界保护', () => {
  const defs = Array.from(game.getExamRankDefs());
  assert.equal(defs.length, 9, '应包含 0～8 共 9 个考级');
  for (let r = 0; r <= 8; r++) {
    assert.equal(defs[r].rank, r);
    assert.ok(defs[r].name && defs[r].summary, `${r} 阶应有名称与简述`);
  }

  // 无存档时默认 0 阶且禁止选择 1 阶
  game.clearMeta();
  assert.equal(game.getMeta().maxUnlockedRank, 0);
  assert.equal(game.getMeta().selectedRank, 0);
  assert.equal(game.selectMetaRank(1), false);
  assert.equal(game.selectMetaRank(-1), false);

  // 老玩家已有 furnaceWins >= 1 但未记录 maxUnlockedRank 时自动解锁 1 阶
  game.setStored('nta_spot_meta_v1', JSON.stringify({
    version: 1, legacyPoints: 100, totalEarned: 100, runsCompleted: 1,
    upgrades: {}, unlockedTools: [], unlockedFurnaces: ['standard', 'fierce'], selectedFurnaceId: 'standard',
    furnaceWins: { standard: 1 }
  }));
  const legacyMeta = game.getMeta();
  assert.equal(legacyMeta.maxUnlockedRank, 1, '老玩家有通关记录应自动解锁 1 阶');
  assert.equal(game.selectMetaRank(1), true);
  assert.equal(game.getMeta().selectedRank, 1);
  assert.equal(game.selectMetaRank(2), false);

  // 旧局内存档缺 examRank 等字段时回填 0
  const oldRun = { version: 4, day: 6, coins: 300, rep: 2, rack: [], customers: [], equipped: [], reserve: [] };
  game.setStored(game.saveSlotKey(), JSON.stringify(oldRun));
  const loaded0 = game.loadState();
  assert.equal(loaded0.examRank, 0);
  assert.equal(loaded0.finalRequiredNature, null);
  assert.equal(loaded0.finalRequireCraft, false);
  assert.equal(loaded0.newlyUnlockedRank, null);

  // 5 阶以上旧存档缺 finalRequiredNature 时回填 warm；玄铁器炉改为 finalRequireCraft
  game.setStored(game.saveSlotKey(), JSON.stringify({ ...oldRun, examRank: 5, furnaceType: 'standard' }));
  const loaded5 = game.loadState();
  assert.equal(loaded5.finalRequiredNature, 'warm');
  assert.equal(loaded5.finalRequireCraft, false);
  game.setStored(game.saveSlotKey(), JSON.stringify({ ...oldRun, examRank: 5, furnaceType: 'artificer' }));
  const loaded5Art = game.loadState();
  assert.equal(loaded5Art.finalRequiredNature, null);
  assert.equal(loaded5Art.finalRequireCraft, true);
});

check('阶段4 1阶铺租 +15% 与 8阶铺租 +25%（覆盖 1 阶，全部 6 期精确校验）', () => {
  const rentDays = [3, 6, 9, 12, 15, 18];
  const baseAmounts = [150, 380, 850, 1800, 5000, 11500];
  game.reset(true, 'standard', 0);
  rentDays.forEach((d, i) => assert.equal(game.nextRentInfo(d).amount, baseAmounts[i]));

  game.reset(true, 'standard', 1);
  rentDays.forEach((d, i) => assert.equal(game.nextRentInfo(d).amount, Math.round(baseAmounts[i] * 1.15), `1阶第${d}天铺租应+15%`));

  game.reset(true, 'standard', 8);
  rentDays.forEach((d, i) => assert.equal(game.nextRentInfo(d).amount, Math.round(baseAmounts[i] * 1.25), `8阶第${d}天铺租应+25%`));
});

check('阶段4 2阶紧料考：重料第 2 炉起按 +40% 加价', () => {
  const s0 = game.reset(true, 'standard', 0);
  s0.day = 4;
  s0.heavyStartsToday = 0;
  const flat0 = game.price('warm_wood', 'heavy');
  s0.heavyStartsToday = 1;
  assert.equal(game.price('warm_wood', 'heavy'), flat0, '0阶第2炉重料仍平价');

  const s2 = game.reset(true, 'standard', 2);
  s2.day = 4;
  s2.heavyStartsToday = 0;
  assert.equal(game.price('warm_wood', 'heavy'), flat0, '2阶第1炉重料平价');
  s2.heavyStartsToday = 1;
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(flat0 * 1.40), '2阶第2炉重料应+40%');
  s2.heavyStartsToday = 2;
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(flat0 * 1.80), '2阶第3炉重料应+80%');
});

check('阶段4 3/5/7/8阶终考门槛、指定药性、器炉丹器豁免与宗师双轨校验', () => {
  // 3 阶：68 转 / 225,000 药力
  const s3 = game.reset(true, 'standard', 3);
  const req3 = game.getFinalRequirements(s3);
  assert.equal(req3.minTurn, 68);
  assert.equal(req3.minPotency, 225000);
  assert.equal(game.isFinalQualified({ turn: 67, grossValue: 224999, nature: 'warm' }), false);
  assert.equal(game.isFinalQualified({ turn: 68, grossValue: 1000, nature: 'warm' }), true);
  assert.equal(game.isFinalQualified({ turn: 10, grossValue: 225000, nature: 'cool' }), true);

  // 5 阶普通炉：锁定单一药性（按 Math.random() < 0.5 ? 'warm' : 'cool'）
  values = [0.8];
  const s5Cool = game.reset(true, 'standard', 5);
  assert.equal(s5Cool.finalRequiredNature, 'cool');
  assert.equal(s5Cool.finalRequireCraft, false);
  assert.equal(game.isFinalQualified({ turn: 68, grossValue: 300000, nature: 'warm' }), false, '药性不符应拦截');
  assert.equal(game.isFinalQualified({ turn: 68, grossValue: 1000, nature: 'cool' }), true, '药性匹配应放行');
  // 验证数组回调传下标不会破坏判定
  s5Cool.rack = [{ name: '错性丹', nature: 'warm', turn: 80, grossValue: 400000 }];
  assert.equal(game.earlyFinalSubmit(), false);
  s5Cool.rack = [{ name: '对性丹', nature: 'cool', turn: 68, grossValue: 1000 }];
  assert.equal(s5Cool.rack.some(game.isFinalQualified), true);

  // 5 阶玄铁器炉：豁免药性改为要求丹器
  const s5Art = game.reset(true, 'artificer', 5);
  assert.equal(s5Art.finalRequiredNature, null);
  assert.equal(s5Art.finalRequireCraft, true);
  assert.equal(game.isFinalQualified({ turn: 68, grossValue: 300000, nature: 'warm' }), false, '器炉5阶普通丹药应拦截');
  assert.equal(game.isFinalQualified({ turn: 68, grossValue: 1000, nature: 'neutral', craftKind: 'bird' }), true, '器炉5阶丹器应放行');

  // 7 阶：72 转 / 280,000 药力
  values = [0.1];
  const s7 = game.reset(true, 'standard', 7);
  assert.equal(s7.finalRequiredNature, 'warm');
  const req7 = game.getFinalRequirements(s7);
  assert.equal(req7.minTurn, 72);
  assert.equal(req7.minPotency, 280000);
  assert.equal(game.isFinalQualified({ turn: 71, grossValue: 279999, nature: 'warm' }), false);
  assert.equal(game.isFinalQualified({ turn: 72, grossValue: 1000, nature: 'warm' }), true);

  // 8 阶宗师考：75 转 / 320,000 药力；带伤痕须 >= 350,000 药力
  values = [0.1];
  const s8 = game.reset(true, 'standard', 8);
  const req8 = game.getFinalRequirements(s8);
  assert.equal(req8.minTurn, 75);
  assert.equal(req8.minPotency, 320000);
  assert.equal(req8.cleanOrPotency, 350000);
  assert.equal(game.isFinalQualified({ turn: 75, grossValue: 1000, nature: 'warm', scars: 0 }), true);
  assert.equal(game.isFinalQualified({ turn: 75, grossValue: 349999, nature: 'warm', scars: 1 }), false, '带伤痕未达 350,000 药力应拦截');
  assert.equal(game.isFinalQualified({ turn: 40, grossValue: 350000, nature: 'warm', scars: 2 }), true, '带伤痕达 350,000 药力应放行');
});

check('阶段4 4阶燥火考（25转起炸炉×1.10）与 6阶行市考（命中+10%/未命中-10%，贵客/终考豁免）', () => {
  // 4 阶炸炉率
  const s0 = game.reset(true, 'standard', 0);
  s0.oldTalismanUsed = true;
  s0.coins = 5000;
  game.start('regular');
  s0.furnace.turn = 24;
  const base24 = game.risk(s0.furnace);
  s0.furnace.turn = 25;
  const base25 = game.risk(s0.furnace);

  const s4 = game.reset(true, 'standard', 4);
  s4.oldTalismanUsed = true;
  s4.coins = 5000;
  game.start('regular');
  s4.furnace.turn = 24;
  assert.ok(Math.abs(game.risk(s4.furnace) - base24) < 1e-9, '24 转不应触发燥火考');
  s4.furnace.turn = 25;
  assert.ok(Math.abs(game.risk(s4.furnace) - Math.min(0.85, base25 * 1.10)) < 1e-9, '25 转应触发炸炉率 ×1.10');
  s4.furnace.ritualSafe = 3;
  assert.equal(game.risk(s4.furnace), 0, '免炸冲刺期仍应为 0');

  // 6 阶行情波动
  const s6 = game.reset(true, 'standard', 6);
  s6.rep = 1;
  s6.market = { id: 'm_warm', bonus: 0.20, match: p => p.nature === 'warm' };
  const warmPill = { name: '热丹', nature: 'warm', turn: 5, grossValue: 1000 };
  const coolPill = { name: '寒丹', nature: 'cool', turn: 5, grossValue: 1000 };
  const demandCust = { cid: 'd1', kind: 'demand', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false };
  const msCust = { cid: 'm1', kind: 'milestone', minTurn: 1, minValue: 10, bonusRate: 0, fulfilled: false };
  assert.equal(game.quote(warmPill, demandCust), 1300, '6阶命中行情应在 +20% 基础上再 +10%');
  assert.equal(game.quote(coolPill, demandCust), 900, '6阶未命中行情普通成交应 -10%');
  assert.equal(game.quote(coolPill, msCust), 1000, '6阶未命中行情不应惩罚贵客');
});

check('阶段4 7阶御器考：法器进价上涨 +15% 且保持 100 文取整与玉算盘顺序', () => {
  game.clearMeta();
  game.reset(true, 'standard', 0);
  assert.equal(game.getToolBuyPrice('stone'), 7500);
  const s7 = game.reset(true, 'standard', 7);
  assert.equal(game.getToolBuyPrice('stone'), Math.round((7500 * 1.15) / 100) * 100, '7阶 stone 进价应按 100 取整为 8600');
  s7.counterTools = ['abacus_jade'];
  assert.equal(game.getToolBuyPrice('stone'), Math.floor(8600 * 0.88), '玉算盘应在 100 文取整后打 88 折');
});

check('阶段4 逐阶通关解锁（0→1→…→8 封顶）、furnaceMaxRank 与传承点 +10%/阶', () => {
  game.clearMeta();
  // 先测 0 阶基础传承点
  const baseWin = game.reset(true, 'standard', 0);
  baseWin.day = 10;
  baseWin.stats.maxTurn = 64;
  baseWin.stats.totalRevenue = 10000;
  baseWin.finished = true;
  baseWin.finishOutcome = 'win';
  const r0 = game.settleRunLegacyPoints();
  assert.equal(baseWin.newlyUnlockedRank, 1);
  assert.equal(game.getMeta().maxUnlockedRank, 1);
  assert.equal(game.getMeta().furnaceMaxRank.standard, 0);

  // 逐阶推进 1 -> 8
  for (let rank = 1; rank <= 8; rank++) {
    const sw = game.reset(true, rank === 8 ? 'fierce' : 'standard', rank);
    sw.day = 10;
    sw.stats.maxTurn = 64;
    sw.stats.totalRevenue = 10000;
    sw.finished = true;
    sw.finishOutcome = 'win';
    const res = game.settleRunLegacyPoints();
    assert.equal(res.earned, Math.round(r0.earned * (1 + 0.10 * rank)), `${rank} 阶传承点应为 0 阶的 ×${(1 + 0.1 * rank).toFixed(1)}`);
    if (rank < 8) {
      assert.equal(sw.newlyUnlockedRank, rank + 1);
      assert.equal(game.getMeta().maxUnlockedRank, rank + 1);
      assert.equal(game.getMeta().furnaceMaxRank.standard, rank);
    } else {
      assert.equal(sw.newlyUnlockedRank, null, '8 阶封顶不再解锁 9 阶');
      assert.equal(game.getMeta().maxUnlockedRank, 8);
      assert.equal(game.getMeta().furnaceMaxRank.fierce, 8);
    }
  }
});

(async () => {
  for (const item of queuedChecks) {
    values = [];
    await item.test();
    results.push(item.name);
  }
  for (const name of results) console.log('PASS ' + name);
  console.log(`PASS ${results.length} 项确定性规则检查`);
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
