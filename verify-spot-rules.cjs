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
assert.equal(runtime.window.AlchemySpotTools.length, 40);
assert.equal(new Set(runtime.window.AlchemySpotTools.map(tool => tool.id)).size, 40);
assert.deepEqual(
  Array.from(runtime.window.AlchemySpotTools, tool => tool.id).sort(),
  runtime.window.AlchemyEconomy.TOOL_DEFS.map(tool => tool.id).sort()
);
for (const tool of runtime.window.AlchemySpotTools) {
  assert.ok(tool.name && tool.description, tool.id);
  assert.ok(!tool.description.includes('造物无效'), `${tool.id} 不应残留“造物无效”`);
  assert.ok(!tool.description.includes('造物不触发'), `${tool.id} 不应残留“造物不触发”`);
  assert.ok(!tool.description.includes('最终药力乘 0.92'), `${tool.id} 不应残留旧减益`);
  const asset = tool.id === 'material_pouch' ? 'surplus-pouch' :
    tool.id === 'consign_plate' ? 'consignment-plaque' : tool.id;
  assert.ok(fs.existsSync(path.join(release, 'assets/warm-cinnabar/props', `tool-${asset}.webp`)), tool.id);
}
vm.createContext(runtime);
vm.runInContext(source.slice(0, entry) + `
  render = renderModal = setTransientFeedback = showToast = playTone = triggerGuestBubble = clearToast = () => {};
  window.test = {
    reset: (skip = true) => { modal = null; adClaimPending = false; state = newGameState(skip); return state; },
    state: () => state,
    start: startPill,
    step: () => { lastRefineAt = -1e12; return refineStep(); },
    rush: activateRush,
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
  ['quiet_lamp', 12, 0.74], ['slow_plate', 12, 0.74], ['pressure_plate', 12, 1.02],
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

check('安炉钉与守脉环：步数与转数边界准确', () => {
  const state = start(['hearth_pin', 'pulse_ring']);
  Object.assign(state.furnace, { turn: 19, refineCount: 4 });
  const boosted = game.risk(state.furnace);
  state.furnace.turn = 20;
  state.furnace.refineCount = 5;
  state.equipped = [];
  const bare = game.risk(state.furnace);
  state.equipped = ['hearth_pin', 'pulse_ring'];
  assert.equal(game.risk(state.furnace), bare);
  assert.ok(boosted < bare);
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
  state.ritualCharge = 9;
  Object.assign(state.furnace, { turn: 5, value: 100 });
  // 5 步安全步：第 1 步大成 (0.01 -> +4转)，其余 4 步维持 (0.7 -> +0转)
  values = [0.01, 0.7, 0.7, 0.7, 0.7];
  assert.equal(game.rush(), true);
  assert.equal(state.furnace.ritualSafe, 0);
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
  assert.ok(fissure.description.includes('药力 +14%'));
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

check('裂炉锥：9 转起 ×1.00 险、7 层 ×1.14 药力、180+ 余火 ×1.55', () => {
  const state = start(['fissure_cone']);
  Object.assign(state.furnace, { turn: 15, value: 500, yuanHigh: 0, yuanPool: 0, yuanNode: 1 });
  const risk = game.risk(state.furnace);
  assert.ok(risk >= 0.3);
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.toolUses.fissure, 1);
  assert.ok(Math.abs(state.furnace.valueFactor - 1.14) < 1e-9);
  assert.ok(Math.abs(state.furnace.yuanPool - state.furnace.value * risk * 1.55) < 1e-9);
  state.furnace.toolUses.fissure = 6;
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.toolUses.fissure, 7);
});

check('引爆珠：+9 转、不消耗符钉且每炉可用 2 次', () => {
  const state = start(['ignite_pearl']);
  Object.assign(state.furnace, { turn: 15, quality: 2, value: 500, yuanHigh: 500 });
  state.ritualCharge = 9;
  values = [0.99, 0.3, 0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 25);
  assert.equal(state.furnace.toolUses.ignite, 1);
  assert.equal(state.ritualCharge, 9);
  game.step();
  assert.equal(state.furnace.turn, 35);
  assert.equal(state.furnace.toolUses.ignite, 2);
  assert.equal(state.ritualCharge, 9);
});

check('归险尺：18 转节点起、池 >=400 耗 25% 换 +4 转，最多 5 次', () => {
  const state = start(['risk_ruler']);
  Object.assign(state.furnace, { turn: 17, yuanNode: 1, yuanPool: 400, yuanHigh: 1000000000, value: 200 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 22);
  assert.equal(state.furnace.yuanBonus, 300);
  assert.equal(state.furnace.toolUses.ruler, 1);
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
  ['market_tag', {}, 65], ['cooling_tag', {}, 64], ['client_contract', {}, 65],
  ['ember_tray', { scars: 1 }, 67], ['medicine_seal', {}, 62],
  ['ash_contract', { riskPeak: 0.45 }, 61],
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

  // 造物客求与终局匹配
  const final = { kind: 'final', minTurn: 50, minValue: 100000 };
  assert.equal(game.match(final, { turn: 49, grossValue: 100000, craftKind: 'bird' }), false);
  assert.equal(game.match(final, { turn: 50, grossValue: 99999, craftKind: 'bird' }), false);
  assert.equal(game.match(final, { turn: 50, grossValue: 100000, craftKind: 'bird' }), true);
  assert.equal(game.match({ kind: 'treasure', minTurn: 4 }, { turn: 5, craftKind: 'bird' }), false); // 炉中还有未收丹
  game.collect();
  assert.equal(game.match({ kind: 'treasure', minTurn: 4 }, { turn: 5, craftKind: 'bird' }), true);
  assert.equal(game.match({ kind: 'milestone', nature: null, minTurn: 4, minValue: 100 }, { turn: 5, grossValue: 100, craftKind: 'bird' }), true);
  assert.equal(game.match({ kind: 'demand', nature: null, minTurn: 1, minValue: 100 }, { turn: 5, grossValue: 100, craftKind: 'bird' }), true);

  // 市价签 +12% 与造物模 +20% 均生效
  const buyer = { kind: 'demand', nature: null, minTurn: 1, minValue: 50, bonusRate: 0 };
  assert.equal(game.quote({ turn: 5, grossValue: 100, craftKind: 'bird', nature: 'neutral' }, buyer), Math.round(100 * 0.58 * 1.32));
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
    'btnHoldCredit', 'btnCancelHold', 'btnWagerRefine', 'btnNavFurnace', 'btnNavCounter',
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
  assert.equal(g.match({ kind: 'final' }, { turn: 45, grossValue: 90000 }), true);
  assert.equal(g.match({ kind: 'final' }, { turn: 44, grossValue: 90000 }), false);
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
check('V225：第 1–3 天不可开重料，第 4 天（声望 > 2）可开且定价为 4.2×', () => {
  const state = game.reset();
  state.coins = 50000;
  for (const d of [1, 2, 3]) {
    state.day = d;
    assert.equal(game.start('heavy'), false, `第 ${d} 天不应允许开重料`);
  }
  state.day = 4;
  state.rep = 2;
  assert.equal(game.start('heavy'), false, '声望 ≤ 2 不应允许开重料');
  state.rep = 5;
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(28 * 4.2));
  assert.equal(game.start('heavy'), true, '第 4 天且声望 > 2 应允许开重料');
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

check('V225：普通客单（demand）超 3× 门槛截断，豪客（rich）与大考贵客（milestone-*）全额不封顶', () => {
  const state = start(['medicine_seal', 'ash_contract']);
  state.furnace = null;
  const highPill = { name: '高力丹', nature: 'warm', turn: 20, grossValue: 5000, riskPeak: 0.50 };
  const demandBuyer = { cid: 'cust-5-0', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 200, bonusRate: 0.25 };
  const richBuyer = { cid: 'cust-5-2', kind: 'rich', nature: null, minTurn: 6, minValue: 200, bonusRate: 0.25 };
  const milestoneBuyer = { cid: 'milestone-6', arcId: 'special-bai', kind: 'milestone', nature: null, minTurn: 5, minValue: 200, bonusRate: 0.25 };
  // demand 截断到 max(80, 200)*3 = 600，medicine_seal / ash_contract 均按 600 计算
  const capGross = 600;
  const expectedDemand = Math.round(capGross * 0.58 * 1.25)
    + Math.round((capGross - 200) * 0.58 * 0.18)
    + Math.round((capGross - 200) * 0.58 * 0.15);
  assert.equal(game.quote(highPill, demandBuyer), expectedDemand);
  // rich 与 milestone-* 全额计价
  const expectedFull = Math.round(5000 * 0.58 * 1.25)
    + Math.round((5000 - 200) * 0.58 * 0.18)
    + Math.round((5000 - 200) * 0.58 * 0.15);
  assert.equal(game.quote(highPill, richBuyer), expectedFull);
  assert.equal(game.quote(highPill, milestoneBuyer), expectedFull);
});

check('V225：合格长生仙丹默认不被普通/豪客/易宝匹配，且 earlyFinalSubmit() 可在第 21 天前直接通关', () => {
  const state = game.reset();
  state.day = 10;
  const finalPill = { name: '长生丹', nature: 'warm', turn: 50, grossValue: 100000 };
  state.rack = [finalPill];
  assert.equal(game.match({ kind: 'demand', nature: 'warm', minTurn: 1, minValue: 50 }, finalPill), false);
  assert.equal(game.match({ kind: 'rich', nature: null, minTurn: 4, minValue: 50 }, finalPill), false);
  assert.equal(game.match({ kind: 'treasure', minTurn: 4 }, finalPill), false);
  assert.equal(game.match({ kind: 'final', minTurn: 50, minValue: 100000 }, finalPill), true);
  assert.equal(game.earlyFinalSubmit(), true);
  assert.equal(state.finished, true);
  assert.equal(state.finishOutcome, 'win');
  assert.equal(state.rack.length, 0);
});

check('V225：首日观礼连抽 200 次全部落在 DAY1_STARTER_POOL 内', async () => {
  const starterSet = new Set(['ward', 'seal', 'phoenix', 'chain', 'stone', 'lucky', 'hearth_pin', 'pulse_ring', 'cooling_tag', 'market_tag']);
  for (let i = 0; i < 200; i++) {
    values = [((i * 37) % 100) / 100, ((i * 53) % 100) / 100, ((i * 71) % 100) / 100];
    const state = game.reset();
    await game.claimAd();
    const picks = game.getModal().picks.map(t => t.id);
    assert.equal(picks.length, 3);
    for (const id of picks) {
      assert.ok(starterSet.has(id), `第 ${i} 次抽到非新人池法器: ${id}`);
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
  assert.ok(sPrev.lastDaySummary.imperialCountdownNotice.includes('50 转'));
});

check('V225 T-04：声望等于 1 时禁止赊账开炉，避免扣至 0 直接触发声望失败', () => {
  const state = game.reset();
  state.rep = 1;
  state.coins = 0;
  state.furnace = null;
  assert.equal(game.start('credit'), false);
  assert.equal(state.rep, 1);
  assert.equal(state.furnace, null);
  assert.equal(state.finished, false);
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

check('V225 方案 3（3+3 不重叠）：换宝客独立池、4/6/8/10 转阶梯与流派倾斜法器池', () => {
  const milestoneArcs = new Set(Object.values(game.milestones).map(m => m.arcId));
  const treasureIds = new Set(game.treasureGuests.map(g => g.id));
  for (const id of treasureIds) assert.equal(milestoneArcs.has(id), false, `${id} 不应与贵客池重叠`);

  game.reset();
  const neutralMarket = { id: 'm_test', bonus: 0, match: () => false };
  // 第 2 天固定焦半仙，4 转即可易宝
  const d2 = game.customersForDay(2, 5, neutralMarket);
  const t2 = d2.find(c => c.kind === 'treasure');
  assert.ok(t2 && t2.name === '焦半仙' && t2.minTurn === 4);

  // 转数阈值按天数阶梯 1..5->4, 6..10->6, 11..15->8, 16..20->10 递增
  const t6 = game.customersForDay(6, 5, neutralMarket, 0, false, { lastTreasureDay: 3 }).find(c => c.kind === 'treasure');
  assert.ok(t6 && t6.minTurn === 6);
  const t12 = game.customersForDay(12, 5, neutralMarket, 0, false, { lastTreasureDay: 9 }).find(c => c.kind === 'treasure');
  assert.ok(t12 && t12.minTurn === 8);
  const t17 = game.customersForDay(17, 5, neutralMarket, 0, false, { lastTreasureDay: 14 }).find(c => c.kind === 'treasure');
  assert.ok(t17 && t17.minTurn === 10);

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
  // 第 4 天后若第 4 天没中，第 5 天 gap>=3 必出换宝客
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
  sB.rack = [{ name: '长生丹', nature: 'warm', turn: 50, grossValue: 100000 }];
  sB.customers = [{ cid: 'imperial-final', kind: 'final', name: '京使', minTurn: 50, minValue: 100000, fulfilled: false }];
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
  sA.rack = [{ name: '长生丹', nature: 'warm', turn: 50, grossValue: 100000 }];
  assert.equal(game.earlyFinalSubmit(), true);
  assert.ok(sA.finishReason.startsWith('甲等'));
});

check('平性贵客按药性和转数验货，前夜拜帖写明平性', () => {
  for (const [day, turn] of [[12,7],[15,8]]) {
    const s = game.reset();
    s.day = day - 1;
    game.endDay();
    const guest = s.customers.find(c => c.kind === 'milestone');
    assert.match(s.lastDaySummary.nextMilestoneNotice, /平性/);
    assert.equal(game.match(guest, { turn, nature: 'neutral' }), true);
    for (const nature of ['warm','cool']) assert.equal(game.match(guest, { turn, nature }), false);
    assert.equal(game.match(guest, { turn: turn - 1, nature: 'neutral' }), false);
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

check('欠租扣声望触底结业，剩一点仍可经营，零声望不能进入次日', () => {
  for (const rep of [1,2,3]) {
    const s=game.reset();
    Object.assign(s,{day:3,rep,coins:50});
    game.endDay();
    assert.equal(s.rep,Math.max(0,rep-2));
    assert.equal(s.finished,rep<=2);
    assert.equal(s.day,rep<=2?3:4);
    if(s.finished) assert.match(s.finishReason,/声望归零/);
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
  assert.equal(s.lastDaySummary.rep,5);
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
