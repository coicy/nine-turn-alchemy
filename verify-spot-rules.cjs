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
  const asset = tool.id === 'material_pouch' ? 'surplus-pouch' :
    tool.id === 'consign_plate' ? 'consignment-plaque' : tool.id;
  assert.ok(fs.existsSync(path.join(release, 'assets/warm-cinnabar/props', `tool-${asset}.webp`)), tool.id);
}
vm.createContext(runtime);
vm.runInContext(source.slice(0, entry) + `
  render = renderModal = setTransientFeedback = showToast = playTone = triggerGuestBubble = clearToast = () => {};
  window.test = {
    reset: () => { modal = null; state = newGameState(true); return state; },
    start: startPill,
    step: () => { lastRefineAt = -1e12; refineStep(); },
    risk: pill => computeProbs(pill).risk.explode,
    profile: computeProbs,
    quote: pillMarketQuote,
    sell: (index, id) => sellPillToCustomer(state.rack[index], id, index),
    price: (id, tier) => effectivePrimerPrice(getPrimerDef(id), tier),
    collect: collectPill,
    match: matchCustomerForPill,
  };
})();`, runtime);
const game = runtime.window.test;
const results = [];

function check(name, test) {
  test();
  results.push(name);
}

function start(tools = []) {
  const state = game.reset();
  state.coins = 1000;
  state.equipped = tools;
  state.market = { id: 'test', bonus: 0, match: () => false };
  assert.equal(game.start('regular'), true);
  return state;
}

function customer(state) {
  state.customers = [{ cid: 'buyer', kind: 'demand', nature: 'warm', minTurn: 1, minValue: 60, bonusRate: 0, fulfilled: false }];
  state.rack = [{ name: '丹', nature: 'warm', turn: 5, grossValue: 100 }];
}

for (const [id, turn, multiplier] of [
  ['ward', 12, 0.9], ['hearth_pin', 12, 0.72], ['pulse_ring', 8, 0.68],
  ['quiet_lamp', 12, 0.9], ['slow_plate', 12, 0.92], ['pressure_plate', 12, 1.18],
  ['red_nail', 12, 1.22], ['fissure_cone', 12, 1.12],
]) {
  check(id + '：按描述修正炸炉概率', () => {
    const state = start();
    Object.assign(state.furnace, { turn, safeStreak: 2, refineCount: 0 });
    const base = game.risk(state.furnace);
    state.equipped = [id];
    assert.ok(Math.abs(game.risk(state.furnace) - base * multiplier) < 1e-9);
  });
}

for (const [id, field, increment] of [['stone', 'success', 10], ['lucky', 'big', 8]]) {
  check(id + '：按描述修正结果权重', () => {
    const state = start();
    const base = game.profile(state.furnace).weights[field];
    state.equipped = [id];
    assert.equal(game.profile(state.furnace).weights[field], base + increment);
  });
}

check('引爆珠：满符后赌一步，自然成功多三转', () => {
  const state = start(['ignite_pearl']);
  Object.assign(state.furnace, { turn: 15, quality: 2, value: 500, yuanHigh: 500 });
  state.ritualCharge = 9;
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 19);
  assert.equal(state.furnace.toolUses.ignite, 1);
});

check('灰烬匣：炸炉药力进入下一炉', () => {
  const state = start(['ash_box']);
  Object.assign(state.furnace, { turn: 20, value: 5000, yuanBonus: 1000 });
  values = [0, 0.5];
  game.step();
  assert.equal(state.ashCarry, 1500);
  assert.equal(game.start('regular'), true);
  assert.equal(state.furnace.yuanPool, 1500);
  assert.equal(state.ashCarry, 0);
});

check('余料囊：普通成交后常规开炉减十钱', () => {
  const state = start(['material_pouch']);
  state.furnace = null;
  customer(state);
  game.sell(0, 'buyer');
  assert.equal(state.regularDiscount, 10);
  assert.equal(game.price('warm_wood', 'regular'), 18);
  assert.equal(game.start('regular'), true);
  assert.equal(state.regularDiscount, 0);
});

check('进货符：普通成交后重本开炉减十五钱', () => {
  const state = start(['stock_talisman']);
  state.furnace = null;
  customer(state);
  game.sell(0, 'buyer');
  assert.equal(state.heavyDiscount, 15);
  assert.equal(game.price('warm_wood', 'heavy'), 63);
  assert.equal(game.start('heavy'), true);
  assert.equal(state.heavyDiscount, 0);
});

check('藏香牌：隔日首次普通成交加价', () => {
  const state = start(['consign_plate']);
  state.furnace = null;
  state.day = 2;
  customer(state);
  const pill = state.rack[0];
  const buyer = state.customers[0];
  const base = game.quote(pill, buyer);
  pill.scented = true;
  pill.collectedDay = 1;
  assert.equal(game.quote(pill, buyer), Math.round(base * 1.2));
  game.sell(0, 'buyer');
  assert.equal(state.scentSaleDay, 2);
});

check('淬火盏：自然受损后两次降险', () => {
  const state = start(['repair']);
  Object.assign(state.furnace, { turn: 10, value: 200 });
  values = [0.99, 0.99];
  game.step();
  assert.equal(state.furnace.repairSteps, 2);
  const reduced = game.risk(state.furnace);
  state.equipped = [];
  assert.ok(Math.abs(reduced - game.risk(state.furnace) * 0.75) < 1e-9);
  state.equipped = ['repair'];
  values = [0.99, 0.4];
  game.step();
  assert.equal(state.furnace.repairSteps, 1);
});

check('镇炉印与返生鼎符：依次挡炸且不记自然伤痕', () => {
  const state = start(['seal', 'phoenix']);
  Object.assign(state.furnace, { turn: 12, value: 500 });
  values = [0, 0.4];
  game.step();
  assert.equal(state.furnace.toolUses.seal, 1);
  assert.equal(state.furnace.toolUses.phoenix, undefined);
  assert.equal(state.furnace.scars, 0);
  values = [0, 0.4];
  game.step();
  assert.equal(state.furnace.toolUses.phoenix, 1);
  assert.equal(state.furnace.ended, false);
  assert.equal(state.furnace.scars, 0);
});

check('双仪环与断续索：维持不打断成功连段', () => {
  const state = start(['chain', 'broken_link']);
  values = [0.99, 0.3];
  game.step();
  values = [0.99, 0.7];
  game.step();
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 4);
});

check('归险尺：27转归元以余火换两转', () => {
  const state = start(['risk_ruler']);
  Object.assign(state.furnace, { turn: 26, yuanNode: 2, yuanPool: 2000, yuanHigh: 1000000000, value: 200 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 29);
  assert.equal(state.furnace.yuanBonus, 1000);
  assert.equal(state.furnace.toolUses.ruler, 1);
});

check('回纹托：受损收丹后下一炉首步免炸', () => {
  const state = start(['pattern_tray']);
  state.furnace.scars = 1;
  game.collect();
  assert.equal(state.nextRiskBuffer, 1);
  assert.equal(game.start('regular'), true);
  assert.equal(game.risk(state.furnace), 0);
  values = [0.4];
  game.step();
  assert.equal(state.furnace.safeBuffer, 0);
});

check('护胆匣：首次受损不退转且保留九成二药力', () => {
  const state = start(['guard_casket']);
  Object.assign(state.furnace, { turn: 10, value: 500 });
  values = [0.99, 0.99];
  game.step();
  assert.equal(state.furnace.turn, 10);
  assert.equal(state.furnace.value, 460);
  assert.equal(state.furnace.toolUses.guard_casket, 1);
});

check('定息香：维持后的下一步降低风险', () => {
  const state = start(['still_incense']);
  Object.assign(state.furnace, { turn: 10, value: 500 });
  values = [0.99, 0.7];
  game.step();
  assert.equal(state.furnace.stillDamp, true);
  const reduced = game.risk(state.furnace);
  state.furnace.stillDamp = false;
  assert.ok(Math.abs(reduced - game.risk(state.furnace) * 0.72) < 1e-9);
});

check('稳元符：首次九转归元保底十二药力', () => {
  const state = start(['steady_talisman']);
  Object.assign(state.furnace, { turn: 8, yuanPool: 0, yuanHigh: 1000000 });
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 9);
  assert.equal(state.furnace.yuanBonus, 12);
});

check('纳息珠：收丹时兑现余火，上限十八', () => {
  const state = start(['breath_pearl']);
  Object.assign(state.furnace, { value: 100, yuanPool: 100 });
  game.collect();
  assert.equal(state.rack[0].grossValue, 118);
});

for (const [id, expected] of [['crack_bowl', 6], ['scar_ruler', 3]]) {
  check(id + '：自然受损积攒余火', () => {
    const state = start([id]);
    Object.assign(state.furnace, { turn: 10, value: 500, yuanHigh: 1000000, yuanNode: 1 });
    values = [0.99, 0.99];
    game.step();
    assert.equal(state.furnace.yuanPool, expected);
  });
}

check('逆火符：自然受损后的下一次成功多一转', () => {
  const state = start(['reverse_fire']);
  Object.assign(state.furnace, { turn: 10, value: 500 });
  values = [0.99, 0.99];
  game.step();
  assert.equal(state.furnace.turn, 9);
  values = [0.99, 0.3];
  game.step();
  assert.equal(state.furnace.turn, 11);
});

check('逆命灯：受损时按催炼前药力与当步风险积攒余火', () => {
  const state = start(['reverse_lamp']);
  Object.assign(state.furnace, { turn: 10, value: 500, yuanHigh: 1000000, yuanNode: 1 });
  const expected = Math.round(500 * game.risk(state.furnace) * 0.35);
  values = [0.99, 0.99];
  game.step();
  assert.equal(state.furnace.yuanPool, expected);
});

check('焦痕印：按自然伤痕增加创新高的余火', () => {
  const state = start(['scorch_seal']);
  Object.assign(state.furnace, { turn: 10, scars: 2, yuanHigh: 0, yuanPool: 0, yuanNode: 1 });
  const risk = game.risk(state.furnace);
  values = [0.99, 0.3];
  game.step();
  assert.ok(Math.abs(state.furnace.yuanPool - state.furnace.value * risk * 1.16) < 1e-9);
});

check('败炉契：炸炉返还实际筹料成本的一半', () => {
  const state = start(['failed_contract']);
  Object.assign(state.furnace, { turn: 10, value: 500 });
  const before = state.coins;
  values = [0, 0.5];
  game.step();
  assert.equal(state.coins, before + 14);
});

for (const [id, change, expected] of [
  ['market_tag', {}, 63], ['cooling_tag', {}, 61], ['client_contract', {}, 63],
  ['ember_tray', { scars: 1 }, 63], ['medicine_seal', {}, 61],
  ['ash_contract', { riskPeak: 0.45 }, 60],
]) {
  check(id + '：普通现货客求结算', () => {
    const state = start([id]);
    customer(state);
    Object.assign(state.rack[0], change);
    assert.equal(game.quote(state.rack[0], state.customers[0]), expected);
  });
}

check('造物模与工料秤：造物售价和购料成本', () => {
  const state = start(['craft_mold', 'material_scale']);
  customer(state);
  state.rack[0].craftKind = 'bird';
  state.customers[0].kind = 'rich';
  assert.equal(game.quote(state.rack[0], state.customers[0]), 65);
  assert.equal(game.price('bird', 'regular'), 77);
});

check('终局：同一枚丹药同时满足两项', () => {
  game.reset();
  const final = { kind: 'final', minTurn: 50, minValue: 100000 };
  assert.equal(game.match(final, { turn: 49, grossValue: 100000 }), false);
  assert.equal(game.match(final, { turn: 50, grossValue: 99999 }), false);
  assert.equal(game.match(final, { turn: 50, grossValue: 100000 }), true);
  assert.equal(game.match(final, { turn: 50, grossValue: 100000, craftKind: 'bird' }), false);
});

for (const name of results) console.log('PASS ' + name);
console.log(`PASS ${results.length} 项确定性规则检查`);
