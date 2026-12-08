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
const runtime = {
  window: {
    AlchemyEconomy: require(path.join(release, 'economy.js')),
    AlchemyCrafts: require(path.join(release, 'crafts.js')),
  },
  document: { getElementById: () => null },
  localStorage: { getItem: () => null, setItem() {} },
  Math: random,
  setTimeout: () => 0,
  clearTimeout() {},
};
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
    exportRunSummary: buildPlaytestSummary,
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
  state.coins = 50000;
  state.furnace = null;
  const p1 = game.price('warm_wood', 'heavy');
  assert.equal(p1, 78);
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.price('warm_wood', 'heavy'), 78);
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  // 第 3 次 +30%、第 4 次 +60%、第 5 次 +90%、第 6 次可继续开
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(78 * 1.3));
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(78 * 1.6));
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.price('warm_wood', 'heavy'), Math.round(78 * 1.9));
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  assert.equal(game.start('heavy'), true);
  values.push(0.99); game.step();
  game.collect();
  game.endDay();
  assert.equal(state.heavyStartsToday, 0);
  assert.equal(game.price('warm_wood', 'heavy'), 78);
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
  Object.assign(state.furnace, { turn: 80, value: 50000 });
  values = [0, 0.5];
  game.step();
  assert.equal(state.ashTurnCarry, 25);
  assert.equal(game.start('heavy'), true);
  assert.equal(state.furnace.turn, 35);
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
  assert.ok(fissure.description.includes('自身不额外增加炸炉率'));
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

check('引爆珠：+5 转且每炉可用 2 次', () => {
  const state = start(['ignite_pearl']);
  Object.assign(state.furnace, { turn: 15, quality: 2, value: 500, yuanHigh: 500 });
  state.ritualCharge = 9;
  values = [0.99, 0.3, 0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 21);
  assert.equal(state.furnace.toolUses.ignite, 1);
  game.step();
  assert.equal(state.furnace.turn, 27);
  assert.equal(state.furnace.toolUses.ignite, 2);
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
  assert.equal(game.price('warm_wood', 'heavy'), 34); // round(21*2.8)=59 - 25 = 34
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

check('首日激励广告：自定义 Promise 桥接拒绝时不锁定，成功后可正常发奖，第 2 天不可领', async () => {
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
  for (const staticId of ['spotEntry', 'spotEntryStart', 'spotEntrySlots', 'spotSlots', 'fsTopbar', 'fsMain', 'fsModalBackdrop', 'fsModal', 'fsToast']) {
    assert.ok(indexHtml.includes(`id="${staticId}"`), `index.html 缺少静态锚点 #${staticId}`);
    assert.ok(bundleCode.includes(`'${staticId}'`) || bundleCode.includes(`"${staticId}"`), `bundle.js 未引用静态锚点 #${staticId}`);
  }
  for (const btnId of [
    'btnDay1AdTool', 'btnRefine', 'btnCollect', 'btnFurnaceMouth', 'btnHoldFreeGrass',
    'btnHoldCredit', 'btnCancelHold', 'btnWagerRefine', 'btnBackRoom', 'btnEnterFurnace',
    'btnRoomCasket', 'btnRoomCounter', 'btnOpenDemands', 'btnSettingsMenu', 'btnLocationMenu',
    'btnBookMenu', 'btnBackFurnace', 'btnOpenUpgrades', 'btnCounterPage', 'btnCounterEndDay',
    'btnCloseSettlement', 'btnCloseSettlementRoom', 'btnConfirmEndDay', 'btnCancelEndDay',
    'btnForceEndDay', 'btnCancelRent', 'btnFinishRestart', 'btnExportPlaytestSummary'
  ]) {
    assert.ok(bundleCode.includes(`id="${btnId}"`), `bundle.js 缺少关键按钮声明 id="${btnId}"`);
    assert.ok(
      bundleCode.includes(`getElementById('${btnId}')`) || bundleCode.includes(`getElementById("${btnId}")`),
      `bundle.js 缺少关键按钮事件绑定 getElementById('${btnId}')`
    );
  }
  const fullUiHtml = bundleCode + '\n' + indexHtml;
  for (const attr of [
    'data-herb-primer', 'data-tier-pick', 'data-primer-tab', 'data-stock-tab',
    'data-guest-pick', 'data-guest-sell-rack', 'data-pick-tool', 'data-up', 'data-save-slot'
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
  st.coins = 50000;
  assert.equal(g.rent(3).amount, 135);
  assert.equal(g.rent(18).amount, 6480);
  assert.equal(g.start('heavy'), true);
  assert.equal(st.furnace.turn, 10);
  assert.ok(st.furnace.value > Math.round((24 + 9 * 9 + 2.4 * 81 + 0.09 * 729) * 1.08 * 1.25 * 1.55));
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
  assert.equal(game.start('heavy'), true);
  assert.equal(state.furnace.marketTagActive, true);
  assert.equal(state.furnace.contractStacks, 4);
  const prof = game.profile(state.furnace);
  assert.equal(prof.weights.success, 49 + 6);
  assert.equal(prof.weights.big, 8.2 + 6);
  const baseRisk = game.risk({ ...state.furnace, contractStacks: 0 });
  assert.ok(Math.abs(game.risk(state.furnace) - baseRisk * Math.pow(0.93, 4)) < 1e-9);
});

check('V224：第 12 天必定触发「丹会风声」明确终局备战提示', () => {
  const state = game.reset();
  state.day = 11;
  state.coins = 50000;
  game.endDay();
  assert.equal(state.day, 12);
  assert.equal(state.imperialPrepSeen, true);
  assert.ok(state.customers.some(c => c.cid === 'imperial-prep-12' && c.tag === '丹会风声'));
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
