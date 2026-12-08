(() => {
  'use strict';

  const SAVE_KEY = 'nta_spot_candidate_v1';
  const ACTIVE_SLOT_KEY = 'nta_spot_active_slot_v1';
  let activeSaveSlot = 1;
  try {
    const savedSlot = Number(localStorage.getItem(ACTIVE_SLOT_KEY));
    if (Number.isInteger(savedSlot) && savedSlot >= 1 && savedSlot <= 3) activeSaveSlot = savedSlot;
  } catch (_) {}

  function saveSlotKey(slot = activeSaveSlot) {
    return slot === 1 ? SAVE_KEY : `${SAVE_KEY}_slot_${slot}`;
  }
  const BREAK_CURVE = [0, .018, .059, .129, .248, .297, .347, .383, .418, .443, .467, .491, .505, .519, .532, .545, .558, .576, .594, .612, .63, .639, .648, .657, .666, .675, .684, .693, .702, .711, .72];
  const SIM_CFG = (window.AlchemySimConfig && typeof window.AlchemySimConfig === 'object') ? window.AlchemySimConfig : null;
  const DEFAULT_RENT_SCHEDULE = { 3: 150, 6: 380, 9: 850, 12: 1800, 15: 5000, 18: 11500, 21: 22000 };
  const RENT_SCHEDULE = (SIM_CFG && SIM_CFG.rentSchedule && typeof SIM_CFG.rentSchedule === 'object')
    ? { ...DEFAULT_RENT_SCHEDULE, ...SIM_CFG.rentSchedule }
    : DEFAULT_RENT_SCHEDULE;
  const BASE_EXPLODE_OFFSET = (SIM_CFG && Number.isFinite(SIM_CFG.baseExplodeOffset)) ? SIM_CFG.baseExplodeOffset : -0.16;
  const HEAVY_POTENCY_MULT = (SIM_CFG && Number.isFinite(SIM_CFG.heavyPotencyMult)) ? SIM_CFG.heavyPotencyMult : 1.55;
  const FINAL_TURN_REQ = (SIM_CFG && Number.isFinite(SIM_CFG.finalTurnReq)) ? SIM_CFG.finalTurnReq : 50;
  const FINAL_POTENCY_REQ = (SIM_CFG && Number.isFinite(SIM_CFG.finalPotencyReq)) ? SIM_CFG.finalPotencyReq : 100000;
  const RENT_DAYS = [3, 6, 9, 12, 15, 18, 21];
  const SLOT_EXPANSION_COSTS = { 3: 180, 4: 450, 5: 1000 };
  const TURN_THRESHOLDS = [1, 3, 5, 9, 10, 15, 30, 45, 60, 80, 100];

  const Economy = window.AlchemyEconomy;
  const PillPalette = window.AlchemyPillPalette;
  const Crafts = window.AlchemyCrafts;
  const Catalog = window.AlchemyCustomerCatalog;
  const TOOL_DEFS = window.AlchemySpotTools || [];

  if (!window.AlchemyAdBridge) {
    window.AlchemyAdBridge = {
      isMock: true,
      showRewardedAd(placement, callback) {
        const result = { rewarded: true, mock: true, placement: String(placement || '') };
        if (typeof callback === 'function') callback(result);
        return Promise.resolve(result);
      }
    };
  }

  const PROTOTYPES = {
    steady: { label: '稳', cls: 'proto-steady', desc: '降险保底 · 维持略高' },
    crack: { label: '裂', cls: 'proto-crack', desc: '受损不退转 · 每疤 +12% 价' },
    fierce: { label: '烈', cls: 'proto-fierce', desc: '高炸炉险 · 药力增幅 ×1.22' }
  };

  const PRIMERS = [
    { id: 'warm_wood', name: '温木主引', nature: 'warm', appearance: 'ochre-brown', proto: 'steady', tier: 0, baseCost: 28 },
    { id: 'frost_ice', name: '寒霜主引', nature: 'cool', appearance: 'tin-white', proto: 'crack', tier: 0, baseCost: 28 },
    { id: 'blaze_fire', name: '赤炎主引', nature: 'warm', appearance: 'lead-red', proto: 'fierce', tier: 0, baseCost: 28 },
    { id: 'gold_metal', name: '庚金主引', nature: 'cool', appearance: 'magnetite-black', proto: 'steady', tier: 1, baseCost: 34, potencyMult: 1.08 },
    { id: 'earth_amber', name: '厚土主引', nature: 'neutral', appearance: 'lead-yellow', proto: 'steady', tier: 1, baseCost: 34, potencyMult: 1.08 },
    { id: 'yin_lotus', name: '玄阴主引', nature: 'cool', appearance: 'ochre-violet', proto: 'crack', tier: 1, baseCost: 38, potencyMult: 1.16 },
    { id: 'yang_sun', name: '纯阳主引', nature: 'warm', appearance: 'copper-red', proto: 'fierce', tier: 1, baseCost: 40, potencyMult: 1.20 },
    { id: 'plain_dew', name: '素露主引', nature: 'neutral', appearance: 'plain', proto: 'steady', tier: 1, baseCost: 26 }
  ];

  const MILESTONE_DAY_MAP = {
    3: { arcId: 'special-hua', stage: 1, minTurn: 4, mult: 1.55, portrait: 'assets/warm-cinnabar/hua-mantang.webp', note: 'courier', intro: '今晚万寿堂会顶场，急求压咳好丹！', bubbleGood: '好火候，柱子嗓子有救！', bubbleDmg: '莫伤了丹，台上等着救命', bubbleExplode: '哎呀！这可如何登台？' },
    6: { arcId: 'special-bai', stage: 1, minTurn: 5, mult: 1.65, portrait: 'assets/warm-cinnabar/bai-xiaoqi.webp', note: 'herbal', intro: '别人怕丹毒，只管把火扇猛些给我练胆！', bubbleGood: '够猛！再扇旺三分才好', bubbleDmg: '带伤正好试毒，继续！', bubbleExplode: '炸得痛快！再来一炉！' },
    9: { arcId: 'special-qin', stage: 1, minTurn: 6, mult: 1.75, portrait: 'assets/warm-cinnabar/qin-yuchan.webp', note: 'guard', intro: '老侯爷久卧待药，请借掌柜一炉旺火。', bubbleGood: '果真醇厚，恰合老侯爷', bubbleDmg: '火候微偏，务必收稳', bubbleExplode: '府里等着用药呢…' },
    12: { arcId: 'special-jiao', stage: 1, minTurn: 7, mult: 1.85, portrait: 'assets/warm-cinnabar/jiao-banxian.webp', note: 'recluse', intro: '壳越硬越耐埋！带点裂纹更像前朝遗丹！', bubbleGood: '壳够结实，入土不散！', bubbleDmg: '妙极！这裂纹像足古物', bubbleExplode: '全碎了倒也能搓泥丸…' },
    15: { arcId: 'special-cui', stage: 1, minTurn: 8, mult: 1.95, portrait: 'assets/warm-cinnabar/cui-baojuan.webp', note: 'scholar', intro: '堂上验人只求面色红润，大后天自有公论。', bubbleGood: '成色端正，最省口舌', bubbleDmg: '休叫面上挂了伤痕', bubbleExplode: '莫误了后日钦差验人' },
    18: { arcId: 'imperial-gao', stage: 1, minTurn: 10, mult: 2.15, portrait: 'assets/warm-cinnabar/gao-quan.webp', note: 'guard', intro: '太医署正在收购丹药，掌柜可有合适的现货？', bubbleGood: '稳当！太医署好写贺表', bubbleDmg: '御前之物切莫留下瘢痕', bubbleExplode: '空匣可不好交旨啊…' }
  };

  const TREASURE_GUESTS = [
    { id: 'special-jiao', name: '焦半仙', portrait: 'assets/warm-cinnabar/jiao-banxian.webp', note: 'recluse' },
    { id: 'special-bai', name: '白小七', portrait: 'assets/warm-cinnabar/bai-xiaoqi.webp', note: 'herbal' },
    { id: 'special-hua', name: '花满堂', portrait: 'assets/warm-cinnabar/hua-mantang.webp', note: 'courier' },
    { id: 'special-qin', name: '秦玉蝉', portrait: 'assets/warm-cinnabar/qin-yuchan.webp', note: 'guard' },
    { id: 'special-cui', name: '崔抱卷', portrait: 'assets/warm-cinnabar/cui-baojuan.webp', note: 'scholar' },
    { id: 'imperial-gao', name: '高全', portrait: 'assets/warm-cinnabar/gao-quan.webp', note: 'guard' }
  ];

  const COMMON_CUSTOMERS = [
    { id: 'merchant-zhou', name: '周掌柜', portrait: 'assets/warm-cinnabar/merchant.webp', note: 'merchant' },
    { id: 'traveller-lin', name: '林行舟', portrait: 'assets/warm-cinnabar/scholar.webp', note: 'scholar' },
    { id: 'herbalist-he', name: '何采药', portrait: 'assets/warm-cinnabar/herbalist.webp', note: 'herbal' },
    { id: 'clothier-lu', name: '陆绣', portrait: 'assets/warm-cinnabar/clothier.webp', note: 'merchant' },
    { id: 'artificer', name: '器铺掌柜', portrait: 'assets/warm-cinnabar/artificer.webp', note: 'merchant' }
  ];

  const LEGACY_PORTRAIT_UPGRADE = {
    'assets/customers-market/hua-mantang-v4.webp': 'assets/warm-cinnabar/hua-mantang.webp',
    'assets/customers-market/bai-xiaoqi-v4.webp': 'assets/warm-cinnabar/bai-xiaoqi.webp',
    'assets/customers-market/qin-yuchan-v4.webp': 'assets/warm-cinnabar/qin-yuchan.webp',
    'assets/customers-market/jiao-banxian-v4.webp': 'assets/warm-cinnabar/jiao-banxian.webp',
    'assets/customers-market/cui-baojuan-v4.webp': 'assets/warm-cinnabar/cui-baojuan.webp',
    'assets/customers-market/gao-quan-v4.webp': 'assets/warm-cinnabar/gao-quan.webp',
    'assets/customers-market/clothier-v4.webp': 'assets/warm-cinnabar/clothier.webp'
  };

  const MARKETS = [
    { id: 'm_cool', text: '寒丹紧缺 · 寒性售价 +50%', match: p => !p.craftKind && p.nature === 'cool', badge: '↑50%', bonus: 0.50 },
    { id: 'm_warm', text: '军驿急征烈丹 · 温火 +45%', match: p => !p.craftKind && p.nature === 'warm', badge: '↑45%', bonus: 0.45 },
    { id: 'm_scar', text: '奇客重金收裂丹 · 伤痕 +60%', match: p => (p.scars || 0) > 0, badge: '裂↑', bonus: 0.60 },
    { id: 'm_high', text: '豪客追捧高转 · 10转+ +60%', match: p => (p.turn || 1) >= 10, badge: '高转↑', bonus: 0.60 },
    { id: 'm_craft', text: '权贵急收造物 · 造物 +80%', match: p => !!p.craftKind, badge: '↑80%', bonus: 0.80 }
  ];

  // 与 V220 scene-projection.js 一致的温暖金石场景投影坐标
  const SCENE_PROJ = {
    'room-desktop': {
      ox: 0.5, oy: 0.5,
      mouth: { x: 333 / 1254, y: 547 / 1254, w: 185 / 1254, h: 57 / 1254 },
      fire: { x: 364 / 1254, y: 735 / 1254, w: 128 / 1254, h: 58 / 1254 },
      pill: { x: 426 / 1254, y: 579 / 1254 },
      pillDia: 40 / 1254,
      door: { x: 920 / 1254, y: 442 / 1254, w: 116 / 1254, h: 224 / 1254 },
      casket: { x: 800 / 1254, y: 660 / 1254 },
      tools: [771, 834].flatMap(x => [465, 538, 609].map(y => ({ x: x / 1254, y: y / 1254 })))
    },
    'furnace-desktop': {
      ox: 0.22, oy: 0.52,
      mouth: { x: 184 / 1254, y: 453 / 1254, w: 373 / 1254, h: 119 / 1254 },
      fire: { x: 263 / 1254, y: 824 / 1254, w: 209 / 1254, h: 105 / 1254 },
      pill: { x: 372 / 1254, y: 526 / 1254 },
      pillDia: 80 / 1254,
      bodyRight: 650 / 1254
    },
    'room-mobile': {
      ox: 0.5, oy: 0.45,
      mouth: { x: 0.104265, y: 0.438903, w: 0.29856, h: 0.02722 },
      fire: { x: 73 / 390, y: 474 / 900, w: 44 / 390, h: 37 / 900 },
      pill: { x: 0.258169, y: 397 / 900 },
      pillDia: 0.058926,
      door: { x: 344 / 390, y: 405 / 900, w: 56 / 390, h: 56 / 900 },
      casket: { x: 274 / 390, y: 444 / 900 },
      tools: [271, 328].flatMap(x => [312, 356, 399].map(y => ({ x: x / 390, y: y / 900 })))
    },
    'furnace-mobile': {
      ox: 0.5, oy: 0.43,
      mouth: { x: 0.16, y: 0.326, w: 0.45, h: 0.068 },
      fire: { x: 0.25, y: 0.515, w: 0.27, h: 0.075 },
      pill: { x: 0.385, y: 0.366 },
      pillDia: 0.102,
      bodyRight: 0.681294
    }
  };

  let state = null;
  let lastRefineAt = 0;
  let refineCooldownMs = 0;
  let modal = null;
  let openMenu = null;        // null | 'location' | 'book' | 'settings'
  let stockTab = 'materials'; // 'materials' | 'products' | 'tools'
  let heldPrimer = null;      // null | { primerId, tier, useCredit }
  let counterPage = 0;
  let selectedRackIndex = -1; // -1 when none; -2 when inspecting state.pendingPill
  let selectedToolId = null;
  let selectedGuestId = null;
  let toastTimer = null;
  let feedbackTimer = null;
  let explodedToday = false;
  let adClaimPending = false;
  let audioCtx = null;
  let craftFrames = window.AlchemySpotCraftFrames || null;
  let dragState = null;
  let suppressHerbClickUntil = 0;
  const loadedImages = new Map();
  const loadingImages = new Set();

  function preloadCraftFrames() {
    if (craftFrames) return;
    fetch('assets/warm-cinnabar/growth/frames.json')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data) {
          craftFrames = data;
          hydrateAllCanvases();
        }
      })
      .catch(() => {});
  }

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function qualityAtTurn(turn) {
    return turn >= 60 ? 4 : turn >= 30 ? 3 : turn >= 15 ? 2 : turn >= 5 ? 1 : 0;
  }

  function frameIndexForTurn(turn) {
    return Math.max(0, TURN_THRESHOLDS.filter(min => (turn || 1) >= min).length - 1);
  }

  function playTone(kind, extra) {
    if (state && state.soundEnabled === false) return;
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.playSfx === 'function') {
      window.SpotJuice.playSfx(kind, extra);
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      if (kind === 'big') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      } else if (kind === 'explode') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(kind === 'sell' ? 660 : 380, now);
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      }
      osc.start(now);
      osc.stop(now + 0.25);
    } catch (_) {}
  }

  function nextRentInfo(day) {
    const targetDay = RENT_DAYS.find(d => d >= day) || (21 + Math.ceil((day - 21) / 3) * 3);
    const amount = RENT_SCHEDULE[targetDay] || Math.round((RENT_SCHEDULE[21] || 15000) * Math.pow(1.6, Math.max(1, (targetDay - 21) / 3)));
    return { targetDay, daysLeft: targetDay - day, amount };
  }

  function repTierInfo(rep) {
    if (rep <= 2) return { name: '门可罗雀', mult: 0.8, richBonus: -1, primerDisc: 1, desc: '豪客绝迹 · 压价20% · 灵料停供' };
    if (rep <= 5) return { name: '小本立足', mult: 1.0, richBonus: 0.1, primerDisc: 1, desc: '常规客流 · 基准报价' };
    if (rep <= 8) return { name: '远近闻名', mult: 1.2, richBonus: 0.35, primerDisc: 0.9, desc: '售价+20% · 灵料9折 · 易遇豪客' };
    return { name: '名震京畿', mult: 1.4, richBonus: 0.6, primerDisc: 0.85, desc: '售价+40% · 豪客增多 · 灵料85折' };
  }

  function createDailyMarket(day, tutorialActive) {
    if (tutorialActive && day === 1) return MARKETS[0];
    const pool = day < 3 ? MARKETS.slice(0, 4) : MARKETS;
    return pool[(day * 7 + Math.floor(Math.random() * pool.length)) % pool.length];
  }

  function traitMatches(rule, pill) {
    if (!rule || !pill) return false;
    if (rule === 'unscarred') return (pill.scars || 0) === 0;
    if (rule === 'scarred') return (pill.scars || 0) > 0 || (pill.riskPeak || 0) >= 0.35;
    if (rule === 'highRisk') return (pill.riskPeak || 0) >= 0.35 || pill.nature === 'warm' || (pill.turn || 1) >= 7;
    if (rule === 'excess') return (pill.grossValue || pill.value || 0) >= 120 || (pill.turn || 1) >= 8;
    if (rule === 'highTurn') return (pill.turn || 1) >= 5;
    return false;
  }

  function createMilestoneCustomer(day) {
    const m = MILESTONE_DAY_MAP[day];
    if (!m) return null;
    const arc = Catalog?.specialArcs?.[m.arcId];
    const stg = arc?.stages?.[m.stage];
    const reqVal = Math.round(90 + day * 28);
    const nature = stg?.preferredNature === 'cool' ? 'cool' : stg?.preferredNature === 'warm' ? 'warm' : null;
    const natStr = nature === 'cool' ? '寒' : nature === 'warm' ? '温火' : '';
    const traitHint = stg?.traitRule === 'unscarred' ? '无伤' : stg?.traitRule === 'scarred' ? '带裂' : stg?.traitRule === 'highRisk' ? '烈性主引' : '';
    return {
      cid: `milestone-${day}`,
      name: arc?.name || m.arcId,
      role: arc?.role || '大考贵客',
      portrait: m.portrait,
      noteStyle: m.note,
      kind: 'milestone',
      arcId: m.arcId,
      arcStage: m.stage,
      orderName: stg?.orderName || '特令急单',
      tag: `${stg?.orderName || '特令'} · ${natStr}${m.minTurn}转+${traitHint ? '·' + traitHint : ''}`,
      intro: m.intro,
      nature,
      minValue: reqVal,
      minTurn: m.minTurn,
      bonusRate: Number((m.mult - 1).toFixed(2)),
      traitRule: stg?.traitRule || null,
      traitBonus: stg?.traitBonus || 24,
      bubbleGood: m.bubbleGood,
      bubbleDmg: m.bubbleDmg,
      bubbleExplode: m.bubbleExplode,
      journalDone: stg?.journalDone || `${arc?.name || ''}取走了满意的${stg?.orderName || '丹药'}。`,
      journalFailed: stg?.journalFailed || `${arc?.name || ''}未能按期求得${stg?.orderName || '丹药'}，悄然离去。`,
      journalSkipped: stg?.journalSkipped || `${arc?.name || ''}之单被他单截胡跳过，只留下一段坊间传闻。`,
      fulfilled: false,
      breached: false
    };
  }

  function createDailyCustomers(day, rep, market, plaqueLevel, tutorialActive) {
    const tier = repTierInfo(rep);
    if (tutorialActive && day === 1) {
      return [
        {
          cid: 'cust-1-0',
          name: '张员外',
          portrait: COMMON_CUSTOMERS[0].portrait,
          noteStyle: COMMON_CUSTOMERS[0].note,
          kind: 'demand',
          tag: '温丹 ≥60 · 赏 75 钱',
          nature: 'warm',
          minValue: 60,
          minTurn: 1,
          bonusRate: 0.30,
          fixedMinPayout: 75,
          fulfilled: false
        },
        {
          cid: 'cust-1-1',
          name: '林行舟',
          portrait: COMMON_CUSTOMERS[1].portrait,
          noteStyle: COMMON_CUSTOMERS[1].note,
          kind: 'demand',
          tag: '寒丹 ≥70 · +35%',
          nature: 'cool',
          minValue: 70,
          minTurn: 1,
          bonusRate: 0.35,
          fulfilled: false
        },
        {
          cid: 'cust-1-2',
          name: '何采药',
          portrait: COMMON_CUSTOMERS[2].portrait,
          noteStyle: COMMON_CUSTOMERS[2].note,
          kind: 'rich',
          tag: '豪客 · 4转+ (+45%)',
          nature: null,
          minValue: 40,
          minTurn: 4,
          bonusRate: 0.45,
          fulfilled: false
        }
      ];
    }

    const list = [];
    const milestone = createMilestoneCustomer(day);
    if (milestone) list.push({ ...milestone, kind: 'demand' });

    const commonCount = milestone ? (plaqueLevel >= 1 ? 3 : 2) : (plaqueLevel >= 1 ? 4 : 3);
    const baseReq = Math.round(55 + day * 18 + plaqueLevel * 20);
    for (let i = 0; i < commonCount; i++) {
      const c = COMMON_CUSTOMERS[(day + i) % COMMON_CUSTOMERS.length];
      const isRich = rep > 2 && i === commonCount - 1 && (Math.random() < 0.35 + tier.richBonus + plaqueLevel * 0.15);
      const wantCool = (day + i) % 3 === 1;
      const wantWarm = (day + i) % 3 === 0;
      const nature = isRich ? null : (wantCool ? 'cool' : wantWarm ? 'warm' : null);
      const minTurn = isRich ? Math.min(15, 4 + Math.floor(day / 2)) : 1;
      const minValue = Math.round(baseReq * (isRich ? 1.35 : 0.9 + i * 0.15));
      const bonusRate = Number((isRich ? 0.40 + plaqueLevel * 0.08 : 0.25 + (i === 0 ? 0.10 : 0)).toFixed(2));
      const pctStr = `+${Math.round(bonusRate * 100)}%`;
      const tag = isRich
        ? `豪客 · 任意${minTurn}转+ (${pctStr})`
        : `${nature === 'cool' ? '寒丹' : nature === 'warm' ? '温火丹' : '任意丹'} ≥${minValue} · ${pctStr}`;
      list.push({
        cid: `cust-${day}-${i}`,
        name: c.name,
        portrait: c.portrait,
        noteStyle: c.note,
        kind: isRich ? 'rich' : 'demand',
        tag,
        nature,
        minValue,
        minTurn,
        bonusRate,
        fulfilled: false
      });
    }

    if (day % 2 === 0) {
      const g = TREASURE_GUESTS[Math.floor((day - 1) / 2) % TREASURE_GUESTS.length];
      const reqTurn = Math.min(15, Math.max(4, Math.floor(3 + day * 0.8)));
      list.push({
        cid: `treasure-${day}`,
        name: g.name,
        portrait: g.portrait,
        noteStyle: g.note,
        kind: 'treasure',
        tag: `易宝奇客 · ${reqTurn}转+换法器`,
        nature: null,
        minValue: 0,
        minTurn: reqTurn,
        bonusRate: 0,
        fulfilled: false
      });
    }
    if (market && market.id === 'm_craft' && !tutorialActive) {
      const buyer = COMMON_CUSTOMERS[4];
      list.push({
        cid: `craft-buyer-${day}`,
        name: buyer.name,
        portrait: buyer.portrait,
        noteStyle: buyer.note,
        kind: 'rich',
        tag: '器铺掌柜收造物 · 造物或高转丹 · +40%',
        nature: null,
        minValue: 100,
        minTurn: 9,
        bonusRate: 0.40,
        fulfilled: false
      });
    }
    if (day === 21) list.push({
      cid: 'imperial-final', name: '宫廷使者', portrait: COMMON_CUSTOMERS[0].portrait,
      noteStyle: COMMON_CUSTOMERS[0].note, kind: 'final',
      tag: `长生仙丹 · ${FINAL_TURN_REQ}转以上 · 药力${FINAL_POTENCY_REQ}以上`, nature: null,
      minValue: FINAL_POTENCY_REQ, minTurn: FINAL_TURN_REQ, bonusRate: 0, fulfilled: false
    });
    return list;
  }

  function newGameState(skipTutorial = false) {
    const tutorialActive = !skipTutorial;
    const market = createDailyMarket(1, tutorialActive);
    return {
      version: 4,
      view: 'furnace',
      day: 1,
      endless: false,
      soundEnabled: true,
      coins: 80,
      rep: 5,
      repRewardsClaimed: [],
      misses: 0,
      finished: false,
      finishOutcome: '',
      ritualCharge: 0,
      freeGrassUsedDay: 0,
      debtCoins: 0,
      freePrimerCredits: 0,
      nextRiskBuffer: 0,
      day1AdToolClaimed: false,
      heavyStartsToday: 0,
      ashTurnCarry: 0,
      materialDiscountCount: 0,
      heavyDiscountCount: 0,
      regularDiscountCharges: 0,
      heavyDiscountCharges: 0,
      pouchRiskStacks: 0,
      talismanPotencyStacks: 0,
      marketTagSales: 0,
      clientContractStacks: 0,
      imperialPrepSeen: false,
      selectedPrimer: 'warm_wood',
      primerTab: 'pill',
      selectedTier: 'regular',
      equipped: [],
      slots: 3,
      upgrades: {
        furnaceSpeed: 0,
        plaque: 0,
        channel: 0
      },
      rack: [],
      pendingPill: null,
      market,
      customers: createDailyCustomers(1, 5, market, 0, tutorialActive),
      furnace: null,
      lastTriggeredTools: [],
      guestBubble: null,
      lastFeedback: { text: '', tone: '', until: 0 },
      todaySummary: { earned: 0, sold: 0 },
      lastDaySummary: null,
      chronicles: [],
      tutorial: {
        active: tutorialActive,
        step: tutorialActive ? 1 : 99,
        startedAt: Date.now(),
        p1Loaded: false,
        p1ReadySell: false,
        p2WarnedRisk: false,
        p3Rushed: false,
        treasureSpawned: false,
        seenBrokeTip: false,
        seenExplodeTip: false
      },
      stats: { attempts: 0, sold: 0, explosions: 0 },
      runMetrics: {
        startedAt: Date.now(),
        finishedAt: 0,
        furnaceStarts: 0,
        heavySurchargeCount: 0,
        draftPicks: [],
        day18Coins: null
      }
    };
  }

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(saveSlotKey()) || 'null');
      if (raw && (raw.version >= 1 && raw.version <= 4) && Number.isInteger(raw.day) && Array.isArray(raw.customers)) {
        raw.version = 4;
        if (!['room', 'furnace', 'counter'].includes(raw.view)) raw.view = 'furnace';
        raw.pendingPill = raw.pendingPill || null;
        raw.chronicles = Array.isArray(raw.chronicles) ? raw.chronicles : [];
        raw.todaySummary = raw.todaySummary || { earned: 0, sold: 0 };
        raw.lastTriggeredTools = Array.isArray(raw.lastTriggeredTools) ? raw.lastTriggeredTools : [];
        if (raw.soundEnabled === undefined) raw.soundEnabled = true;
        if (!raw.primerTab) raw.primerTab = 'pill';
        if (raw.day1AdToolClaimed === undefined) raw.day1AdToolClaimed = raw.day > 1;
        if (!Number.isFinite(raw.heavyStartsToday)) raw.heavyStartsToday = 0;
        if (!Number.isFinite(raw.ashTurnCarry)) raw.ashTurnCarry = 0;
        if (!Number.isFinite(raw.materialDiscountCount)) raw.materialDiscountCount = 0;
        if (!Number.isFinite(raw.heavyDiscountCount)) raw.heavyDiscountCount = 0;
        if (!Number.isFinite(raw.regularDiscountCharges)) raw.regularDiscountCharges = raw.regularDiscount > 0 ? 1 : 0;
        if (!Number.isFinite(raw.heavyDiscountCharges)) raw.heavyDiscountCharges = raw.heavyDiscount > 0 ? 1 : 0;
        if (!Number.isFinite(raw.pouchRiskStacks)) raw.pouchRiskStacks = 0;
        if (!Number.isFinite(raw.talismanPotencyStacks)) raw.talismanPotencyStacks = 0;
        if (!Number.isFinite(raw.marketTagSales)) raw.marketTagSales = 0;
        if (!Number.isFinite(raw.clientContractStacks)) raw.clientContractStacks = 0;
        if (raw.imperialPrepSeen === undefined) raw.imperialPrepSeen = raw.day >= 12;
        if (!raw.runMetrics || typeof raw.runMetrics !== 'object') {
          raw.runMetrics = {
            startedAt: Date.now(),
            finishedAt: 0,
            furnaceStarts: raw.stats?.attempts || 0,
            heavySurchargeCount: 0,
            draftPicks: Array.isArray(raw.equipped) ? [...raw.equipped] : [],
            day18Coins: null
          };
        }
        delete raw.lastExplodeDamp;
        raw.market = MARKETS.find(market => market.id === raw.market?.id) || MARKETS[0];
        for (const c of raw.customers) {
          if (c && LEGACY_PORTRAIT_UPGRADE[c.portrait]) c.portrait = LEGACY_PORTRAIT_UPGRADE[c.portrait];
          if (c && !c.noteStyle) c.noteStyle = 'merchant';
        }
        return raw;
      }
    } catch (_) {}
    return newGameState(false);
  }

  function saveState() {
    try {
      localStorage.setItem(saveSlotKey(), JSON.stringify(state));
      return true;
    } catch (_) {
      showToast('存档未能保存，请检查浏览器存储空间或权限');
      return false;
    }
  }

  function setTransientFeedback(text, tone = '', durationMs = 1750) {
    state.lastFeedback = { text, tone, until: Date.now() + durationMs };
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      const el = document.getElementById('fsFloatFeedback');
      if (el) el.classList.add('is-fading');
    }, Math.max(400, durationMs - 250));
  }

  function hasTool(id) {
    return state.equipped.includes(id);
  }

  function getPrimerDef(id) {
    const pill = PRIMERS.find(p => p.id === id);
    if (pill) return { ...pill, isCraft: false };
    const craft = Crafts?.get?.(id);
    if (craft) return { id: craft.id, name: craft.name, nature: 'neutral', appearance: 'craft-' + craft.id, proto: craft.id === 'lion' || craft.id === 'home' ? 'steady' : 'fierce', baseCost: craft.price, isCraft: true, craftKind: craft.id };
    return { ...PRIMERS[0], isCraft: false };
  }

  function primerMatchesMarket(primer) {
    if (!state.market || !(!state.tutorial.active || state.tutorial.step >= 2)) return false;
    if (primer.isCraft) return state.market.id === 'm_craft';
    if (state.market.id === 'm_cool') return primer.nature === 'cool';
    if (state.market.id === 'm_warm') return primer.nature === 'warm';
    if (state.market.id === 'm_scar') return primer.proto === 'crack';
    if (state.market.id === 'm_high') return primer.proto === 'fierce';
    return false;
  }

  function effectivePrimerPrice(primer, tier) {
    if (tier === 'free_grass') return 0;
    const scaleDisc = hasTool('material_scale') ? 0.75 : 1;
    if (primer.isCraft) return Math.max(1, Math.round(primer.baseCost * (state.upgrades.channel >= 3 ? 0.8 : 1) * scaleDisc));
    const repDisc = repTierInfo(state.rep).primerDisc;
    const chDisc = state.upgrades.channel >= 3 ? 0.8 : 1;
    const base = Math.round(primer.baseCost * repDisc * chDisc * scaleDisc);
    let cost = tier === 'heavy' ? Math.round(base * 2.8) : base;
    if (tier === 'heavy') {
      const extraHeavy = Math.max(0, (state.heavyStartsToday || 0) - 1);
      if (extraHeavy > 0) cost = Math.round(cost * (1 + 0.30 * extraHeavy));
    }
    const discount = tier === 'heavy' ? state.heavyDiscount : state.regularDiscount;
    return Math.max(1, cost - (discount || 0));
  }

  function pillPotency(pill) {
    if (!pill) return 0;
    if (Number.isFinite(pill.grossValue)) return pill.grossValue;
    return Math.round((pill.value || 0) + (pill.yuanBonus || 0));
  }

  function computeProbs(pill) {
    if (!pill || pill.turn >= 100 || pill.ended) return { available: false };
    const baseBreak = BREAK_CURVE[Math.min(30, pill.turn)] || 0.72;
    let explode = Math.max(0, baseBreak + BASE_EXPLODE_OFFSET);
    if (pill.proto === 'steady') explode *= 0.85;
    if (pill.proto === 'fierce') explode *= 1.22;
    if (pill.tier === 'heavy') explode *= 0.92;
    if (pill.stillDamp) explode *= 0.50;
    if (hasTool('ward')) explode *= 0.72;
    if (hasTool('hearth_pin') && pill.refineCount < 5) explode *= 0.60;
    if (hasTool('pulse_ring') && pill.turn < 20) explode *= 0.60;
    if (hasTool('quiet_lamp') && (pill.safeStreak >= 2 || pill.turn >= 3 && pill.turn % 3 === 0)) explode *= 0.74;
    if (hasTool('slow_plate')) explode *= 0.74;
    if (hasTool('pressure_plate')) explode *= 1.02;
    if (hasTool('red_nail') && pill.turn >= 6) explode *= 1.02;
    if (hasTool('fissure_cone') && pill.turn >= 9) explode *= 1.00;
    if (hasTool('scorch_seal') && (pill.scars || 0) > 0) explode *= Math.max(0.1, 1 - 0.09 * Math.min(4, pill.scars));
    if ((pill.pouchStacks || 0) > 0) explode *= Math.pow(0.91, pill.pouchStacks);
    if ((pill.contractStacks || 0) > 0) explode *= Math.pow(0.93, pill.contractStacks);
    if (hasTool('repair') && pill.repairSteps > 0) explode *= 0.55;
    explode = Math.max(0, Math.min(0.85, explode));

    let successW = 49 + (hasTool('stone') ? 16 : 0) + (pill.marketTagActive ? 6 : 0);
    let bigW = 8.2 + (hasTool('lucky') ? 14 : 0) + (pill.marketTagActive ? 6 : 0);
    let holdW = 25 + (pill.proto === 'steady' ? 5 : 0);
    let damageW = 8.2 + (pill.proto === 'crack' ? 4 : 0);
    const safeRun = (pill.ritualSafe || 0) > 0 || (pill.safeBuffer || 0) > 0;
    const total = successW + bigW + holdW + damageW;
    const surv = safeRun ? 1 : 1 - explode;

    let protection = null;
    if (!safeRun) {
      if (hasTool('seal') && (pill.toolUses.seal || 0) < 2) protection = { source: 'seal', outcome: 'damage', label: '镇炉印挡炸转损' };
      else if (hasTool('phoenix') && (pill.toolUses.phoenix || 0) < 2) protection = { source: 'phoenix', outcome: 'hold', label: '返生鼎符挡炸（×0.88）' };
    }

    const out = {
      explode: safeRun ? 0 : explode,
      damage: surv * (damageW / total),
      hold: surv * (holdW / total),
      success: surv * (successW / total),
      big: surv * (bigW / total)
    };
    const risk = { ...out };
    if (protection) {
      out[protection.outcome] += out.explode;
      out.explode = 0;
    }
    // 只读：结算用的 risk.explode 不变，另给界面一个真实炸炉率，镇炉印生效时也能照常外显。
    risk.rawExplode = safeRun ? 0 : explode;
    return { available: pill.turn < 100 && !pill.ended, out, risk, protection, safeRun, weights: { big: bigW, success: successW, hold: holdW, damage: damageW }, total };
  }

  function calcBaseValue(turn, quality, factor = 1, tier = 'regular', proto = 'steady') {
    const t = turn - 1;
    const tierMult = tier === 'free_grass' ? 0.62 : tier === 'heavy' ? HEAVY_POTENCY_MULT : 1.0;
    const protoMult = proto === 'fierce' && turn > 1 ? 1.12 : 1.0;
    return Math.round((24 + 9 * t + 2.4 * t * t + 0.09 * t * t * t) * (1 + quality * 0.08) * factor * tierMult * protoMult);
  }

  function pillMarketQuote(pill, customer = null) {
    if (!pill) return 0;
    const gross = pillPotency(pill);
    const marketMatched = state.market?.match?.(pill);
    const ordinarySale = customer && customer.kind !== 'treasure' && customer.kind !== 'final' && customer.kind !== 'notice';
    let toolBonus = 0;
    if (ordinarySale && hasTool('market_tag')) toolBonus += 0.12;
    if (ordinarySale && hasTool('craft_mold') && pill.craftKind) toolBonus += 0.20;
    if (ordinarySale && hasTool('ember_tray') && (pill.scars || 0) > 0) toolBonus += 0.15;

    const scarBonus = pill.proto === 'crack' && (pill.scars || 0) > 0 ? 0.12 * pill.scars : 0;
    const marketBonus = marketMatched ? (state.market?.bonus || 0) : 0;
    const custBonus = customer ? (customer.bonusRate ?? Math.max(0, (customer.bonusMult || 1) - 1)) : (pill.rackBidBonus || 0);
    const addBonus = toolBonus + scarBonus + marketBonus + custBonus;
    const repMult = repTierInfo(state.rep).mult;

    let total = Math.round(gross * 0.58 * (1 + addBonus) * repMult);
    if (ordinarySale) {
      if (customer.kind === 'milestone' && customer.traitRule && traitMatches(customer.traitRule, pill)) {
        total += customer.traitBonus || 24;
      }
      if (hasTool('medicine_seal') && gross > customer.minValue) {
        total += Math.round((gross - customer.minValue) * 0.58 * 0.18);
      }
      if (hasTool('ash_contract') && (pill.riskPeak || 0) >= 0.45 && gross > customer.minValue) {
        total += Math.round((gross - customer.minValue) * 0.58 * 0.15);
      }
      let totalBonus = 0;
      if (hasTool('cooling_tag')) totalBonus += 0.10;
      if (hasTool('client_contract') && customer.nature && customer.nature === pill.nature) totalBonus += 0.12;
      if (pill.scented && pill.collectedDay < state.day && state.scentSaleDay !== state.day) totalBonus += 0.25;
      total = Math.round(total * (1 + totalBonus));
      if (customer.fixedMinPayout && total < customer.fixedMinPayout) {
        total = customer.fixedMinPayout;
      }
    }
    return Math.max(1, total);
  }

  function triggerGuestBubble(kind) {
    const m = state.customers.find(c => c.kind === 'milestone' && !c.fulfilled);
    if (!m) return;
    const text = kind === 'big' ? m.bubbleGood : kind === 'damage' ? m.bubbleDmg : kind === 'explode' ? m.bubbleExplode : '';
    if (!text) return;
    state.guestBubble = { name: m.name, portrait: m.portrait, text, until: Date.now() + 3400 };
  }

  function startPill(tier = state.selectedTier, useCredit = false) {
    if (state.finished) return false;
    if (state.furnace && !state.furnace.ended) {
      showToast('炉中尚有丹药，请先收丹或炼完本炉');
      return false;
    }
    const primer = getPrimerDef(state.selectedPrimer);
    if (tier === 'heavy' && state.rep <= 2 && !primer.isCraft) {
      showToast('声望过低，药商暂停供应重本灵料');
      return false;
    }
    if (tier === 'free_grass' && state.freeGrassUsedDay === state.day) {
      showToast('今日免费粗草已用完，请买主引或赊账');
      return false;
    }

    let cost = effectivePrimerPrice(primer, tier);
    let creditUsed = false;
    if (useCredit) {
      if (state.rep < 1) {
        showToast('声望不足 1 点，无法赊账');
        return false;
      }
      state.rep = Math.max(0, state.rep - 1);
      if (state.rep === 0) {
        state.finished = true;
        state.finishOutcome = 'lose';
        state.finishReason = '声望归零 · 丹坊结业';
        if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
        saveState();
        render();
        return false;
      }
      state.debtCoins += 35;
      cost = 0;
      creditUsed = true;
    } else {
      if (state.coins < cost) {
        if (!state.tutorial.seenBrokeTip) {
          state.tutorial.seenBrokeTip = true;
          showToast('铜钱不足！可用每日免费粗草或押 1 声望赊账');
        } else {
          showToast(`铜钱不足（需 ${cost} 钱）`);
        }
        render();
        return false;
      }
      state.coins -= cost;
      if (tier === 'heavy') {
        if ((state.heavyDiscountCharges || 0) > 1) {
          state.heavyDiscountCharges--;
          state.heavyDiscount = 25;
        } else {
          state.heavyDiscountCharges = 0;
          state.heavyDiscount = 0;
        }
      } else if (tier === 'regular' && !primer.isCraft) {
        if ((state.regularDiscountCharges || 0) > 1) {
          state.regularDiscountCharges--;
          state.regularDiscount = 15;
        } else {
          state.regularDiscountCharges = 0;
          state.regularDiscount = 0;
        }
      }
    }

    if (tier === 'free_grass') state.freeGrassUsedDay = state.day;

    const carryTurns = Math.min(35, Math.max(0, state.ashTurnCarry || 0));
    state.ashTurnCarry = 0;
    const startTurn = tier === 'heavy' ? Math.min(35, 10 + carryTurns) : Math.max(1, carryTurns);
    const startQuality = qualityAtTurn(startTurn);
    const pouchStacks = hasTool('material_pouch') ? Math.min(5, state.pouchRiskStacks || 0) : 0;
    const talismanStacks = hasTool('stock_talisman') ? Math.min(5, state.talismanPotencyStacks || 0) : 0;
    const contractStacks = hasTool('client_contract') ? Math.min(4, state.clientContractStacks || 0) : 0;
    const marketTagActive = hasTool('market_tag') && (state.marketTagSales || 0) >= 6;
    const primerPotencyMult = (tier === 'free_grass' || !Number.isFinite(primer.potencyMult)) ? 1.0 : primer.potencyMult;
    const talismanMult = talismanStacks > 0 ? Math.pow(1.10, talismanStacks) : 1.0;
    const startFactor = (tier === 'heavy' ? 1.25 : 1.0) * primerPotencyMult * talismanMult;
    const startVal = startTurn > 1
      ? calcBaseValue(startTurn, startQuality, startFactor, tier, primer.proto)
      : Math.round((tier === 'free_grass' ? 14 : 24 * primerPotencyMult) * talismanMult);
    if (state.runMetrics) {
      state.runMetrics.furnaceStarts = (state.runMetrics.furnaceStarts || 0) + 1;
      if (tier === 'heavy' && (state.heavyStartsToday || 0) >= 2) {
        state.runMetrics.heavySurchargeCount = (state.runMetrics.heavySurchargeCount || 0) + 1;
      }
    }
    if (tier === 'heavy') state.heavyStartsToday = (state.heavyStartsToday || 0) + 1;
    const safeBuf = state.nextRiskBuffer || 0;
    state.nextRiskBuffer = 0;
    state.lastTriggeredTools = [];
    heldPrimer = null;

    state.furnace = {
      id: 'P' + (++state.stats.attempts),
      primerId: primer.id,
      name: primer.isCraft ? Crafts.name({ craftKind: primer.craftKind, turn: startTurn }) : `${primer.name.replace('主引', '')}丹`,
      nature: primer.nature,
      appearance: primer.appearance,
      proto: primer.proto,
      tier,
      craftKind: primer.craftKind || null,
      costPaid: cost,
      turn: startTurn,
      quality: startQuality,
      value: startVal,
      valueFactor: startFactor,
      yuanPool: state.ashCarry || 0,
      yuanBonus: 0,
      yuanNode: Math.floor(startTurn / 9),
      yuanHigh: startVal,
      scars: 0,
      riskPeak: 0,
      refineCount: 0,
      successChain: 0,
      damageStreak: 0,
      safeStreak: 0,
      ritualSafe: 0,
      stillDamp: false,
      pendingReverseFire: false,
      safeBuffer: safeBuf,
      pouchStacks,
      talismanStacks,
      contractStacks,
      marketTagActive,
      toolUses: {},
      triggers: [],
      lastOutcome: '',
      ended: false,
      endReason: ''
    };
    state.ashCarry = 0;
    state.lastStart = { primerId: primer.id, tier };
    state.tutorial.p1Loaded = true;
    if (creditUsed) {
      setTransientFeedback('赊得常规主引（卖丹扣还35钱）', 'good');
    } else {
      state.lastFeedback = { text: '', tone: '', until: 0 };
    }
    playTone('start');
    saveState();
    render();
    return true;
  }

  function commitHeldPrimer() {
    if (!heldPrimer) return false;
    state.selectedPrimer = heldPrimer.primerId;
    state.selectedTier = heldPrimer.tier;
    return startPill(heldPrimer.tier, heldPrimer.useCredit);
  }

  let holdRefineActive = false;
  let holdRefineTimer = 0;
  let holdRefineDidAuto = false;
  let isAnticipating = false;
  let lastFreshPinIdx = -1;

  function stopHoldRefine() {
    holdRefineActive = false;
    if (holdRefineTimer) {
      clearTimeout(holdRefineTimer);
      holdRefineTimer = 0;
    }
    if (holdRefineDidAuto) {
      setTimeout(() => { holdRefineDidAuto = false; }, 0);
    }
    const hint = document.getElementById('holdRefineHint');
    if (hint) hint.textContent = '按住可连催 · 遇变即停';
  }

  function currentRefineCooldownMs(pill) {
    if (pill && pill.ritualSafe > 0) return state.upgrades.furnaceSpeed >= 1 ? 180 : 220;
    return state.upgrades.furnaceSpeed >= 1 ? 260 : 380;
  }

  function runHoldRefineTick() {
    holdRefineTimer = 0;
    if (!holdRefineActive) return;
    const pill = state.furnace;
    if (!pill || pill.ended || pill.turn >= 100 || state.finished || modal) {
      stopHoldRefine();
      return;
    }
    const beforeTurn = pill.turn || 1;
    const beforeCharge = state.ritualCharge || 0;
    const beforeScars = pill.scars || 0;
    const beforeSeal = (pill.toolUses && pill.toolUses.seal) || 0;
    const beforePhoenix = (pill.toolUses && pill.toolUses.phoenix) || 0;
    const wasFinal = beforeTurn >= FINAL_TURN_REQ && pillPotency(pill) >= FINAL_POTENCY_REQ;

    holdRefineDidAuto = true;
    const outcome = refineStep();
    const after = state.furnace;
    const hitEvent = !after || after.ended || state.finished || !!modal ||
      outcome === 'damage' ||
      (after.scars || 0) > beforeScars ||
      ((after.toolUses && after.toolUses.seal) || 0) > beforeSeal ||
      ((after.toolUses && after.toolUses.phoenix) || 0) > beforePhoenix ||
      (beforeCharge < 9 && state.ritualCharge >= 9) ||
      Math.floor((after.turn || 1) / 9) > Math.floor(beforeTurn / 9) ||
      (!wasFinal && (after.turn || 1) >= FINAL_TURN_REQ && pillPotency(after) >= FINAL_POTENCY_REQ) ||
      (after.turn || 1) >= 100;

    if (hitEvent || !holdRefineActive) {
      stopHoldRefine();
      return;
    }
    holdRefineTimer = setTimeout(runHoldRefineTick, currentRefineCooldownMs(after));
  }

  function startHoldRefine(event) {
    if (event && event.pointerType === 'mouse' && event.button !== 0) return;
    holdRefineDidAuto = false;
    const pill = state.furnace;
    if (!pill || pill.ended || pill.turn >= 100 || state.finished || modal) return;
    if (pill.safeBuffer > 0 || (state.ritualCharge >= 9 && pill.ritualSafe === 0)) return;
    stopHoldRefine();
    holdRefineActive = true;
    const hint = document.getElementById('holdRefineHint');
    if (hint) hint.textContent = '连催中 · 松手或遇变即停';
    holdRefineTimer = setTimeout(runHoldRefineTick, currentRefineCooldownMs(pill));
  }

  function refineStep(opts = {}) {
    const pill = state.furnace;
    if (!pill || pill.ended || pill.turn >= 100 || state.finished) return '';
    const now = Date.now();
    const cooldown = pill.ritualSafe > 0 ? (state.upgrades.furnaceSpeed >= 1 ? 180 : 220) : (state.upgrades.furnaceSpeed >= 1 ? 260 : 380);
    if (now - lastRefineAt < cooldown) {
      const btn = document.getElementById('btnRefine');
      if (btn) {
        btn.classList.remove('is-cooling');
        void btn.offsetWidth;
        btn.classList.add('is-cooling');
        setTimeout(() => btn.classList.remove('is-cooling'), 140);
      }
      return '';
    }
    lastRefineAt = now;
    refineCooldownMs = cooldown;

    const probs = computeProbs(pill);
    const safeRun = probs.safeRun;
    const rawExplode = probs.risk.explode;
    const preStepValue = pill.value;
    const wager = hasTool('ignite_pearl') && (pill.toolUses.ignite || 0) < 2 && !safeRun &&
      state.ritualCharge >= 9 && pill.turn >= 9 && rawExplode >= 0.3;
    if (wager) pill.toolUses.ignite = (pill.toolUses.ignite || 0) + 1;
    const repairActive = !safeRun && rawExplode > 0 && hasTool('repair') && pill.repairSteps > 0;
    if (repairActive) pill.repairSteps--;
    pill.riskPeak = Math.max(pill.riskPeak || 0, rawExplode);
    pill.refineCount++;
    const preYuanNode = pill.yuanNode || 0;
    const prePotency = pillPotency(pill);
    const preCharge = state.ritualCharge || 0;
    const preTriggersLen = (pill.triggers || []).length;
    const preWasFinal = (pill.turn || 1) >= FINAL_TURN_REQ && prePotency >= FINAL_POTENCY_REQ;
    const activeCustsBefore = state.customers.filter(c => !c.fulfilled && !c.breached);
    const preHadMatched = activeCustsBefore.some(c => matchCustomerForPill(c, pill));
    let stepTurnGain = 0;
    let stepNodeGain = 0;

    const fired = [];
    if (hasTool('ward')) fired.push('ward');
    if (hasTool('hearth_pin') && pill.refineCount <= 5) fired.push('hearth_pin');
    if (hasTool('pulse_ring') && pill.turn < 20) fired.push('pulse_ring');
    if (!safeRun && hasTool('quiet_lamp') && (pill.safeStreak >= 2 || pill.turn >= 3 && pill.turn % 3 === 0)) fired.push('quiet_lamp');
    if (!safeRun && hasTool('slow_plate')) fired.push('slow_plate');
    if (!safeRun && hasTool('scorch_seal') && (pill.scars || 0) > 0) fired.push('scorch_seal');
    if (repairActive) fired.push('repair');

    let ritualJustFilled = false;
    if (!safeRun && pill.tier !== 'free_grass' && state.ritualCharge < 9) {
      state.ritualCharge = Math.min(9, state.ritualCharge + 1);
      if (state.ritualCharge === 9) ritualJustFilled = true;
    }
    if (pill.safeBuffer > 0) pill.safeBuffer--;
    else if (pill.ritualSafe > 0) pill.ritualSafe--;

    const explodeRoll = safeRun ? false : Math.random() < rawExplode;
    const roll = Math.random();
    const w = probs.weights;
    const total = probs.total;
    let outcome = explodeRoll ? 'explode' : roll < w.big / total ? 'big' : roll < (w.big + w.success) / total ? 'success' : roll < (w.big + w.success + w.hold) / total ? 'hold' : 'damage';

    let protectedBy = null;
    if (outcome === 'explode' && probs.protection) {
      protectedBy = probs.protection;
      pill.toolUses[protectedBy.source] = (pill.toolUses[protectedBy.source] || 0) + 1;
      fired.push(protectedBy.source);
      outcome = protectedBy.outcome;
      if (protectedBy.source === 'phoenix') {
        pill.valueFactor *= 0.88;
        pill.triggers.push('返生鼎符挡炸 ×0.88');
      } else {
        pill.triggers.push('镇炉印挡炸转损');
      }
    }
    pill.lastOutcome = outcome;
    if (protectedBy?.source === 'phoenix' && hasTool('reverse_lamp')) {
      pill.yuanPool += Math.round(preStepValue * rawExplode * 0.85);
      fired.push('reverse_lamp');
    }

    if (!safeRun && rawExplode > 0) pill.stillDamp = false;
    let hitstop = '';

    if (outcome === 'big' || outcome === 'success') {
      const isBig = outcome === 'big';
      pill.damageStreak = 0;
      if (isBig && hasTool('lucky')) fired.push('lucky');
      if (!isBig && hasTool('stone')) fired.push('stone');
      let turnGain = isBig ? 2 : 1;
      if (isBig && safeRun) turnGain += 2;
      if (wager) { turnGain += 5; fired.push('ignite_pearl'); }
      if (hasTool('chain')) {
        pill.successChain++;
        if (pill.successChain % 2 === 0) {
          turnGain += 2;
          pill.valueFactor *= 1.06;
          fired.push('chain');
          pill.triggers.push('双仪环 +2转 ×1.06');
        }
      }
      if (pill.pendingReverseFire) {
        turnGain += 2;
        pill.pendingReverseFire = false;
        fired.push('reverse_fire');
        pill.triggers.push('逆火符 +2转');
      }
      pill.turn = Math.min(100, pill.turn + turnGain);
      stepTurnGain = turnGain;
      pill.quality = qualityAtTurn(pill.turn);
      pill.safeStreak++;
      if (isBig) {
        pill.valueFactor *= 1.11;
        hitstop = 'is-hitstop-big';
        if (!opts.silentRender) playTone('big', { turn: pill.turn });
        triggerGuestBubble('big');
      } else {
        if (!opts.silentRender) playTone('step', { turn: pill.turn });
      }
      if (pill.proto === 'fierce') pill.valueFactor *= 1.03;
      if (hasTool('fissure_cone') && pill.riskPeak >= 0.3 && (pill.toolUses.fissure || 0) < 7) {
        pill.valueFactor *= 1.14;
        pill.toolUses.fissure = (pill.toolUses.fissure || 0) + 1;
        fired.push('fissure_cone');
        pill.triggers.push('裂炉锥 ×1.14');
      }
      pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto);
      if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
      setTransientFeedback(
        ritualJustFilled ? '符钉已满 9/9！点火门可燃符' : isBig ? `大成功 · 跃升 ${pill.turn} 转` : `成功 · ${pill.turn} 转`,
        'good'
      );
    } else if (outcome === 'hold') {
      pill.safeStreak++;
      pill.damageStreak = 0;
      if (!hasTool('broken_link')) pill.successChain = 0;
      else if (hasTool('chain')) fired.push('broken_link');
      if (hasTool('still_incense')) {
        pill.stillDamp = true;
        fired.push('still_incense');
        if (Math.random() < 0.55) {
          pill.turn = Math.min(100, pill.turn + 1);
          pill.quality = qualityAtTurn(pill.turn);
          pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto);
          if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
          pill.triggers.push('定息香 +1转·下步×0.50险');
        } else {
          pill.triggers.push('定息香下步 -50%险');
        }
      }
      if (!opts.silentRender) playTone('hold');
      setTransientFeedback(protectedBy ? '返生鼎符护丹 · 火候维持' : '火候维持', '');
    } else if (outcome === 'damage') {
      pill.safeStreak = 0;
      pill.damageStreak = (pill.damageStreak || 0) + 1;
      if (!hasTool('broken_link') || pill.damageStreak >= 2) pill.successChain = 0;
      else if (hasTool('chain')) fired.push('broken_link');
      const crackNoDrop = pill.proto === 'crack';
      const guardCasket = hasTool('guard_casket') && (pill.toolUses.guard_casket || 0) < 2;
      if (guardCasket) {
        pill.toolUses.guard_casket = (pill.toolUses.guard_casket || 0) + 1;
        fired.push('guard_casket');
      }
      if (!crackNoDrop && !guardCasket) pill.turn = Math.max(1, pill.turn - 1);
      pill.quality = qualityAtTurn(pill.turn);
      const retain = guardCasket ? 0.95 : crackNoDrop ? 0.92 : 0.72;
      pill.value = Math.max(8, Math.round(pill.value * retain));
      pill.valueFactor *= retain;
      if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
      if (!protectedBy) {
        pill.scars = Math.min(4, pill.scars + 1);
        if (hasTool('repair')) { pill.repairSteps = 3; fired.push('repair'); }
        if (hasTool('reverse_fire')) {
          pill.pendingReverseFire = true;
          fired.push('reverse_fire');
          if (Math.random() < 0.60) {
            pill.turn = Math.min(100, pill.turn + 1);
            pill.quality = qualityAtTurn(pill.turn);
            pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto);
            if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
            pill.triggers.push('逆火符立刻 +1转');
          }
        }
        if (hasTool('crack_bowl')) { pill.yuanPool += Math.max(6, Math.round(preStepValue * 0.24)); fired.push('crack_bowl'); }
        if (hasTool('scar_ruler')) { pill.yuanPool += Math.max(3 * pill.scars, Math.round(0.15 * pill.scars * preStepValue)); fired.push('scar_ruler'); }
      }
      if (hasTool('reverse_lamp')) {
        pill.yuanPool += Math.round(preStepValue * rawExplode * 0.85);
        fired.push('reverse_lamp');
      }
      if (!opts.silentRender) playTone('damage');
      triggerGuestBubble('damage');
      setTransientFeedback(
        crackNoDrop ? `冰裂添纹(${pill.scars}) · 售价 +12%` : `丹体受损 · ${pill.turn} 转`,
        'bad'
      );
    } else {
      pill.ended = true;
      pill.endReason = 'explode';
      const hasAshBox = hasTool('ash_box');
      const turnInheritRate = 0.20 + (hasAshBox ? 0.20 : 0);
      const turnCarry = Math.min(hasAshBox ? 25 : 35, Math.floor((pill.turn || 1) * turnInheritRate));
      state.ashTurnCarry = Math.max(state.ashTurnCarry || 0, turnCarry);
      if (hasTool('ash_box')) {
        state.ashCarry = Math.max(state.ashCarry || 0, Math.min(15000, Math.round(pillPotency(pill) * 0.45)));
        fired.push('ash_box');
      }
      state.stats.explosions++;
      hitstop = 'is-hitstop-explode';
      if (!opts.silentRender) playTone('explode');
      triggerGuestBubble('explode');
      let refundMsg = '';
      if (hasTool('failed_contract') && pill.costPaid > 0) {
        const back = Math.max(1, Math.round(pill.costPaid * 0.75));
        state.coins += back;
        fired.push('failed_contract');
        refundMsg = `（败炉契返 ${back} 钱）`;
      }
      explodedToday = true;
      setTransientFeedback(`炸炉！本炉丹材化灰${refundMsg}`, 'bad', 2400);
      if (!state.tutorial.seenExplodeTip) {
        state.tutorial.seenExplodeTip = true;
        showToast('首次炸炉！每日有 1 份免费粗草或可赊账再炼');
      }
    }

    if (!pill.ended) {
      if (pill.value > pill.yuanHigh) {
        let yieldRate = rawExplode;
        if (hasTool('pressure_plate')) { yieldRate *= 1.65; fired.push('pressure_plate'); }
        if (hasTool('red_nail') && preStepValue >= 120) { yieldRate *= 1.75; fired.push('red_nail'); }
        if (hasTool('fissure_cone') && preStepValue >= 180) { yieldRate *= 1.55; fired.push('fissure_cone'); }
        if (hasTool('scorch_seal')) yieldRate *= 1 + 0.24 * Math.min(4, pill.scars);
        pill.yuanPool += pill.value * yieldRate;
        pill.yuanHigh = pill.value;
      }
      while (Math.floor(pill.turn / 9) > pill.yuanNode) {
        const ruler = hasTool('risk_ruler') && pill.yuanNode >= 1 &&
          (pill.toolUses.ruler || 0) < 5 && pill.yuanPool >= 400;
        if (ruler) pill.yuanPool *= 0.75;
        let nodeGain = Math.round(pill.yuanPool);
        if (hasTool('steady_talisman')) {
          const floorGain = 30 * (pill.yuanNode + 1) * (pill.yuanNode + 1);
          if (nodeGain < floorGain) {
            nodeGain = floorGain;
            fired.push('steady_talisman');
          }
        }
        pill.yuanBonus += nodeGain;
        stepNodeGain += nodeGain;
        pill.yuanPool = 0;
        pill.yuanNode++;
        if (ruler) {
          pill.toolUses.ruler = (pill.toolUses.ruler || 0) + 1;
          pill.turn = Math.min(100, pill.turn + 4);
          pill.quality = qualityAtTurn(pill.turn);
          pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto);
          if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
          pill.yuanHigh = Math.max(pill.yuanHigh, pill.value);
          fired.push('risk_ruler');
        }
      }
    }

    state.lastTriggeredTools = [...new Set(fired)];

    if (state.tutorial.active && state.tutorial.step === 1 && !pill.ended && pillPotency(pill) >= 60) {
      state.tutorial.p1ReadySell = true;
    }
    if (state.tutorial.active && state.tutorial.step === 2 && !pill.ended && rawExplode > 0.2) {
      state.tutorial.p2WarnedRisk = true;
    }

    if (!opts.silentRender) {
      const nextPotency = pill.ended ? prePotency : pillPotency(pill);
      const nowFinal = !pill.ended && (pill.turn || 1) >= FINAL_TURN_REQ && nextPotency >= FINAL_POTENCY_REQ;
      const nowMatched = !pill.ended && activeCustsBefore.some(c => matchCustomerForPill(c, pill));
      const reachedFinal = !preWasFinal && nowFinal;
      const reachedCustomer = !preHadMatched && nowMatched;
      lastFreshPinIdx = (!pill.ended && (state.ritualCharge || 0) > preCharge) ? (state.ritualCharge - 1) : -1;

      saveState();
      render(hitstop);
      if (pill.ended) checkRepToolMilestone();

      if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onRefine === 'function') {
        if (typeof window.SpotJuice.setSoundEnabled === 'function') {
          window.SpotJuice.setSoundEnabled(!(state && state.soundEnabled === false));
        }
        const stepTriggers = (pill.triggers || []).slice(preTriggersLen);
        const toolEffectTag = (tid, defName) => {
          const matchedLine = stepTriggers.find(line => defName && line.includes(defName));
          if (matchedLine) {
            const cleaned = matchedLine.replace(defName, '').trim();
            if (cleaned) return cleaned;
          }
          if (protectedBy && protectedBy.source === tid) return '护丹';
          if (tid === 'seal' || tid === 'phoenix' || tid === 'guard_casket') return '护丹';
          if (tid === 'pressure_plate' || tid === 'red_nail' || tid === 'crack_bowl' || tid === 'scar_ruler' || tid === 'reverse_lamp') return '+蓄火';
          if (tid === 'steady_talisman') return '保底归元';
          if (tid === 'risk_ruler') return '+4转';
          if (tid === 'lucky' || tid === 'stone') return '吉运';
          if (tid === 'ward' || tid === 'repair') return '稳炉';
          if (tid === 'broken_link') return '续连';
          if (tid === 'ignite_pearl') return '+5转';
          if (tid === 'ash_box') return '留余火';
          if (tid === 'failed_contract') return '返本';
          return '';
        };
        const juiceTools = (state.lastTriggeredTools || []).map(tid => {
          const def = TOOL_DEFS.find(t => t.id === tid);
          const name = def ? def.name : tid;
          return { id: tid, name, icon: toolImagePath(tid), effect: toolEffectTag(tid, name) };
        });
        window.SpotJuice.onRefine({
          outcome,
          turn: pill.turn,
          turnGain: stepTurnGain,
          isBig: outcome === 'big',
          riskExplode: rawExplode,
          protectedBy,
          crossedNode: !pill.ended && (pill.yuanNode || 0) > preYuanNode,
          nodeGain: stepNodeGain,
          ritualJustFilled,
          prevPower: prePotency,
          nextPower: nextPotency,
          reachedMilestone: reachedFinal || reachedCustomer,
          milestoneText: reachedFinal ? '长生仙丹已成！' : reachedCustomer ? '丹成可交客求！' : '',
          triggeredTools: juiceTools
        });
      }

      if (!pill.ended && typeof document !== 'undefined') {
        const pillAnchor = document.getElementById('fsPillAnchor');
        if (pillAnchor) {
          const animCls = outcome === 'big'
            ? 'is-anim-big'
            : outcome === 'success'
              ? 'is-anim-step'
              : outcome === 'damage'
                ? 'is-anim-damage'
                : '';
          if (animCls) pillAnchor.classList.add(animCls);
          if (protectedBy) pillAnchor.classList.add('is-anim-protect');
          if (animCls || protectedBy) {
            setTimeout(() => {
              if (animCls) pillAnchor.classList.remove(animCls);
              if (protectedBy) pillAnchor.classList.remove('is-anim-protect');
            }, 340);
          }
        }
      }

      if (!pill.ended) {
        const btn = document.getElementById('btnRefine');
        if (btn) {
          btn.style.setProperty('--cd-ms', `${cooldown}ms`);
          btn.classList.add('is-cooling-sweep');
          setTimeout(() => btn.classList.remove('is-cooling-sweep'), cooldown);
        }
      }
    }
    return outcome;
  }

  function runSafeStepsBatch(kind) {
    const pill = state.furnace;
    if (!pill || pill.ended || state.finished) return 0;
    const wasFinal = pill.turn >= FINAL_TURN_REQ && pillPotency(pill) >= FINAL_POTENCY_REQ;
    const startTurn = pill.turn;
    let steps = 0;
    let bigCount = 0;
    const batchToolIds = new Set();
    while (state.furnace && !state.furnace.ended && state.furnace.turn < 100 && !state.finished) {
      const activeCount = kind === 'buffer' ? state.furnace.safeBuffer : state.furnace.ritualSafe;
      if (!(activeCount > 0)) break;
      lastRefineAt = -1e12;
      const out = refineStep({ silentRender: true });
      if (!out) break;
      steps++;
      if (out === 'big') bigCount++;
      (state.lastTriggeredTools || []).forEach(tid => batchToolIds.add(tid));
      if (!wasFinal && state.furnace && !state.furnace.ended && state.furnace.turn >= FINAL_TURN_REQ && pillPotency(state.furnace) >= FINAL_POTENCY_REQ) break;
    }
    const endTurn = state.furnace ? state.furnace.turn : startTurn;
    const gained = Math.max(0, endTurn - startTurn);
    const label = kind === 'buffer' ? '安全步连催' : '敕火连打';
    setTransientFeedback(
      `${label} ${steps} 步 · +${gained}转${bigCount ? `（大成×${bigCount}）` : ''} · 当前 ${endTurn} 转`,
      'good'
    );
    saveState();
    render('is-hitstop-big');
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onBatchRefine === 'function') {
      if (typeof window.SpotJuice.setSoundEnabled === 'function') {
        window.SpotJuice.setSoundEnabled(!(state && state.soundEnabled === false));
      }
      const juiceTools = [...batchToolIds].map(tid => {
        const def = TOOL_DEFS.find(t => t.id === tid);
        return { id: tid, name: def ? def.name : tid, icon: toolImagePath(tid) };
      });
      window.SpotJuice.onBatchRefine({
        label,
        steps,
        gained,
        bigCount,
        endTurn,
        triggeredTools: juiceTools
      });
    } else {
      playTone('big');
    }
    if (state.furnace?.ended) checkRepToolMilestone();
    return steps;
  }

  function activateRush() {
    const pill = state.furnace;
    if (state.finished || !pill || pill.ended || pill.ritualSafe > 0 || state.ritualCharge < 9) return false;
    state.ritualCharge = 0;
    pill.ritualSafe = state.upgrades.furnaceSpeed >= 1 ? 7 : 5;
    if (state.tutorial.active) state.tutorial.p3Rushed = true;
    runSafeStepsBatch('rush');
    return true;
  }

  function activateSafeBuffer() {
    const pill = state.furnace;
    if (state.finished || !pill || pill.ended || !(pill.safeBuffer > 0)) return false;
    runSafeStepsBatch('buffer');
    return true;
  }

  function finalizePillForSale(pill) {
    if (hasTool('breath_pearl') && pill.yuanPool > 0) {
      pill.value += Math.min(600, Math.max(10, Math.round(pill.yuanPool * 0.4)));
      pill.yuanPool = 0;
    }
    if (hasTool('pattern_tray') && pill.scars > 0) {
      state.nextRiskBuffer = 3;
    }
    pill.ended = true;
    pill.endReason = 'collected';
    pill.grossValue = Math.round(pill.value + (pill.yuanBonus || 0));
    pill.collectedDay = state.day;
    pill.scented = hasTool('consign_plate');
    pill.rackBidMult = 1;
  }

  // V220 场景交互：点收丹后合盖入药匣（展架），于成品栏内直接交单/售出，不弹全屏抉择框
  function collectPill() {
    const pill = state.furnace;
    if (!pill || pill.ended) return;
    if (pill.tier === 'heavy' && (pill.refineCount || 0) === 0) {
      setTransientFeedback('重料至少催炼 1 次方可收丹', 'warn');
      render();
      return;
    }
    const fromEl = typeof document !== 'undefined' ? document.getElementById('fsPillAnchor') : null;
    const fromRect = fromEl && typeof fromEl.getBoundingClientRect === 'function' ? fromEl.getBoundingClientRect() : null;
    finalizePillForSale(pill);
    state.furnace = null;
    state.rack.push(pill);
    selectedRackIndex = state.rack.length - 1;
    setTransientFeedback('已收丹入匣', 'good');
    stockTab = 'products';
    saveState();
    render();
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onCollect === 'function') {
      window.SpotJuice.onCollect({ fromRect });
    }
    playTone('collect');
    checkRepToolMilestone();
  }

  function quickSellBest(cid) {
    const pill = state.furnace;
    if (!pill || pill.ended || state.finished) return;
    collectPill();
  }

  function matchCustomerForPill(cust, pill) {
    if (cust.fulfilled || cust.breached) return false;
    if (cust.kind === 'notice') return false;
    if (cust.kind === 'final') return pill.turn >= FINAL_TURN_REQ && pillPotency(pill) >= FINAL_POTENCY_REQ;
    if (cust.kind === 'treasure') return !(state.furnace && !state.furnace.ended) && (pill.turn || 1) >= cust.minTurn;
    if (cust.kind === 'milestone') {
      if (cust.nature && pill.nature !== cust.nature) return false;
      return (pill.turn || 1) >= (cust.minTurn || 1);
    }
    if (cust.nature && pill.nature !== cust.nature) return false;
    if ((pill.turn || 1) < (cust.minTurn || 1)) return false;
    return pillPotency(pill) >= (cust.minValue || 0);
  }

  function settleSaleCoins(rawCoins, label) {
    let earned = rawCoins;
    if (state.debtCoins > 0) {
      const repaid = Math.min(earned, state.debtCoins);
      state.debtCoins -= repaid;
      earned -= repaid;
    }
    state.coins += earned;
    state.stats.sold++;
    state.todaySummary.sold = (state.todaySummary.sold || 0) + 1;
    state.todaySummary.earned = (state.todaySummary.earned || 0) + earned;
    showToast(`${label} +${earned} 钱`);
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onSell === 'function') {
      if (typeof window.SpotJuice.setSoundEnabled === 'function') {
        window.SpotJuice.setSoundEnabled(!(state && state.soundEnabled === false));
      }
      window.SpotJuice.onSell({ earned, label });
    } else {
      playTone('sell');
    }
  }

  function recordChronicle(title, text) {
    state.chronicles.unshift({ day: state.day, title, text });
    if (state.chronicles.length > 24) state.chronicles.length = 24;
  }

  function clearRemovedPillSelection(fromRackIndex) {
    if (fromRackIndex === -2) {
      state.pendingPill = null;
      selectedRackIndex = state.rack.length ? 0 : -1;
    } else if (fromRackIndex >= 0) {
      state.rack.splice(fromRackIndex, 1);
      selectedRackIndex = state.pendingPill ? -2 : (state.rack.length ? Math.min(fromRackIndex, state.rack.length - 1) : -1);
    } else {
      state.furnace = null;
    }
    if (stockTab === 'products' && !state.pendingPill && state.rack.length === 0) {
      stockTab = 'materials';
    }
  }

  function sellPillToCustomer(pill, custId, fromRackIndex = -1) {
    const cust = state.customers.find(c => c.cid === custId);
    if (!cust || !matchCustomerForPill(cust, pill) || fromRackIndex < 0 || state.rack[fromRackIndex] !== pill) return;
    cust.fulfilled = true;

    clearRemovedPillSelection(fromRackIndex);

    if (cust.kind === 'final') {
      state.finished = true;
      state.finishOutcome = 'win';
      if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
      saveState();
      closeModal();
      render();
      return;
    }
    if (cust.kind === 'treasure') {
      state.rep = Math.min(10, state.rep + 1);
      closeModal();
      openToolPickModal(`以丹易宝 · ${cust.name}`, '择取一件秘藏法器入驻丹炉（永久叠加）');
      return;
    }

    const price = pillMarketQuote(pill, cust);
    if (pill.scented && pill.collectedDay < state.day) state.scentSaleDay = state.day;
    if (hasTool('material_pouch')) {
      if (state.materialDiscountDay !== state.day) {
        state.materialDiscountDay = state.day;
        state.materialDiscountCount = 0;
      }
      if ((state.materialDiscountCount || 0) < 2) {
        state.regularDiscountCharges = Math.min(2, (state.regularDiscountCharges || 0) + 1);
        state.regularDiscount = 15;
        state.materialDiscountCount++;
      }
      state.pouchRiskStacks = Math.min(5, (state.pouchRiskStacks || 0) + 1);
    }
    if (hasTool('stock_talisman')) {
      if (state.heavyDiscountDay !== state.day) {
        state.heavyDiscountDay = state.day;
        state.heavyDiscountCount = 0;
      }
      if ((state.heavyDiscountCount || 0) < 2) {
        state.heavyDiscountCharges = Math.min(2, (state.heavyDiscountCharges || 0) + 1);
        state.heavyDiscount = 25;
        state.heavyDiscountCount++;
      }
      state.talismanPotencyStacks = Math.min(5, (state.talismanPotencyStacks || 0) + 1);
    }
    if (hasTool('market_tag')) {
      state.marketTagSales = Math.min(6, (state.marketTagSales || 0) + 1);
    }
    if (hasTool('client_contract') && cust.nature && cust.nature === pill.nature) {
      state.clientContractStacks = Math.min(4, (state.clientContractStacks || 0) + 1);
    }
    const repGain = cust.kind === 'milestone' || cust.kind === 'rich' || (pill.turn || 1) >= 10 ? 1 : 0;
    if (repGain > 0) state.rep = Math.min(10, state.rep + repGain);
    settleSaleCoins(price, `售予 ${cust.name}`);


    if (state.tutorial.active) {
      if (state.tutorial.step === 1) {
        state.tutorial.step = 2;
        state.selectedPrimer = 'frost_ice';
      } else if (state.tutorial.step === 2) {
        state.tutorial.step = 3;
      } else if (state.tutorial.step === 3 && state.stats.sold >= 3) {
        state.tutorial.step = 4;
        ensureTutorialTreasureGuest();
      }
    }

    saveState();
    closeModal();
    if (!checkRepToolMilestone()) render();
  }

  // 界面已无「散卖 / 截胡」按钮，这两个函数只留给沙盒测试桥接调用。
  function interceptHighSell(pill, fromRackIndex = -1) {
    const activeMilestone = state.customers.find(c => c.kind === 'milestone' && !c.fulfilled && !c.breached);
    const breachesMilestone = !!(activeMilestone && matchCustomerForPill(activeMilestone, pill));
    const repPenalty = breachesMilestone ? 2 : 1;
    const price = Math.round(pillMarketQuote(pill, null) * (breachesMilestone ? 1.55 : 1.45));
    clearRemovedPillSelection(fromRackIndex);
    state.rep = Math.max(0, state.rep - repPenalty);
    if (breachesMilestone) {
      activeMilestone.breached = true;
      recordChronicle(`第 ${state.day} 日 · 截胡退单（${activeMilestone.name}）`, activeMilestone.journalSkipped);
    }
    settleSaleCoins(price, `豪客截胡（声望 -${repPenalty}）`);
    saveState();
    closeModal();
    render();
  }

  function sellFreePill(pill, fromRackIndex) {
    const directPrice = pillMarketQuote(pill, null);
    clearRemovedPillSelection(fromRackIndex);
    settleSaleCoins(directPrice, '散卖成丹');
    if (state.tutorial.active && state.tutorial.step === 1) {
      state.tutorial.step = 2;
      state.selectedPrimer = 'frost_ice';
    }
    saveState();
    closeModal();
    if (!checkRepToolMilestone()) render();
  }

  function ensureTutorialTreasureGuest() {
    if (state.tutorial.treasureSpawned) return;
    state.tutorial.treasureSpawned = true;
    if (!state.customers.some(c => c.kind === 'treasure' && !c.fulfilled)) {
      const g = TREASURE_GUESTS[0];
      state.customers.push({
        cid: `treasure-tut-${state.day}`,
        name: g.name,
        portrait: g.portrait,
        noteStyle: g.note,
        kind: 'treasure',
        tag: '易宝奇客 · 4转+换法器',
        nature: null,
        minValue: 0,
        minTurn: 4,
        bonusMult: 1,
        fulfilled: false
      });
      showToast(`易宝奇客 ${g.name} 到访前堂（4转+可换法器）`);
    }
  }

  function checkRepToolMilestone() {
    if (state.furnace && !state.furnace.ended) return false;
    for (const threshold of [6, 8, 10]) {
      if (state.rep >= threshold && !state.repRewardsClaimed.includes(threshold)) {
        state.repRewardsClaimed.push(threshold);
        openToolPickModal(`声望达 ${threshold} · 坊间赠宝`, '口碑远播，择取一件传世法器驻炉');
        return true;
      }
    }
    return false;
  }

  function isAdRewarded(res) {
    if (res === true) return true;
    if (!res || typeof res !== 'object') return false;
    return Boolean(res.rewarded || res.ok || res.completed || res.success);
  }

  function requestRewardedAd(placement, onResult) {
    let settled = false;
    const finish = rewarded => {
      if (settled) return;
      settled = true;
      onResult(Boolean(rewarded));
    };
    const bridge = window.AlchemyAdBridge;
    if (!bridge || typeof bridge.showRewardedAd !== 'function') {
      finish(true);
      return Promise.resolve({ rewarded: true, mock: true });
    }
    try {
      const ret = bridge.showRewardedAd(placement, result => finish(isAdRewarded(result)));
      if (ret && typeof ret.then === 'function') {
        return ret.then(
          result => {
            const ok = isAdRewarded(result);
            finish(ok);
            return result;
          },
          () => {
            finish(false);
            return { rewarded: false };
          }
        );
      }
      if (ret !== undefined) finish(isAdRewarded(ret));
      return Promise.resolve(ret);
    } catch (_) {
      finish(false);
      return Promise.resolve({ rewarded: false });
    }
  }

  function claimDay1AdTool() {
    if (state.finished || state.day !== 1 || state.day1AdToolClaimed || state.pendingReward || adClaimPending) {
      return false;
    }
    adClaimPending = true;
    return requestRewardedAd('day1_starter_tool', rewarded => {
      adClaimPending = false;
      if (!rewarded) {
        showToast('广告未完整观看，未能领取初始法器');
        render();
        return;
      }
      if (state.finished || state.day !== 1 || state.day1AdToolClaimed || state.pendingReward) return;
      state.day1AdToolClaimed = true;
      openToolPickModal('首日观礼 · 免费初始法器', '观礼获赠，从三件法器中择一常驻丹炉');
      render();
    });
  }

  function openToolPickModal(title, subtitle) {
    clearToast();
    const unowned = TOOL_DEFS.filter(t => !state.equipped.includes(t.id));
    const pool = unowned.length >= 3 ? unowned : TOOL_DEFS;
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    shuffled.length = Math.min(3, shuffled.length);
    modal = { type: 'tool-pick', title, subtitle, picks: shuffled, pendingReplaceTool: null };
    state.pendingReward = { title, subtitle, picks: shuffled.map(t => t.id) };
    saveState();
    renderModal();
  }

  function finishToolReward() {
    state.pendingReward = null;
    closeModal();
    saveState();
    if (!checkRepToolMilestone()) render();
  }

  function pickTool(toolId) {
    if (state.equipped.includes(toolId)) {
      showToast('已持有同款法器，改赠 60 铜钱');
      state.coins += 60;
      finishToolReward();
      return;
    }
    if (state.equipped.length < state.slots) {
      state.equipped.push(toolId);
      if (state.runMetrics) {
        state.runMetrics.draftPicks = Array.isArray(state.runMetrics.draftPicks) ? state.runMetrics.draftPicks : [];
        state.runMetrics.draftPicks.push(toolId);
      }
      const def = TOOL_DEFS.find(t => t.id === toolId);
      showToast(`已安驻法器：${def?.name || toolId}`);
      finishToolReward();
      return;
    }
    modal.pendingReplaceTool = toolId;
    renderModal();
  }

  function replaceToolSlot(replaceIdx, newToolId) {
    state.equipped.splice(replaceIdx, 1, newToolId);
    if (state.runMetrics) {
      state.runMetrics.draftPicks = Array.isArray(state.runMetrics.draftPicks) ? state.runMetrics.draftPicks : [];
      state.runMetrics.draftPicks.push(newToolId);
    }
    const def = TOOL_DEFS.find(t => t.id === newToolId);
    showToast(`法器已更替为：${def?.name || newToolId}`);
    finishToolReward();
  }

  function pickDailyRumorNote(settledDay) {
    const m = state.customers.find(c => c.kind === 'milestone');
    if (m) {
      if (!m.fulfilled && !m.breached) recordChronicle(`第 ${settledDay} 日 · ${m.name}`, m.journalFailed);
      return {
        title: m.name,
        text: m.fulfilled ? m.journalDone : m.breached ? m.journalSkipped : m.journalFailed
      };
    }
    const notes = Object.values(Catalog?.specialNotes || {});
    if (notes.length > 0) {
      const n = notes[settledDay % notes.length];
      const entry = { day: settledDay, title: `${n.author}`, text: n.journalDone || n.completed || n.letter };
      recordChronicle(entry.title, entry.text);
      return entry;
    }
    if (explodedToday) return { title: '坊间杂记', text: `第 ${settledDay} 日丹材曾化灰，炉火重整后再开新炉。` };
    return { title: '坊间杂记', text: `第 ${settledDay} 日安稳打烊，炉火余温犹存。` };
  }

  function endDay(forceSettle = false) {
    if (state.finished) return;
    if (state.furnace && !state.furnace.ended) {
      showToast('炉中尚有未收丹药，请先收丹');
      return;
    }
    if (state.pendingPill) {
      showToast('成品栏仍有待处置丹药，请先售出');
      return;
    }
    const rent = nextRentInfo(state.day);
    if (!forceSettle && state.day !== 21 && state.day === rent.targetDay && state.coins < rent.amount && state.rack.length > 0) {
      clearToast();
      modal = { type: 'rent-emergency', rent, gap: rent.amount - state.coins };
      renderModal();
      return;
    }

    if (!forceSettle) {
      const activeSpecial = state.customers.find(c => !c.fulfilled && !c.breached && (c.kind === 'milestone' || c.kind === 'treasure'));
      const deliverableOnRack = state.rack.some(item => state.customers.some(c => matchCustomerForPill(c, item)));
      const hints = [];
      if (activeSpecial) hints.push(`前堂尚有 ${activeSpecial.name}（${activeSpecial.kind === 'milestone' ? '大考' : '易宝'}）未接待`);
      if (deliverableOnRack) hints.push('收纳匣中尚有可直交客求的成品');
      if ((state.todaySummary?.sold || 0) === 0 && hints.length === 0) hints.push('今日尚未成交一单');
      if (hints.length > 0) {
        clearToast();
        modal = { type: 'confirm-end-day', hints };
        renderModal();
        return;
      }
    }

    const settledDay = state.day;
    if (settledDay === 18 && state.runMetrics && state.runMetrics.day18Coins === null) {
      state.runMetrics.day18Coins = state.coins;
    }
    let rentNotice = '';
    let rentTone = 'good';
    if (state.day === 21) {
      state.finished = true;
      state.finishOutcome = 'lose';
      state.finishReason = '未交付长生仙丹';
      if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
      saveState();
      render();
      return;
    }
    if (state.day === rent.targetDay) {
      if (state.coins >= rent.amount) {
        state.coins -= rent.amount;
        rentNotice = `第 ${state.day} 天考核租钱已缴清（-${rent.amount} 钱）`;
        if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onRentPaid === 'function') {
          window.SpotJuice.onRentPaid(rent.amount);
        }
      } else {
        state.misses++;
        rentTone = 'bad';
        rentNotice = `第 ${state.day} 天考核欠租（累计失考 ${state.misses}/3）`;
        if (state.misses >= 3) {
          state.finished = true;
          state.finishOutcome = 'lose';
          if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
          saveState();
          render();
          return;
        }
      }
      if (state.day === 21 && !state.endless && !state.finished) {
        state.finished = true;
        state.finishOutcome = 'win';
        saveState();
        render();
        return;
      }
    }

    const rumor = pickDailyRumorNote(settledDay);
    const daySold = state.todaySummary?.sold || 0;
    const dayEarned = state.todaySummary?.earned || 0;

    state.day++;
    state.heavyStartsToday = 0;
    explodedToday = false;
    setTransientFeedback('');
    state.todaySummary = { earned: 0, sold: 0 };
    selectedGuestId = null;

    const bidCount = 0;

    state.market = createDailyMarket(state.day, false);
    state.customers = createDailyCustomers(state.day, state.rep, state.market, state.upgrades.plaque, false);
    let imperialNotice = '';
    if (state.day === 18) {
      imperialNotice = `第21天最后一位顾客收取长生仙丹，须同一枚丹药达到${FINAL_TURN_REQ}转及药力${FINAL_POTENCY_REQ}。`;
      recordChronicle('宫廷传讯', imperialNotice);
    } else if (state.day >= 3 && state.day < 18 && !state.imperialRumorSeen && Math.random() < (state.day - 2) * 0.025) {
      state.imperialRumorSeen = true;
      imperialNotice = '皇帝正在收集长生的仙丹。炼制的轮转，丹药的药力都有很高的要求，你可得注意些。';
      recordChronicle('坊间传闻', imperialNotice);
    }
    if (imperialNotice) {
      state.customers.unshift({
        cid: `imperial-notice-${state.day}`, name: state.day === 18 ? '宫廷传讯人' : '过路客',
        portrait: 'assets/warm-cinnabar/gao-quan.webp', noteStyle: 'guard', kind: 'notice',
        tag: state.day === 18 ? '宫廷传讯' : '坊间传闻', intro: imperialNotice, fulfilled: false
      });
    }
    if (state.day === 12) {
      state.imperialPrepSeen = true;
      const prepNotice = `第21天终考须交长生仙丹（同丹达到${FINAL_TURN_REQ}转且药力${FINAL_POTENCY_REQ}），接下来9天可趁早扩法器槽、集齐核心法器并备重料冲长炉。`;
      recordChronicle('丹会风声', prepNotice);
      imperialNotice = imperialNotice ? `${imperialNotice} ${prepNotice}` : prepNotice;
      state.customers.unshift({
        cid: 'imperial-prep-12', name: '丹会执事',
        portrait: 'assets/warm-cinnabar/gao-quan.webp', noteStyle: 'guard', kind: 'notice',
        tag: '丹会风声', intro: prepNotice, fulfilled: false
      });
    }
    if (state.tutorial.active) {
      if (state.tutorial.step < 4) {
        state.tutorial.step = 4;
        ensureTutorialTreasureGuest();
      } else if (state.day >= 3) {
        state.tutorial.active = false;
      }
    }

    state.lastDaySummary = {
      day: settledDay,
      sold: daySold,
      earned: dayEarned,
      rentNotice,
      rentTone,
      bidCount,
      rumor,
      imperialNotice
    };
    state.lastFeedback = { text: '', tone: '', until: 0 };
    saveState();
    clearToast();
    modal = { type: 'settlement', summary: state.lastDaySummary };
    render();
    renderModal();
  }

  function buyUpgrade(kind) {
    if (kind === 'slot') {
      if (state.slots >= 6) return;
      const cost = SLOT_EXPANSION_COSTS[state.slots];
      if (state.coins < cost) return;
      state.coins -= cost;
      state.slots++;
      showToast(`法器槽位扩至 ${state.slots} 格`);
    } else if (kind === 'speed') {
      if (state.upgrades.furnaceSpeed >= 1 || state.coins < 260) return;
      state.coins -= 260;
      state.upgrades.furnaceSpeed = 1;
      showToast('已升阶「极速丹炉」：催炼 0.26s · 真火延至 7 步');
    } else if (kind === 'plaque') {
      if (state.upgrades.plaque >= 2) return;
      const cost = state.upgrades.plaque === 0 ? 220 : 520;
      if (state.coins < cost) return;
      state.coins -= cost;
      state.upgrades.plaque++;
      showToast(state.upgrades.plaque === 1 ? '门面升阶：每日客流增至 4 客' : '金字招牌：豪客更常到访');
    } else if (kind === 'channel') {
      if (state.upgrades.channel >= 3) return;
      const cost = [160, 320, 480][state.upgrades.channel];
      if (state.coins < cost) return;
      state.coins -= cost;
      state.upgrades.channel++;
      const msg = [
        '',
        '药引货源 1 阶：解锁全部 8 类丹药主引！',
        '药引货源 2 阶：解锁 6 类自购造物器胚！',
        '药引货源 3 阶：全品类进料永久 8 折！'
      ][state.upgrades.channel];
      showToast(msg);
    }
    saveState();
    render();
    renderModal();
  }

  function closeModal() {
    modal = null;
    const bd = document.getElementById('fsModalBackdrop');
    if (bd) bd.hidden = true;
  }

  function openUpgrades() {
    clearToast();
    modal = { type: 'upgrades' };
    renderModal();
  }

  function openDemandsModal() {
    clearToast();
    modal = { type: 'demands' };
    renderModal();
  }

  function clearToast() {
    clearTimeout(toastTimer);
    const el = document.getElementById('fsToast');
    if (el) el.hidden = true;
  }

  function showToast(text) {
    const el = document.getElementById('fsToast');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 1800);
  }

  function toolImagePath(id) {
    if (id === 'material_pouch') return 'assets/warm-cinnabar/props/tool-surplus-pouch.webp';
    if (id === 'consign_plate') return 'assets/warm-cinnabar/props/tool-consignment-plaque.webp';
    return `assets/warm-cinnabar/props/tool-${id}.webp`;
  }

  function noteImagePath(noteStyle) {
    return `assets/warm-cinnabar/props/note-${noteStyle || 'merchant'}.webp`;
  }

  function pillSpriteSource(pill) {
    if (pill?.craftKind) return `assets/warm-cinnabar/growth/craft-${pill.craftKind}.webp`;
    const app = pill?.appearance || PillPalette?.resolve?.(pill?.nature, pill?.appearance) || 'plain';
    return `assets/warm-cinnabar/growth/pill-${app}.webp`;
  }

  function drawPillSprite(canvas, pill) {
    if (!canvas || !pill) return;
    const ctx = canvas.getContext('2d');
    const S = canvas.width;
    ctx.clearRect(0, 0, S, S);
    const src = pillSpriteSource(pill);
    const frame = frameIndexForTurn(pill.turn || 1);
    const img = loadedImages.get(src);

    if (!img) {
      ctx.fillStyle = pill.nature === 'cool' ? '#587471' : pill.nature === 'warm' ? '#a64d36' : '#8d7253';
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3b271c';
      ctx.lineWidth = 3;
      ctx.stroke();
      if (!loadingImages.has(src)) {
        loadingImages.add(src);
        const im = new Image();
        im.onload = () => {
          loadedImages.set(src, im);
          loadingImages.delete(src);
          hydrateAllCanvases();
        };
        im.src = src;
      }
      if (pill.craftKind) preloadCraftFrames();
      return;
    }

    if (pill.craftKind) {
      const rects = craftFrames?.[pill.craftKind];
      if (rects && rects[frame]) {
        const [sx, sy, sw, sh] = rects[frame];
        const scale = Math.min((S * 0.88) / sw, (S * 0.88) / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        ctx.drawImage(img, sx, sy, sw, sh, (S - dw) / 2, (S - dh) / 2, dw, dh);
      } else {
        const col = frame % 4;
        const row = Math.floor(frame / 4);
        const cw = img.naturalWidth / 4;
        const ch = img.naturalHeight / 3;
        ctx.drawImage(img, col * cw, row * ch, cw, ch, 0, 0, S, S);
        preloadCraftFrames();
      }
    } else {
      const cols = Math.max(1, Math.round(img.naturalWidth / Math.max(1, img.naturalHeight)) || 11);
      const fw = img.naturalWidth / cols;
      const fh = img.naturalHeight;
      const idx = Math.min(cols - 1, frame);
      ctx.drawImage(img, idx * fw, 0, fw, fh, 0, 0, S, S);
    }

    if ((pill.scars || 0) > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.strokeStyle = '#4b2a1c';
      ctx.lineWidth = Math.max(2, S / 52);
      const cracks = [
        [[0.35, 0.26], [0.42, 0.38], [0.39, 0.47], [0.46, 0.56]],
        [[0.64, 0.29], [0.58, 0.40], [0.62, 0.50], [0.54, 0.62]],
        [[0.30, 0.50], [0.40, 0.55], [0.44, 0.66]],
        [[0.60, 0.58], [0.67, 0.67], [0.58, 0.74]]
      ];
      for (let i = 0; i < pill.scars && i < cracks.length; i++) {
        ctx.beginPath();
        cracks[i].forEach(([px, py], idx) => idx ? ctx.lineTo(px * S, py * S) : ctx.moveTo(px * S, py * S));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function hydrateAllCanvases() {
    document.querySelectorAll('canvas[data-pill-canvas]').forEach(cv => {
      const idx = cv.dataset.pillCanvas;
      const p = idx === 'furnace' ? state.furnace : idx === 'pending' ? state.pendingPill : state.rack[Number(idx)];
      if (p) drawPillSprite(cv, p);
    });
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // 使用 V220 投影坐标精确锚定炼丹房全景与炉前近景中的物件、火门、丹体、9 符钉弧与判断卡
  function positionSceneAnchors() {
    const stage = document.getElementById('fsSceneStage');
    if (!stage) return;
    const mode = state.view === 'furnace' ? 'furnace' : 'room';
    const mobile = window.innerWidth <= 650;
    const key = `${mode}-${mobile ? 'mobile' : 'desktop'}`;
    const proj = SCENE_PROJ[key];
    const bg = stage.querySelector(mobile ? '.fs-stage-bg.is-mobile' : '.fs-stage-bg.is-desktop');
    if (!proj || !bg) return;

    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (W < 10 || H < 10) return;

    const iw = bg.naturalWidth || (mobile ? 390 : 1254);
    const ih = bg.naturalHeight || (mobile ? 900 : 1254);
    const scale = Math.max(W / iw, H / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const offX = (W - drawW) * proj.ox;
    const offY = (H - drawH) * proj.oy;

    stage.querySelectorAll('.fs-stage-bg, .fs-stage-front').forEach(el => {
      el.style.objectPosition = `${proj.ox * 100}% ${proj.oy * 100}%`;
    });

    const rectPx = r => ({
      x: offX + r.x * drawW,
      y: offY + r.y * drawH,
      w: r.w * drawW,
      h: r.h * drawH
    });
    const ptPx = p => ({
      x: offX + p.x * drawW,
      y: offY + p.y * drawH
    });

    const mouth = rectPx(proj.mouth);
    const fire = rectPx(proj.fire);
    const pillPt = ptPx(proj.pill);

    // 火焰光效锚定在火门中心
    const glowEl = document.getElementById('fsLivingFire');
    if (glowEl) {
      const fx = Math.round(fire.x + fire.w / 2);
      const fy = Math.round(fire.y + fire.h * 0.55);
      const gw = Math.round(Math.max(fire.w * 1.45, mobile ? 76 : 140));
      glowEl.style.left = `${fx}px`;
      glowEl.style.top = `${fy}px`;
      glowEl.style.width = `${gw}px`;
      glowEl.style.height = `${gw}px`;
    }

    // 炉内丹体与前景遮挡圆窗（pill 处于开盖状态时显示）
    const pillEl = document.getElementById('fsPillAnchor');
    const frontEl = stage.querySelector(mobile ? '.fs-stage-front.is-mobile' : '.fs-stage-front.is-desktop');
    const turn = state.furnace?.turn || 1;
    const turnScale = 1 + Math.min(1, Math.max(0, turn - 1) / 99) * 0.28;
    const baseDia = proj.pillDia * drawW;
    const diameter = Math.round(clamp(baseDia * (state.furnace?.craftKind ? (mode === 'furnace' ? 2.2 : 1.4) : turnScale), mobile ? 26 : 36, mobile ? 72 : 112));
    const px = Math.round(pillPt.x);
    const py = Math.round(pillPt.y);

    if (pillEl) {
      pillEl.style.left = `${px}px`;
      pillEl.style.top = `${py}px`;
      const bed = pillEl.querySelector('.fs-pill-bed');
      const cv = pillEl.querySelector('.fs-pill-canvas');
      if (bed) {
        bed.style.width = `${diameter}px`;
        bed.style.height = `${diameter}px`;
      }
      if (cv) {
        cv.style.width = `${diameter}px`;
        cv.style.height = `${diameter}px`;
      }
    }
    if (frontEl) {
      frontEl.style.clipPath = `circle(${Math.round(diameter * 0.58 + 6)}px at ${px}px ${py}px)`;
    }

    if (mode === 'room') {
      const enterBtn = document.getElementById('btnEnterFurnace');
      if (enterBtn) {
        const cx = clamp(Math.round(mouth.x + mouth.w / 2), 68, W - 68);
        const cy = mobile
          ? clamp(Math.round(fire.y - 44), 34, H - 30)
          : clamp(Math.round(fire.y - Math.max(18, (fire.y - (mouth.y + mouth.h)) * 0.35)), 34, H - 30);
        enterBtn.style.left = `${cx}px`;
        enterBtn.style.top = `${cy}px`;
      }
      const doorBtn = document.getElementById('btnRoomCounter');
      if (doorBtn) {
        const dRect = rectPx(proj.door);
        const dx = mobile
          ? clamp(Math.round(dRect.x + dRect.w / 2), 40, W - 36)
          : clamp(Math.round(dRect.x + dRect.w / 2), 54, W - 54);
        const dy = clamp(Math.round(dRect.y + dRect.h * 0.72), 34, H - 30);
        doorBtn.style.left = `${dx}px`;
        doorBtn.style.top = `${dy}px`;
      }
      const casketBtn = document.getElementById('btnRoomCasket');
      if (casketBtn) {
        const cPt = ptPx(proj.casket);
        casketBtn.style.left = `${clamp(Math.round(cPt.x), 54, W - 54)}px`;
        casketBtn.style.top = `${clamp(Math.round(cPt.y), 34, H - 28)}px`;
      }
      stage.querySelectorAll('[data-room-tool-slot]').forEach(btn => {
        const idx = Number(btn.dataset.roomToolSlot);
        const tp = proj.tools[idx];
        if (!tp) return;
        const p = ptPx(tp);
        const size = Math.round(clamp((mobile ? 27 / 900 : 39 / 1254) * drawH, 28, 46));
        btn.style.left = `${clamp(Math.round(p.x), 24, W - 24)}px`;
        btn.style.top = `${clamp(Math.round(p.y - size * 0.45), 24, H - 24)}px`;
        btn.style.width = `${Math.max(44, size + 8)}px`;
        btn.style.height = `${Math.max(44, size + 8)}px`;
      });
      return;
    }

    // 炉前近景坐标定位
    const mouthBtn = document.getElementById('btnFurnaceMouth');
    if (mouthBtn) {
      const mw = clamp(Math.round(mouth.w), mobile ? 140 : 220, W - 24);
      const mh = clamp(Math.round(mouth.h), 52, 130);
      const mx = clamp(Math.round(mouth.x + mouth.w / 2 - mw / 2), 12, W - mw - 12);
      const my = clamp(Math.round(mouth.y + mouth.h / 2 - mh / 2), 12, H - mh - 12);
      mouthBtn.style.left = `${mx}px`;
      mouthBtn.style.top = `${my}px`;
      mouthBtn.style.width = `${mw}px`;
      mouthBtn.style.height = `${mh}px`;
    }

    const fireAnchor = document.getElementById('fsFireAnchor');
    if (fireAnchor) {
      const fx = clamp(Math.round(fire.x + fire.w / 2), 78, W - 78);
      const fy = clamp(Math.round(fire.y + fire.h * 0.56), 60, H - 30);
      fireAnchor.style.left = `${fx}px`;
      fireAnchor.style.top = `${fy}px`;
    }

    const riteArc = document.getElementById('fsRiteArc');
    if (riteArc) {
      const arcW = clamp(Math.round(Math.max(fire.w * 1.48, mouth.w * 0.62)), 118, 226);
      const arcH = Math.round(arcW * 0.24);
      const arcX = Math.round(fire.x + fire.w / 2);
      const arcBottom = Math.round(fire.y - Math.max(8, (fire.y - (mouth.y + mouth.h)) * (mobile ? 0.28 : 0.14)));
      riteArc.style.left = `${arcX}px`;
      riteArc.style.top = `${Math.max(24, arcBottom - arcH)}px`;
      riteArc.style.width = `${arcW}px`;
      riteArc.style.height = `${arcH}px`;
    }

    const judgeEl = document.getElementById('fsFurnaceJudgment');
    if (judgeEl && !mobile) {
      const bodyRightPx = offX + (proj.bodyRight || 0.52) * drawW;
      const cardW = clamp(Math.round(W - bodyRightPx - 28), 224, 276);
      const jx = clamp(Math.round(Math.max(W * 0.50, bodyRightPx + 18)), 16, W - cardW - 14);
      const mouthBottom = Math.round(mouth.y + mouth.h);
      const maxTop = Math.max(12, H - (judgeEl.offsetHeight || 310) - 14);
      const jy = clamp(mouthBottom - 6, 12, maxTop);
      judgeEl.style.left = `${jx}px`;
      judgeEl.style.top = `${jy}px`;
      judgeEl.style.width = `${cardW}px`;
    } else if (judgeEl && mobile) {
      judgeEl.style.left = '';
      judgeEl.style.top = '';
      judgeEl.style.width = '';
    }
  }

  function hasAffordableUpgrade() {
    if (state.slots < 6 && state.coins >= SLOT_EXPANSION_COSTS[state.slots]) return true;
    if (state.upgrades.furnaceSpeed < 1 && state.coins >= 260) return true;
    if (state.upgrades.plaque < 2 && state.coins >= (state.upgrades.plaque === 0 ? 220 : 520)) return true;
    if (state.upgrades.channel < 3 && state.coins >= [160, 320, 480][state.upgrades.channel]) return true;
    return false;
  }

  function currentTutorialBadge(key) {
    if (!state.tutorial.active) return '';
    const t = state.tutorial;
    if (key === 'fire') {
      if (!state.furnace || state.furnace.ended || state.furnace.turn >= 100) return '';
      if (state.ritualCharge >= 9 && !state.furnace.ritualSafe) return '<div class="fs-tut-pill fs-fire-tut">符钉满！点火门燃符</div>';
      if (state.furnace.ritualSafe > 0) return '<div class="fs-tut-pill fs-fire-tut">敕火护炉 · 免炸连催</div>';
      if (t.step === 1 && !t.p1ReadySell) return '<div class="fs-tut-pill fs-fire-tut">连点火门催炼</div>';
      return '';
    }
    if (t.step === 1) {
      if (key === 'primer' && (!state.furnace || state.furnace.ended) && !heldPrimer) return '<div class="fs-tut-pill">点选温木主引</div>';
      if (key === 'collect' && state.furnace && !state.furnace.ended && t.p1ReadySell) return '<div class="fs-tut-pill">已达标，点击收丹</div>';
    }
    if (t.step === 2) {
      if (key === 'primer' && (!state.furnace || state.furnace.ended) && !heldPrimer) return '<div class="fs-tut-pill">寒丹涨价，取寒霜主引</div>';
      if (key === 'collect' && t.p2WarnedRisk && state.furnace && !state.furnace.ended) return '<div class="fs-tut-pill">险渐高，可随时收丹</div>';
    }
    if (t.step === 4) {
      if (key === 'demands') return '<div class="fs-tut-pill">好丹换宝，可往前堂寻奇客</div>';
    }
    return '';
  }

  function renderTopbar() {
    const topbar = document.getElementById('fsTopbar');
    const rent = nextRentInfo(state.day);
    const diff = Math.max(0, rent.amount - state.coins);
    const rentUrgent = rent.daysLeft === 0 && diff > 0;
    const rentText = `${rent.daysLeft === 0 ? '今日' : `${rent.daysLeft}天`}租${rent.amount}`;
    const activeCustomers = state.customers.filter(c => !c.fulfilled && !c.breached);
    const isBrewing = !!(state.furnace && !state.furnace.ended);
    const matchedCustomers = isBrewing ? activeCustomers.filter(c => matchCustomerForPill(c, state.furnace)) : [];
    const bestCust = matchedCustomers.find(c => c.kind === 'treasure') || matchedCustomers.reduce((b, cur) => (!b || pillMarketQuote(state.furnace, cur) > pillMarketQuote(state.furnace, b) ? cur : b), null);

    if (state.view === 'furnace') {
      const demandLabel = bestCust
        ? (bestCust.kind === 'treasure' ? `可易宝：${bestCust.name}` : `可交付：${bestCust.name} +${pillMarketQuote(state.furnace, bestCust)}钱`)
        : `今日客求 ${activeCustomers.length}`;
      topbar.innerHTML = `
        <div class="fs-nav-group">
          <button type="button" class="fs-nav-back" id="btnBackRoom" aria-label="返回炼丹房">‹ 丹房</button>
          <button type="button" class="fs-demand-pill ${bestCust ? 'is-matched' : ''}" id="btnOpenDemands">
            <span>${esc(demandLabel)}</span>
            <span class="fs-stat-sep">·</span>
            <span class="${rentUrgent ? 'fs-stat-urgent' : ''}">${rentText}</span>
          </button>
        </div>
        <div class="fs-nav-right">
          <button type="button" id="btnOpenChroniclesTop">旧闻 (${state.chronicles.length})</button>
          <div class="fs-menu-wrap">
            <button type="button" id="btnSettingsMenu" aria-expanded="${openMenu === 'settings'}">设置</button>
            ${renderSettingsPopover()}
          </div>
        </div>
      `;
      document.getElementById('btnBackRoom').addEventListener('click', () => {
        clearToast();
        heldPrimer = null;
        openMenu = null;
        state.view = 'room';
        render();
      });
      document.getElementById('btnOpenDemands').addEventListener('click', () => {
        openMenu = null;
        openDemandsModal();
      });
      document.getElementById('btnOpenChroniclesTop').addEventListener('click', () => {
        clearToast();
        openMenu = null;
        modal = { type: 'chronicles' };
        renderTopbar();
        renderModal();
      });
    } else {
      const hasCounterAlert = hasAffordableUpgrade() || state.customers.some(c => !c.fulfilled && !c.breached && (c.kind === 'milestone' || c.kind === 'treasure'));
      topbar.innerHTML = `
        <div class="fs-nav-group">
          <div class="fs-menu-wrap">
            <button type="button" id="btnLocationMenu" aria-expanded="${openMenu === 'location'}">地点 ▾</button>
            <div class="fs-dropdown" ${openMenu === 'location' ? '' : 'hidden'}>
              <button type="button" data-nav-view="room" class="${state.view === 'room' ? 'is-current' : ''}">炼丹房全景</button>
              <button type="button" data-nav-view="furnace" class="${state.view === 'furnace' ? 'is-current' : ''}">炉前</button>
              <button type="button" data-nav-view="counter" class="${state.view === 'counter' ? 'is-current' : ''}">前堂柜台${hasCounterAlert ? ' ·' : ''}</button>
            </div>
          </div>
          <div class="fs-menu-wrap">
            <button type="button" id="btnBookMenu" aria-expanded="${openMenu === 'book'}">簿册 ▾</button>
            <div class="fs-dropdown" ${openMenu === 'book' ? '' : 'hidden'}>
              <button type="button" id="btnBookDemands">今日客求（${activeCustomers.length}）</button>
              <button type="button" id="btnBookUpgrades">丹坊扩建${hasAffordableUpgrade() ? ' · 可升' : ''}</button>
              <button type="button" id="btnBookChronicles">坊间旧闻簿（${state.chronicles.length}）</button>
            </div>
          </div>
        </div>
        <div class="fs-top-stats">
          <span>第<strong>${state.day}</strong>天</span>
          <span class="fs-stat-sep">·</span>
          <span><strong data-coin-value>${state.coins}</strong>钱${state.debtCoins ? `(欠${state.debtCoins})` : ''}</span>
          <span class="fs-stat-sep fs-hide-xs">·</span>
          <span class="fs-hide-xs">声望<strong>${state.rep}/10</strong></span>
          <span class="fs-stat-sep">·</span>
          <span class="${rentUrgent ? 'fs-stat-urgent' : ''}">${rentText}</span>
        </div>
        <div class="fs-menu-wrap">
          <button type="button" id="btnSettingsMenu" aria-expanded="${openMenu === 'settings'}">设置</button>
          ${renderSettingsPopover()}
        </div>
      `;

      document.getElementById('btnLocationMenu').addEventListener('click', e => {
        e.stopPropagation();
        openMenu = openMenu === 'location' ? null : 'location';
        renderTopbar();
      });
      document.getElementById('btnBookMenu').addEventListener('click', e => {
        e.stopPropagation();
        openMenu = openMenu === 'book' ? null : 'book';
        renderTopbar();
      });
      topbar.querySelectorAll('[data-nav-view]').forEach(btn => {
        btn.addEventListener('click', () => {
          clearToast();
          openMenu = null;
          heldPrimer = null;
          selectedGuestId = null;
          state.view = btn.dataset.navView;
          render();
        });
      });
      document.getElementById('btnBookDemands')?.addEventListener('click', () => {
        openMenu = null;
        renderTopbar();
        openDemandsModal();
      });
      document.getElementById('btnBookUpgrades')?.addEventListener('click', () => {
        openMenu = null;
        renderTopbar();
        openUpgrades();
      });
      document.getElementById('btnBookChronicles')?.addEventListener('click', () => {
        clearToast();
        openMenu = null;
        modal = { type: 'chronicles' };
        renderTopbar();
        renderModal();
      });
    }

    document.getElementById('btnSettingsMenu')?.addEventListener('click', e => {
      e.stopPropagation();
      openMenu = openMenu === 'settings' ? null : 'settings';
      renderTopbar();
    });
    document.getElementById('btnToggleSound')?.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.setSoundEnabled === 'function') {
        window.SpotJuice.setSoundEnabled(state.soundEnabled);
      }
      saveState();
      renderTopbar();
    });
    document.getElementById('btnResetRun')?.addEventListener('click', () => {
      openMenu = null;
      modal = { type: 'confirm-reset' };
      renderTopbar();
      renderModal();
    });
    document.getElementById('btnReturnToMenu')?.addEventListener('click', () => {
      if (saveState()) window.location.reload();
    });
  }

  function renderSettingsPopover() {
    return `
      <div class="fs-dropdown fs-dropdown-right" ${openMenu === 'settings' ? '' : 'hidden'}>
        <button type="button" id="btnToggleSound">音效：${state.soundEnabled ? '开' : '关'}</button>
        ${document.getElementById('spotEntry') ? '<button type="button" id="btnReturnToMenu">返回主菜单</button>' : ''}
        <button type="button" class="fs-danger-link" id="btnResetRun">重开新局…</button>
      </div>
    `;
  }

  function renderRiteArcSvg() {
    const pill = state.furnace;
    const isRush = !!(pill && !pill.ended && pill.ritualSafe > 0);
    const charge = isRush ? 9 : (state.ritualCharge || 0);
    const pts = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      const x = 14 + t * 172;
      const y = 32 - Math.sin(t * Math.PI) * 16;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), idx: i };
    });
    const pathD = `M ${pts[0].x} ${pts[0].y} Q 100 8 ${pts[8].x} ${pts[8].y}`;
    return `
      <svg class="fs-rite-arc ${isRush ? 'is-rush' : state.ritualCharge >= 9 ? 'is-primed' : ''}" id="fsRiteArc" viewBox="0 0 200 44" aria-label="炉腹九枚符钉（${charge}/9）">
        <path class="fs-rite-line" d="${pathD}" />
        ${pts.map(p => {
          const lit = p.idx < charge;
          const fresh = lit && p.idx === lastFreshPinIdx;
          const cls = `fs-rite-pin ${lit ? (isRush ? 'is-rush' : 'is-lit') : ''} ${fresh ? 'is-fresh' : ''}`;
          if (p.idx === 4) {
            return `<polygon class="${cls}" points="${p.x},${p.y - 5.2} ${p.x + 5.2},${p.y} ${p.x},${p.y + 5.2} ${p.x - 5.2},${p.y}" />`;
          }
          return `<circle class="${cls}" cx="${p.x}" cy="${p.y}" r="${lit ? 4.2 : 3.4}" />`;
        }).join('')}
      </svg>
    `;
  }

  function renderFurnaceJudgmentHtml(pill, probs, matchedCustomers, bestCust, bestQuote) {
    const potency = pillPotency(pill);
    const isMaxTurn = !probs?.available || !probs?.out || (pill.turn || 1) >= 100;
    const sealProtection = !!(probs && probs.protection && probs.protection.source === 'seal');
    const sealLeft = Math.max(0, 2 - (pill.toolUses?.seal || 0));
    const shownExplode = sealProtection ? (probs.risk.rawExplode || 0) : probs.out.explode;
    const outcomeEntries = !isMaxTurn ? [
      { key: 'explode', label: sealProtection ? `炸炉 · 镇炉印${sealLeft}/2` : '炸炉', val: shownExplode, cls: 'is-explode' },
      { key: 'damage', label: '受损', val: sealProtection ? probs.risk.damage : probs.out.damage, cls: 'is-damage' },
      { key: 'hold', label: '维持', val: probs.out.hold, cls: 'is-hold' },
      { key: 'success', label: '成功', val: probs.out.success, cls: 'is-success' },
      { key: 'big', label: '大成', val: probs.out.big, cls: 'is-big' }
    ] : [];
    const maxOddVal = outcomeEntries.reduce((m, e) => Math.max(m, e.val), 0);
    const triggeredSet = new Set(state.lastTriggeredTools || []);
    const heavyCollectBlocked = pill.tier === 'heavy' && (pill.refineCount || 0) === 0;
    const nextNode = (Math.floor(pill.turn / 9) + 1) * 9;
    const yuanPct = Math.min(100, Math.round(((pill.turn % 9) / 9) * 100));
    const toolLeft = tid => {
      const used = pill.toolUses || {};
      if (tid === 'seal' || tid === 'phoenix' || tid === 'guard_casket') return Math.max(0, 2 - (used[tid] || 0));
      if (tid === 'hearth_pin') return Math.max(0, 5 - (pill.refineCount || 0));
      if (tid === 'repair') return Math.max(0, pill.repairSteps || 0);
      return null;
    };

    return `
      <aside class="fs-furnace-judgment" id="fsFurnaceJudgment" aria-label="本炉判断">
        <div class="fs-judge-head">
          <div>
            <span class="fs-judge-caption">${pill.craftKind ? esc(pill.name) : '药力'}</span>
            <div class="fs-judge-power-row">
              <strong class="fs-power-num fs-num" data-judge-power>${potency}</strong>
              <span class="fs-num" data-judge-turn>${pill.turn}转</span>
              <span class="fs-proto-seal ${PROTOTYPES[pill.proto].cls}">${PROTOTYPES[pill.proto].label}</span>
              ${pill.scars ? `<span class="fs-proto-seal proto-fierce">裂${pill.scars}</span>` : ''}
            </div>
          </div>
          <button type="button" class="${isMaxTurn ? 'fs-btn-primary' : 'fs-btn-wood'} fs-collect-btn" id="btnCollect" ${heavyCollectBlocked ? 'disabled aria-disabled="true" title="重料至少催炼 1 次方可收丹"' : ''}>
            <span>${pill.craftKind ? '收取' : '收 丹'}</span>
          </button>
        </div>

        ${heavyCollectBlocked ? '<div class="fs-match-line fs-num" id="heavyCollectHint">重料至少催炼 1 次方可收丹</div>' : ''}
        ${((pill.pouchStacks || 0) > 0 || (pill.talismanStacks || 0) > 0 || (pill.contractStacks || 0) > 0 || pill.marketTagActive) ? `<div class="fs-match-line fs-num" id="econStacksHint">${[pill.pouchStacks ? `余料囊减炸 ${pill.pouchStacks}/5层` : '', pill.talismanStacks ? `进货符增力 ${pill.talismanStacks}/5层` : '', pill.contractStacks ? `客契减炸 ${pill.contractStacks}/4层` : '', pill.marketTagActive ? '市价签+6成/大' : ''].filter(Boolean).join(' · ')}</div>` : ''}

        ${matchedCustomers.length > 0 && bestCust ? `
          <div class="fs-match-line fs-num">
            ${bestCust.kind === 'treasure' ? `${esc(bestCust.name)}可换法器` : `${esc(bestCust.name)}可收 · +${bestQuote}钱`}${matchedCustomers.length > 1 ? `（共${matchedCustomers.length}客）` : ''}
          </div>
        ` : ''}

        ${isMaxTurn ? `
          <div class="fs-hundred-banner">百转已成 · 请即刻收丹</div>
        ` : `
          <div class="fs-odds-band ${shownExplode > 0.2 ? 'is-warn-risk' : ''}">
            <div class="seg-explode" style="width:${(shownExplode * 100).toFixed(1)}%"></div>
            <div class="seg-damage" style="width:${((sealProtection ? probs.risk.damage : probs.out.damage) * 100).toFixed(1)}%"></div>
            <div class="seg-hold" style="width:${(probs.out.hold * 100).toFixed(1)}%"></div>
            <div class="seg-success" style="width:${(probs.out.success * 100).toFixed(1)}%"></div>
            <div class="seg-big" style="width:${(probs.out.big * 100).toFixed(1)}%"></div>
          </div>

          <div class="fs-odds-cols">
            ${outcomeEntries.map(o => `
              <div class="fs-odd-cell ${o.cls} ${Math.abs(o.val - maxOddVal) < 1e-4 ? 'is-top' : ''} ${o.key === 'explode' && o.val > 0.2 ? 'is-warn' : ''}">
                <span class="fs-odd-label">${o.label}</span>
                <span class="fs-odd-val fs-num">${(o.val * 100).toFixed(o.val >= 0.1 ? 0 : 1)}%</span>
              </div>
            `).join('')}
          </div>
        `}

        ${state.equipped.length > 0 ? `
          <div class="fs-judge-tools">
            ${state.equipped.map(tid => {
              const def = TOOL_DEFS.find(t => t.id === tid);
              const left = toolLeft(tid);
              return `<div class="fs-mini-tool ${triggeredSet.has(tid) ? 'is-triggered' : ''}" title="${esc(def?.description)}">
                <img src="${toolImagePath(tid)}" alt="" />
                <span>${esc(def?.name || tid)}${left === null ? '' : ` ${left}`}</span>
              </div>`;
            }).join('')}
          </div>
        ` : ''}

        ${(pill.yuanPool > 0 || pill.yuanBonus > 0 || pill.ritualSafe > 0) ? `
          <div class="fs-yuan-strip fs-num">
            <span>${pill.ritualSafe > 0 ? `真火免炸剩 ${pill.ritualSafe} 步` : `蓄火 +${Math.round(pill.yuanPool)} · 距${nextNode}转归元`} · 跨9/18/27转把余火结成药力</span>
            ${pill.yuanBonus > 0 ? `<strong>已归元 +${pill.yuanBonus}</strong>` : `<i style="width:${yuanPct}%"></i>`}
          </div>
        ` : ''}
        ${currentTutorialBadge('collect')}
      </aside>
    `;
  }

  function renderStockPanelHtml() {
    const pill = state.furnace;
    const isBrewing = !!(pill && !pill.ended);
    const availablePrimers = PRIMERS.filter(p => !state.tutorial.active || state.tutorial.step >= 2 ? (p.tier === 0 || state.upgrades.channel >= 1) : p.id === 'warm_wood');
    const availableCrafts = state.upgrades.channel >= 2 ? (Crafts?.defs || []) : [];
    const selected = getPrimerDef(state.selectedPrimer);
    const heavyLocked = state.rep <= 2;
    const showMarket = !state.tutorial.active || state.tutorial.step >= 2;
    const activeTab = availableCrafts.length > 0 && state.primerTab === 'craft' ? 'craft' : 'pill';
    const regCost = effectivePrimerPrice(selected, 'regular');
    const heavyCost = effectivePrimerPrice(selected, 'heavy');
    const grassUsed = state.freeGrassUsedDay === state.day;
    const isBroke = state.coins < regCost;

    const productItems = [];
    if (state.pendingPill) productItems.push({ item: state.pendingPill, idx: -2, pending: true });
    state.rack.forEach((item, idx) => productItems.push({ item, idx, pending: false }));

    let activeEntry = productItems.find(x => x.idx === selectedRackIndex) || null;
    if (!activeEntry && productItems.length > 0 && stockTab === 'products') {
      activeEntry = productItems[0];
      selectedRackIndex = activeEntry.idx;
    }

    let bodyHtml = '';
    if (stockTab === 'materials') {
      const tierForPrimer = (activeTab === 'pill' && state.selectedTier === 'heavy' && !heavyLocked && (!state.tutorial.active || state.tutorial.step >= 2)) ? 'heavy' : 'regular';
      bodyHtml = `
        ${showMarket ? `<div class="fs-stock-market">${esc(state.market.text)}</div>` : ''}
        ${availableCrafts.length > 0 ? `
          <div class="fs-primer-tabs">
            <button type="button" class="fs-primer-tab-btn ${activeTab === 'pill' ? 'is-active' : ''}" data-primer-tab="pill">丹引 (${availablePrimers.length})</button>
            <button type="button" class="fs-primer-tab-btn ${activeTab === 'craft' ? 'is-active' : ''}" data-primer-tab="craft">造物 (${availableCrafts.length})</button>
          </div>
        ` : ''}
        ${activeTab === 'pill' && (!state.tutorial.active || state.tutorial.step >= 2) ? `
          <div class="fs-tier-toggle" role="group" aria-label="投料档位">
            <button type="button" class="${tierForPrimer === 'regular' ? 'is-active' : ''}" data-tier-pick="regular">常规主引</button>
            <button type="button" class="${tierForPrimer === 'heavy' ? 'is-active' : ''}" data-tier-pick="heavy" ${heavyLocked ? 'disabled' : ''}>${heavyLocked ? '重本(声望≤2停)' : `重本灵料 · 10转起${(state.heavyStartsToday || 0) >= 2 ? ` (加价+${30 * Math.max(0, (state.heavyStartsToday || 0) - 1)}%)` : ''}`}</button>
          </div>
        ` : ''}
        ${activeTab === 'craft' ? '<div class="fs-stock-market">造物可交任意丹或高转客求</div>' : ''}
        <div class="fs-herb-grid">
          ${(activeTab === 'pill' ? availablePrimers : availableCrafts).map(entry => {
            const isCraft = activeTab === 'craft';
            const def = isCraft ? getPrimerDef(entry.id) : entry;
            const tier = isCraft ? 'regular' : tierForPrimer;
            const cost = effectivePrimerPrice(def, tier);
            const disc = isCraft ? 0 : (tier === 'heavy' ? (state.heavyDiscount || 0) : (state.regularDiscount || 0));
            const hit = primerMatchesMarket(def);
            const isHeld = !!(heldPrimer && heldPrimer.primerId === def.id && !heldPrimer.useCredit);
            const shortName = def.name.replace('主引', '');
            return `
              <button type="button" class="fs-herb-slot ${isHeld ? 'is-held' : ''} ${state.selectedPrimer === def.id ? 'is-selected' : ''}" data-herb-primer="${def.id}" data-herb-tier="${tier}" ${isBrewing || state.pendingPill ? 'aria-disabled="true"' : ''}>
                <img class="fs-herb-art" src="assets/warm-cinnabar/props/parcel.webp" alt="" draggable="false" />
                <span class="fs-herb-meta">
                  <strong>${esc(shortName)} <em class="fs-proto-seal ${PROTOTYPES[def.proto].cls}">${PROTOTYPES[def.proto].label}</em></strong>
                  <small class="fs-num">${cost === 0 ? '赠引 0钱' : `${cost}钱${disc ? `(减${disc})` : ''}`}${!isCraft && def.potencyMult > 1 ? ` · 药力+${Math.round((def.potencyMult - 1) * 100)}%` : ''}${hit ? ` · ${state.market.badge}` : ''}</small>
                </span>
              </button>
            `;
          }).join('')}
        </div>
        ${currentTutorialBadge('primer')}
        <div class="fs-stock-foot">
          <button type="button" class="fs-btn-sm ${heldPrimer?.tier === 'free_grass' ? 'is-held' : ''}" id="btnHoldFreeGrass" ${grassUsed || isBrewing ? 'disabled' : ''}>
            ${grassUsed ? '粗草今日已用' : '粗草 0钱·不攒符'}
          </button>
          ${isBroke ? `
            <button type="button" class="fs-btn-sm ${heldPrimer?.useCredit ? 'is-held' : ''}" id="btnHoldCredit" ${state.rep < 1 || isBrewing ? 'disabled' : ''}>
              押1声望赊引
            </button>
          ` : ''}
        </div>
      `;
    } else if (stockTab === 'products') {
      const selItem = activeEntry?.item || null;
      const selIdx = activeEntry ? activeEntry.idx : -1;
      const directMatches = selItem ? state.customers.filter(c => matchCustomerForPill(c, selItem)) : [];
      const primaryDeliverCust = directMatches.find(c => c.kind === 'treasure')
        || directMatches.reduce((best, cur) => (!best || pillMarketQuote(selItem, cur) > pillMarketQuote(selItem, best) ? cur : best), null);
      const primaryDeliverCid = primaryDeliverCust?.cid || null;
      const directPrice = selItem ? pillMarketQuote(selItem, null) : 0;
      const activeMilestone = selItem ? state.customers.find(c => c.kind === 'milestone' && !c.fulfilled && !c.breached) : null;
      const breachesMilestone = !!(activeMilestone && selItem && matchCustomerForPill(activeMilestone, selItem));
      const repLoss = breachesMilestone ? 2 : 1;
      const interceptPrice = selItem ? Math.round(directPrice * (breachesMilestone ? 1.55 : 1.45)) : 0;

      bodyHtml = `
        <div class="fs-rack-cap-row fs-subtext">
          <span>收纳匣 · ${state.rack.length} 件成品</span>
        </div>
        ${productItems.length === 0 ? `
          <div class="fs-stock-empty">尚无成品。炉前收丹后会入此匣，可就地交单或出售。</div>
        ` : `
          <div class="fs-pill-grid">
            ${productItems.map(({ item, idx, pending }) => {
              const hasMatch = state.customers.some(c => matchCustomerForPill(c, item));
              return `
                <button type="button" class="fs-pill-slot ${idx === selIdx ? 'is-selected' : ''} ${pending ? 'is-pending' : ''}" data-select-rack="${idx}">
                  <canvas class="fs-rack-thumb" data-pill-canvas="${pending ? 'pending' : idx}" width="64" height="64"></canvas>
                  <strong class="fs-num">${item.turn}转</strong>
                  <small class="fs-num">${pillPotency(item)}</small>
                  ${hasMatch ? '<i class="fs-match-dot" title="匹配今日客求"></i>' : ''}
                </button>
              `;
            }).join('')}
          </div>
          ${selItem ? `
            <div class="fs-stock-selection">
              <div class="fs-sel-head">
                <strong>${esc(selItem.name)} · ${selItem.turn}转 · 药力 ${pillPotency(selItem)}</strong>
                <button type="button" class="fs-btn-xs" id="btnClearRackSel" aria-label="取消选中">×</button>
              </div>
              <div class="fs-sel-actions">
                ${directMatches.map(c => {
                  const isPrimary = c.cid === primaryDeliverCid;
                  if (c.kind === 'treasure') {
                    return `<button type="button" class="fs-choice-btn ${isPrimary ? 'fs-btn-gold' : ''}" data-stock-deliver="${c.cid}">
                      <span class="fs-choice-left"><img class="fs-choice-icon" src="assets/warm-cinnabar/ui/submit-mark.svg" alt="" /><span>交付${esc(c.name)}</span></span>
                      <strong>三选一法器</strong>
                    </button>`;
                  }
                  if (c.kind === 'final') {
                    return `<button type="button" class="fs-choice-btn fs-btn-gold" data-stock-deliver="${c.cid}"><span>交付长生仙丹</span><strong>献丹</strong></button>`;
                  }
                  return `<button type="button" class="fs-choice-btn ${isPrimary ? 'fs-btn-primary' : ''}" data-stock-deliver="${c.cid}">
                    <span class="fs-choice-left"><img class="fs-choice-icon" src="assets/warm-cinnabar/ui/submit-mark.svg" alt="" /><span>交付${esc(c.name)}</span></span>
                    <strong>+${pillMarketQuote(selItem, c)} 钱</strong>
                  </button>`;
                }).join('')}
              </div>
              ${directMatches.length === 0 ? '<div class="fs-stock-empty">暂无对口来客，可留到次日或交租日急售</div>' : ''}
            </div>
          ` : ''}
        `}
      `;
    } else {
      bodyHtml = `
        <div class="fs-rack-cap-row fs-subtext">
          <span>已驻炉旁 ${state.equipped.length}/${state.slots} 槽</span>
          ${state.slots < 6 ? `<button type="button" class="fs-link-btn" id="btnSlotExpand">扩槽</button>` : ''}
        </div>
        ${state.equipped.length === 0 ? `
          <div class="fs-stock-empty">暂无法器。通过「以丹易宝」奇客或声望达 6/8/10 获取后自动常驻生效。</div>
        ` : `
          <div class="fs-tool-list">
            ${state.equipped.map(tid => {
              const def = TOOL_DEFS.find(t => t.id === tid);
              const expanded = selectedToolId === tid;
              return `
                <button type="button" class="fs-tool-row ${expanded ? 'is-selected' : ''}" data-inspect-tool="${tid}">
                  <img class="fs-tool-icon" src="${toolImagePath(tid)}" alt="" />
                  <div>
                    <strong>${esc(def?.name || tid)}</strong>
                    <small>${esc(def?.description)}</small>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        `}
      `;
    }

    const totalProducts = productItems.length;
    return `
      <aside class="fs-stock-panel" id="fsStockPanel" aria-label="药匣">
        <div class="fs-stock-head">
          <strong class="fs-serif">药匣</strong>
          <span class="fs-num">${state.coins} 钱</span>
        </div>
        <div class="fs-stock-tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${stockTab === 'materials'}" data-stock-tab="materials">原料</button>
          <button type="button" role="tab" aria-selected="${stockTab === 'products'}" data-stock-tab="products">成品${totalProducts ? ` (${totalProducts})` : ''}</button>
          <button type="button" role="tab" aria-selected="${stockTab === 'tools'}" data-stock-tab="tools">法器${state.equipped.length ? ` (${state.equipped.length})` : ''}</button>
        </div>
        <div class="fs-stock-body">
          ${state.day === 1 && !state.day1AdToolClaimed && !state.finished ? `
            <button type="button" class="fs-btn-gold fs-btn-sm" id="btnDay1AdTool" style="width:100%;margin-bottom:8px;">
              观礼领宝 · 首日免费领初始法器（3选1）
            </button>
          ` : ''}
          ${bodyHtml}
        </div>
      </aside>
    `;
  }

  function bindStockPanelEvents() {
    document.getElementById('btnDay1AdTool')?.addEventListener('click', () => {
      claimDay1AdTool();
    });

    document.querySelectorAll('[data-stock-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        stockTab = btn.dataset.stockTab;
        if (stockTab === 'products' && selectedRackIndex < 0) {
          selectedRackIndex = state.pendingPill ? -2 : (state.rack.length ? 0 : -1);
        }
        render();
      });
    });

    document.querySelectorAll('[data-primer-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.primerTab = btn.dataset.primerTab;
        heldPrimer = null;
        if (state.primerTab === 'craft') {
          const firstCraft = (Crafts?.defs || [])[0];
          if (firstCraft) state.selectedPrimer = firstCraft.id;
        } else {
          state.selectedPrimer = PRIMERS[0].id;
        }
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-tier-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedTier = btn.dataset.tierPick;
        if (heldPrimer && !heldPrimer.useCredit && heldPrimer.tier !== 'free_grass') {
          heldPrimer.tier = state.selectedTier;
        }
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-herb-primer]').forEach(btn => {
      btn.addEventListener('pointerdown', e => {
        if (e.button !== 0 || (state.furnace && !state.furnace.ended) || state.pendingPill) return;
        const primerId = btn.dataset.herbPrimer;
        const tier = btn.dataset.herbTier || 'regular';
        dragState = {
          primerId,
          tier,
          startX: e.clientX,
          startY: e.clientY,
          dragging: false,
          ghost: null
        };
      });

      btn.addEventListener('click', () => {
        if (Date.now() < suppressHerbClickUntil) return;
        if (state.furnace && !state.furnace.ended) {
          showToast('炉中尚有丹药，请先收丹');
          return;
        }
        if (state.pendingPill) {
          showToast('尚有一枚待售丹药，请先交单或售出');
          return;
        }
        const primerId = btn.dataset.herbPrimer;
        const tier = btn.dataset.herbTier || 'regular';
        if (heldPrimer && heldPrimer.primerId === primerId && heldPrimer.tier === tier && !heldPrimer.useCredit) {
          heldPrimer = null;
          render();
          return;
        }
        state.selectedPrimer = primerId;
        state.selectedTier = tier;
        heldPrimer = { primerId, tier, useCredit: false };
        if (state.view === 'room') {
          clearToast();
          state.view = 'furnace';
        }
        saveState();
        render();
      });
    });

    document.getElementById('btnHoldFreeGrass')?.addEventListener('click', () => {
      if ((state.furnace && !state.furnace.ended) || state.pendingPill) return;
      heldPrimer = { primerId: state.selectedPrimer, tier: 'free_grass', useCredit: false };
      if (state.view === 'room') {
        clearToast();
        state.view = 'furnace';
      }
      render();
    });

    document.getElementById('btnHoldCredit')?.addEventListener('click', () => {
      if ((state.furnace && !state.furnace.ended) || state.pendingPill) return;
      heldPrimer = { primerId: state.selectedPrimer, tier: 'regular', useCredit: true };
      if (state.view === 'room') {
        clearToast();
        state.view = 'furnace';
      }
      render();
    });

    document.getElementById('btnRackExpand')?.addEventListener('click', openUpgrades);
    document.getElementById('btnSlotExpand')?.addEventListener('click', openUpgrades);

    document.querySelectorAll('[data-select-rack]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedRackIndex = Number(btn.dataset.selectRack);
        render();
      });
    });

    document.getElementById('btnClearRackSel')?.addEventListener('click', () => {
      selectedRackIndex = -1;
      render();
    });

    const activeSelItem = selectedRackIndex === -2 ? state.pendingPill : state.rack[selectedRackIndex];
    if (activeSelItem) {
      document.querySelectorAll('[data-stock-deliver]').forEach(btn => {
        btn.addEventListener('click', () => sellPillToCustomer(activeSelItem, btn.dataset.stockDeliver, selectedRackIndex));
      });
    }

    document.querySelectorAll('[data-inspect-tool]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.inspectTool;
        selectedToolId = selectedToolId === tid ? null : tid;
        render();
      });
    });
  }

  function renderRoomView() {
    const main = document.getElementById('fsMain');
    const pill = state.furnace;
    const isBrewing = !!(pill && !pill.ended);
    const hasCounterAlert = hasAffordableUpgrade() || state.customers.some(c => !c.fulfilled && !c.breached && (c.kind === 'milestone' || c.kind === 'treasure'));

    main.innerHTML = `
      <div class="fs-work-shell">
        <section class="fs-scene-stage is-room" id="fsSceneStage">
          <img class="fs-stage-bg is-desktop" src="assets/scene-entry/warm-cinnabar/room-desktop-${isBrewing ? 'open' : 'closed'}.webp" alt="" draggable="false" />
          <img class="fs-stage-bg is-mobile" src="assets/scene-entry/warm-cinnabar/room-mobile-${isBrewing ? 'open' : 'closed'}.webp" alt="" draggable="false" />
          ${isBrewing ? `
            <img class="fs-stage-front is-desktop" src="assets/scene-entry/warm-cinnabar/room-desktop-front.webp" alt="" draggable="false" />
            <img class="fs-stage-front is-mobile" src="assets/scene-entry/warm-cinnabar/room-mobile-front.webp" alt="" draggable="false" />
          ` : ''}
          <div class="fs-living-fire" id="fsLivingFire" aria-hidden="true"></div>

          ${isBrewing ? `
            <div class="fs-pill-anchor ${pill.ritualSafe > 0 ? 'is-rush' : ''}" id="fsPillAnchor">
              <div class="fs-pill-bed">
                <canvas class="fs-pill-canvas" data-pill-canvas="furnace" width="160" height="160"></canvas>
              </div>
            </div>
          ` : ''}

          <button type="button" class="fs-btn-primary fs-scene-hotspot fs-enter-furnace" id="btnEnterFurnace">
            ${isBrewing ? '回炉前 ›' : '进炉前 ›'}
          </button>

          ${state.equipped.slice(0, 6).map((tid, idx) => {
            const def = TOOL_DEFS.find(t => t.id === tid);
            return `<button type="button" class="fs-room-tool-slot" data-room-tool-slot="${idx}" data-tool-id="${tid}" title="${esc(def?.name || tid)}" aria-label="查看架上法器：${esc(def?.name || tid)}">
              <img src="${toolImagePath(tid)}" alt="" draggable="false" />
            </button>`;
          }).join('')}

          <button type="button" class="fs-scene-hotspot fs-room-casket" id="btnRoomCasket">
            收纳匣${(state.rack.length + (state.pendingPill ? 1 : 0)) ? ` (${state.rack.length + (state.pendingPill ? 1 : 0)})` : ''}
          </button>

          <button type="button" class="fs-scene-hotspot fs-room-door" id="btnRoomCounter">
            前堂 ›${hasCounterAlert ? '<i class="fs-nav-dot" aria-hidden="true"></i>' : ''}
          </button>
        </section>

        ${renderStockPanelHtml()}
      </div>
    `;

    hydrateAllCanvases();
    positionSceneAnchors();
    main.querySelectorAll('.fs-stage-bg').forEach(img => {
      if (!img.complete) img.addEventListener('load', positionSceneAnchors, { once: true });
    });

    document.getElementById('btnEnterFurnace').addEventListener('click', () => {
      clearToast();
      state.view = 'furnace';
      render();
    });
    document.getElementById('btnRoomCasket').addEventListener('click', () => {
      stockTab = 'products';
      selectedRackIndex = state.pendingPill ? -2 : (state.rack.length ? 0 : -1);
      render();
    });
    document.getElementById('btnRoomCounter').addEventListener('click', () => {
      clearToast();
      state.view = 'counter';
      render();
    });
    main.querySelectorAll('[data-room-tool-slot]').forEach(btn => {
      btn.addEventListener('click', () => {
        stockTab = 'tools';
        selectedToolId = btn.dataset.toolId;
        render();
      });
    });

    bindStockPanelEvents();
  }

  function renderFurnaceView(hitstop = '') {
    const main = document.getElementById('fsMain');
    const pill = state.furnace;
    const isBrewing = !!(pill && !pill.ended);
    const probs = isBrewing ? computeProbs(pill) : { available: false };
    const riskExplode = isBrewing && probs.risk ? probs.risk.explode : 0;
    const riskCls = riskExplode >= 0.45 ? 'is-risk-critical' : riskExplode >= 0.25 ? 'is-risk-high' : '';
    const auraTier = isBrewing ? qualityAtTurn(pill.turn || 1) : 0;
    const activeCustomers = state.customers.filter(c => !c.fulfilled && !c.breached);
    const matchedCustomers = isBrewing ? activeCustomers.filter(c => matchCustomerForPill(c, pill)) : [];
    const bestCust = matchedCustomers.find(c => c.kind === 'treasure') || matchedCustomers.reduce((best, cur) => (!best || pillMarketQuote(pill, cur) > pillMarketQuote(pill, best) ? cur : best), null);
    const bestQuote = bestCust && bestCust.kind !== 'treasure' ? pillMarketQuote(pill, bestCust) : 0;
    const bubbleValid = state.guestBubble && state.guestBubble.until > Date.now();
    const feedbackValid = state.lastFeedback?.text && state.lastFeedback.until > Date.now();
    const heldDef = heldPrimer ? getPrimerDef(heldPrimer.primerId) : null;
    const heldLabel = heldPrimer ? (heldPrimer.tier === 'free_grass' ? '免费粗草' : heldPrimer.useCredit ? `赊引·${heldDef.name.replace('主引', '')}` : heldDef.name.replace('主引', '')) : '';

    const fireInnerHtml = `
      ${currentTutorialBadge('fire')}
      ${isBrewing ? `
        <button type="button" class="${(pill.safeBuffer > 0 || (state.ritualCharge >= 9 && pill.ritualSafe === 0)) && pill.turn < 100 ? 'fs-btn-gold' : 'fs-btn-primary'} fs-fire-btn" id="btnRefine" ${pill.turn >= 100 ? 'disabled' : ''}>
          ${pill.turn >= 100 ? '百转已成' : pill.safeBuffer > 0 ? `安全连催 · 剩${pill.safeBuffer}` : pill.ritualSafe > 0 ? `真火连催 · 剩${pill.ritualSafe}` : state.ritualCharge >= 9 ? '点火门 · 燃符连打' : '点火门 · 催炼'}
        </button>
        <div class="fs-empty-hearth-note" id="holdRefineHint">${holdRefineActive ? '连催中 · 松手或遇变即停' : '按住可连催 · 遇变即停'}</div>
        ${hasTool('ignite_pearl') && state.ritualCharge >= 9 && !pill.ritualSafe && (pill.toolUses.ignite || 0) < 2 && pill.turn >= 9 && computeProbs(pill).risk.explode >= 0.3 ? '<button type="button" class="fs-btn-sm" id="btnWagerRefine">引爆珠 · 留符催炼</button>' : ''}
      ` : (() => {
        const ls = state.lastStart;
        const lsDef = ls && ls.tier !== 'free_grass' ? getPrimerDef(ls.primerId) : null;
        const canRepeat = !heldPrimer && ls && lsDef && (!state.tutorial.active || state.tutorial.step >= 2) &&
          (ls.tier !== 'heavy' || (!lsDef.isCraft && state.rep > 2));
        const repeatCost = canRepeat ? effectivePrimerPrice(lsDef, ls.tier) : 0;
        const repeatBtn = canRepeat && state.coins >= repeatCost
          ? `<button type="button" class="fs-btn-sm fs-repeat-btn" id="btnRepeatLastPrimer">沿用上炉：${esc(lsDef.name.replace('主引', ''))}（${ls.tier === 'heavy' ? '重料' : '常规'} · ${repeatCost}钱）</button>`
          : '';
        return `${repeatBtn}<div class="fs-empty-hearth-note">${pill?.endReason === 'explode' ? '丹散炉息 · 从药匣再取药引 · ' : ''}灰烬匣余火 ${state.ashCarry || 0}${state.ashTurnCarry ? ` · 下炉继承${state.ashTurnCarry}转` : ''} · 符钉 ${state.ritualCharge}/9${hasTool('material_pouch') && state.pouchRiskStacks ? ` · 余料囊减炸 ${state.pouchRiskStacks}/5层` : ''}${hasTool('stock_talisman') && state.talismanPotencyStacks ? ` · 进货符增力 ${state.talismanPotencyStacks}/5层` : ''}${hasTool('client_contract') && state.clientContractStacks ? ` · 客契减炸 ${state.clientContractStacks}/4层` : ''}${hasTool('market_tag') && (state.marketTagSales || 0) >= 6 ? ' · 市价签+6成/大' : ''}</div>`;
      })()}
    `;

    const existingStage = document.getElementById('fsSceneStage');
    const canReuseBrewingStage = isBrewing &&
      existingStage &&
      existingStage.classList.contains('is-furnace') &&
      existingStage.dataset.brewing === '1' &&
      document.getElementById('fsPillAnchor') &&
      document.getElementById('fsFireAnchor');

    if (canReuseBrewingStage) {
      existingStage.className = `fs-scene-stage is-furnace ${pill.ritualSafe > 0 ? 'is-rushing' : ''} ${riskCls} ${hitstop || ''}`.trim();
      const oldArc = document.getElementById('fsRiteArc');
      if (oldArc) oldArc.outerHTML = renderRiteArcSvg();
      const pillAnchor = document.getElementById('fsPillAnchor');
      if (pillAnchor) {
        pillAnchor.className = `fs-pill-anchor ${pill.ritualSafe > 0 ? 'is-rush' : ''} ${riskCls}`.trim();
        pillAnchor.dataset.auraTier = String(auraTier);
      }
      const fireAnchor = document.getElementById('fsFireAnchor');
      if (fireAnchor) fireAnchor.innerHTML = fireInnerHtml;

      const oldBubble = existingStage.querySelector('.fs-guest-bubble');
      if (oldBubble) oldBubble.remove();
      if (bubbleValid) {
        existingStage.insertAdjacentHTML('beforeend', `
          <div class="fs-guest-bubble" role="status">
            <img src="${esc(state.guestBubble.portrait)}" alt="" />
            <div><strong>${esc(state.guestBubble.name)}</strong><span>${esc(state.guestBubble.text)}</span></div>
          </div>
        `);
      }

      const oldFb = document.getElementById('fsFloatFeedback');
      if (oldFb) oldFb.remove();
      if (feedbackValid) {
        existingStage.insertAdjacentHTML('beforeend', `
          <div class="fs-float-feedback ${state.lastFeedback.tone ? 'tone-' + state.lastFeedback.tone : ''}" id="fsFloatFeedback">
            ${esc(state.lastFeedback.text)}
          </div>
        `);
      }

      const oldJudge = document.getElementById('fsFurnaceJudgment');
      if (oldJudge) oldJudge.outerHTML = renderFurnaceJudgmentHtml(pill, probs, matchedCustomers, bestCust, bestQuote);
      const oldStock = main.querySelector('.fs-stock-panel');
      if (oldStock) oldStock.outerHTML = renderStockPanelHtml();
    } else {
      main.innerHTML = `
        <div class="fs-work-shell ${isBrewing ? 'is-mobile-brewing' : ''}">
          <section class="fs-scene-stage is-furnace ${isBrewing && pill.ritualSafe > 0 ? 'is-rushing' : ''} ${riskCls} ${hitstop || ''}" id="fsSceneStage" data-brewing="${isBrewing ? '1' : '0'}">
            <img class="fs-stage-bg is-desktop" src="assets/scene-entry/warm-cinnabar/furnace-desktop-${isBrewing ? 'open' : 'closed'}.webp" alt="" draggable="false" />
            <img class="fs-stage-bg is-mobile" src="assets/scene-entry/warm-cinnabar/furnace-mobile-${isBrewing ? 'open' : 'closed'}.webp" alt="" draggable="false" />
            ${isBrewing ? `
              <img class="fs-stage-front is-desktop" src="assets/scene-entry/warm-cinnabar/furnace-desktop-front.webp" alt="" draggable="false" />
              <img class="fs-stage-front is-mobile" src="assets/scene-entry/warm-cinnabar/furnace-mobile-front.webp" alt="" draggable="false" />
            ` : ''}
            <div class="fs-living-fire" id="fsLivingFire" aria-hidden="true"></div>
            ${renderRiteArcSvg()}

            ${!isBrewing ? `
              <button type="button" class="fs-mouth-hotspot ${heldPrimer ? 'is-target-lit' : ''}" id="btnFurnaceMouth" aria-label="${heldPrimer ? `投入${heldLabel}` : '丹炉炉口'}">
                ${heldPrimer ? `<span class="fs-mouth-tag">点击炉口 · 投入${esc(heldLabel)}</span>` : ''}
              </button>
              ${heldPrimer ? `<button type="button" class="fs-btn-sm fs-put-back-btn" id="btnCancelHold">放回</button>` : ''}
            ` : `
              <div class="fs-pill-anchor ${pill.ritualSafe > 0 ? 'is-rush' : ''} ${riskCls}" id="fsPillAnchor" data-aura-tier="${auraTier}">
                <div class="fs-pill-bed">
                  <div class="fs-pill-aura" aria-hidden="true"></div>
                  <canvas class="fs-pill-canvas" data-pill-canvas="furnace" width="160" height="160"></canvas>
                </div>
              </div>
            `}

            <div class="fs-fire-anchor" id="fsFireAnchor">
              ${fireInnerHtml}
            </div>

            ${bubbleValid ? `
              <div class="fs-guest-bubble" role="status">
                <img src="${esc(state.guestBubble.portrait)}" alt="" />
                <div><strong>${esc(state.guestBubble.name)}</strong><span>${esc(state.guestBubble.text)}</span></div>
              </div>
            ` : ''}

            ${feedbackValid ? `
              <div class="fs-float-feedback ${state.lastFeedback.tone ? 'tone-' + state.lastFeedback.tone : ''}" id="fsFloatFeedback">
                ${esc(state.lastFeedback.text)}
              </div>
            ` : ''}
          </section>

          ${isBrewing ? renderFurnaceJudgmentHtml(pill, probs, matchedCustomers, bestCust, bestQuote) : ''}
          ${renderStockPanelHtml()}
        </div>
      `;
    }
    lastFreshPinIdx = -1;

    hydrateAllCanvases();
    positionSceneAnchors();
    main.querySelectorAll('.fs-stage-bg').forEach(img => {
      if (!img.complete) img.addEventListener('load', positionSceneAnchors, { once: true });
    });

    document.getElementById('btnFurnaceMouth')?.addEventListener('click', () => {
      if (heldPrimer) {
        commitHeldPrimer();
      } else {
        stockTab = 'materials';
        setTransientFeedback('请先在右侧药匣选取药引', '');
        render();
      }
    });
    document.getElementById('btnCancelHold')?.addEventListener('click', () => {
      heldPrimer = null;
      render();
    });
    const refineBtn = document.getElementById('btnRefine');
    refineBtn?.addEventListener('pointerdown', startHoldRefine);
    refineBtn?.addEventListener('pointerleave', event => {
      if (event.currentTarget && !event.currentTarget.isConnected) return;
      stopHoldRefine();
    });
    refineBtn?.addEventListener('click', () => {
      if (holdRefineDidAuto) {
        holdRefineDidAuto = false;
        return;
      }
      if (isAnticipating) return;
      if (!state.furnace || state.furnace.ended || state.furnace.turn >= 100) return;
      if (state.furnace.safeBuffer > 0) {
        activateSafeBuffer();
      } else if (state.ritualCharge >= 9 && state.furnace.ritualSafe === 0) {
        activateRush();
      } else {
        const curProbs = computeProbs(state.furnace);
        const highRisk = !curProbs.safeRun && curProbs.risk && curProbs.risk.explode >= 0.30;
        if (highRisk && typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.playAnticipation === 'function') {
          isAnticipating = true;
          window.SpotJuice.playAnticipation(140, () => {
            isAnticipating = false;
            refineStep();
          });
        } else {
          refineStep();
        }
      }
    });
    document.getElementById('btnWagerRefine')?.addEventListener('click', refineStep);
    document.getElementById('btnCollect')?.addEventListener('click', collectPill);
    document.getElementById('btnRepeatLastPrimer')?.addEventListener('click', () => {
      if (!state.lastStart) return;
      state.selectedPrimer = state.lastStart.primerId;
      startPill(state.lastStart.tier, false);
    });

    bindStockPanelEvents();
  }

  function renderCounterView() {
    const main = document.getElementById('fsMain');
    const rent = nextRentInfo(state.day);
    const unserved = state.customers.filter(c => !c.fulfilled && !c.breached);
    const pageCount = Math.max(1, Math.ceil(unserved.length / 4));
    counterPage = Math.min(counterPage, pageCount - 1);
    const visibleCustomers = unserved.slice(counterPage * 4, counterPage * 4 + 4);
    const showMarket = !state.tutorial.active || state.tutorial.step >= 2;
    const upgradeAlert = hasAffordableUpgrade();
    const activeGuest = visibleCustomers.find(c => c.cid === selectedGuestId) || null;
    if (selectedGuestId && !activeGuest) selectedGuestId = null;

    const activeGuestMatches = activeGuest
      ? state.rack.map((item, i) => ({ item, i })).filter(x => matchCustomerForPill(activeGuest, x.item))
      : [];

    main.innerHTML = `
      <div class="fs-counter-shell">
        <img class="fs-counter-layer is-bg" src="assets/scene-entry/warm-cinnabar/counter-desktop-open.webp" alt="" draggable="false" />

        <div class="fs-counter-cast">
          ${visibleCustomers.map(c => `
            <button type="button" class="fs-cust-figure ${selectedGuestId === c.cid ? 'is-selected' : ''}" data-guest-pick="${c.cid}" aria-label="查看来客：${esc(c.name)}">
              <img class="fs-cust-portrait" src="${esc(c.portrait)}" alt="${esc(c.name)}" draggable="false" />
            </button>
          `).join('')}
        </div>

        <img class="fs-counter-layer is-fg" src="assets/scene-entry/warm-cinnabar/counter-desktop-front.webp" alt="" draggable="false" />

        <div class="fs-counter-top">
          <div class="fs-seal-slip">
            <span class="fs-seal-stamp">租</span>
            <span>第 <strong>${rent.targetDay}</strong> 天考核交租 · <strong>${rent.amount}</strong> 钱</span>
          </div>
          ${showMarket ? `<div class="fs-market-line">${esc(state.market.text)}</div>` : ''}
        </div>

        <div class="fs-counter-notes">
          ${visibleCustomers.map(c => `
            <button type="button" class="fs-counter-note-btn ${c.kind === 'milestone' ? 'is-milestone' : c.kind === 'treasure' ? 'is-treasure' : ''} ${selectedGuestId === c.cid ? 'is-selected' : ''}" data-guest-pick="${c.cid}">
              <img class="fs-note-art" src="${noteImagePath(c.noteStyle)}" alt="" draggable="false" />
              <span class="fs-note-caption">
                <strong>${esc(c.name)}${c.kind === 'milestone' ? ' [大考]' : c.kind === 'treasure' ? ' [易宝]' : ''}</strong>
                <small>${esc(c.tag)}</small>
              </span>
            </button>
          `).join('') || '<div class="fs-empty-hearth-note">今日来客已悉数接待</div>'}
        </div>

        ${activeGuest ? `
          <aside class="fs-counter-letter" id="fsCounterLetter" aria-label="来客手书">
            <header class="fs-letter-head">
              <strong>${esc(activeGuest.name)}${activeGuest.role ? ` · ${esc(activeGuest.role)}` : ''}</strong>
              <button type="button" class="fs-btn-xs" id="btnCloseLetter">收起</button>
            </header>
            <div class="fs-letter-tag">${esc(activeGuest.tag)}</div>
            ${activeGuest.intro ? `<p class="fs-letter-quote">「${esc(activeGuest.intro)}」</p>` : ''}
            <div class="fs-letter-actions">
              ${activeGuestMatches.map(({ item, i }) => `
                <button type="button" class="fs-choice-btn ${activeGuest.kind === 'treasure' ? 'fs-btn-gold' : 'fs-btn-primary'}" data-guest-sell-rack="${i}">
                  <span><strong>交付：${esc(item.name)}（${item.turn}转）</strong><small>药力 ${pillPotency(item)}</small></span>
                  <strong>${activeGuest.kind === 'final' ? '献丹' : activeGuest.kind === 'treasure' ? '三选一法器' : `+${pillMarketQuote(item, activeGuest)} 钱`}</strong>
                </button>
              `).join('')}
              <button type="button" class="fs-btn-jade" id="btnLetterGoForge">${state.furnace && !state.furnace.ended ? '回炉继续 ›' : '携愿回炉开炼 ›'}</button>
            </div>
          </aside>
        ` : ''}

        <div class="fs-counter-desk">
          <div class="fs-desk-left">
            <button type="button" class="fs-btn-jade" id="btnBackFurnace">回炉 ›</button>
            ${state.rack.map((item, idx) => `
              <button type="button" class="fs-desk-pill-btn" data-desk-sell="${idx}">
                ${esc(item.name)} ${item.turn}转 · ${pillMarketQuote(item)}钱
              </button>
            `).join('')}
          </div>
          <div class="fs-desk-right">
            ${pageCount > 1 ? `<button type="button" id="btnCounterPage">来客 ${counterPage + 1}/${pageCount} · 翻页</button>` : ''}
            <button type="button" id="btnOpenUpgrades">
              丹坊扩建${upgradeAlert ? ' · 可升' : ''}
            </button>
            <button type="button" class="fs-bell-btn" id="btnCounterEndDay">
              <span class="fs-bell-icon" aria-hidden="true"></span>
              <span>敲铃 · 结束今日</span>
            </button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btnBackFurnace').addEventListener('click', () => {
      clearToast();
      selectedGuestId = null;
      state.view = state.furnace && !state.furnace.ended ? 'furnace' : 'room';
      render();
    });
    document.getElementById('btnOpenUpgrades').addEventListener('click', openUpgrades);
    document.getElementById('btnCounterPage')?.addEventListener('click', () => {
      counterPage = (counterPage + 1) % pageCount;
      selectedGuestId = null;
      render();
    });
    document.getElementById('btnCounterEndDay').addEventListener('click', () => endDay(false));

    main.querySelectorAll('[data-guest-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.guestPick;
        selectedGuestId = selectedGuestId === cid ? null : cid;
        render();
      });
    });
    document.getElementById('btnCloseLetter')?.addEventListener('click', () => {
      selectedGuestId = null;
      render();
    });
    document.getElementById('btnLetterGoForge')?.addEventListener('click', () => {
      clearToast();
      selectedGuestId = null;
      state.view = state.furnace && !state.furnace.ended ? 'furnace' : 'room';
      render();
    });
    if (activeGuest) {
      main.querySelectorAll('[data-guest-sell-rack]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.guestSellRack);
          if (state.rack[idx]) sellPillToCustomer(state.rack[idx], activeGuest.cid, idx);
        });
      });
    }
    main.querySelectorAll('[data-desk-sell]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.deskSell);
        if (state.rack[idx]) {
          clearToast();
          selectedRackIndex = idx;
          stockTab = 'products';
          state.view = state.furnace && !state.furnace.ended ? 'furnace' : 'room';
          render();
        }
      });
    });
  }

  function renderModal() {
    const bd = document.getElementById('fsModalBackdrop');
    const el = document.getElementById('fsModal');
    if (!bd || !el) return;
    if (!modal) {
      bd.hidden = true;
      return;
    }
    bd.hidden = false;

    if (modal.type === 'demands') {
      const pill = state.furnace;
      const isBrewing = !!(pill && !pill.ended);
      el.innerHTML = `
        <div class="fs-dock-head">
          <h2>今日客求与行情</h2>
          <button type="button" class="fs-btn-sm" id="btnCloseDemands">合上 ×</button>
        </div>
        <div class="fs-market-line" style="margin-top:8px;">${esc(state.market.text)}</div>
        <div class="fs-choice-list">
          ${state.customers.map(c => {
            const matched = !!(isBrewing && matchCustomerForPill(c, pill));
            const rightText = c.fulfilled
              ? '已成'
              : c.breached
                ? '已退'
                : matched
                  ? (c.kind === 'treasure' ? '可换法器' : `+${pillMarketQuote(pill, c)} 钱`)
                  : (c.kind === 'notice' ? '传讯' : c.kind === 'treasure' ? '易宝' : c.kind === 'milestone' ? '大考' : '待交');
            return `<div class="fs-demand-item ${c.kind === 'treasure' ? 'is-special' : ''} ${c.kind === 'milestone' ? 'is-milestone' : ''} ${matched ? 'is-matched' : ''} ${c.fulfilled || c.breached ? 'is-done' : ''}">
              <div class="fs-demand-meta">
                <strong>${esc(c.name)}</strong>${c.kind === 'milestone' ? ' <small style="display:inline;color:var(--cinnabar);">[大考]</small>' : ''}
                <small>${esc(c.tag)}</small>
              </div>
              <span class="fs-demand-right">${rightText}</span>
            </div>`;
          }).join('')}
        </div>
      `;
      document.getElementById('btnCloseDemands')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'upgrades') {
      const repInfo = repTierInfo(state.rep);
      const slotCost = state.slots < 6 ? SLOT_EXPANSION_COSTS[state.slots] : null;
      const speedCost = state.upgrades.furnaceSpeed < 1 ? 260 : null;
      const plaqueCost = state.upgrades.plaque < 2 ? (state.upgrades.plaque === 0 ? 220 : 520) : null;
      const channelCost = state.upgrades.channel < 3 ? [160, 320, 480][state.upgrades.channel] : null;

      el.innerHTML = `
        <div class="fs-dock-head">
          <h2>丹坊扩建 · 现银 ${state.coins} 钱</h2>
          <span class="fs-subtext">声望 ${state.rep}/10（${repInfo.name}）</span>
        </div>
        <div class="fs-subtext" style="margin-top:4px;">${esc(repInfo.desc)}</div>
        <div class="fs-choice-list">
          <div class="fs-upgrade-group-title">一 · 丹炉与法器槽</div>
          <div class="fs-upgrade-row">
            <div><strong>常驻法器槽（${state.slots}/6）</strong><small>获宝即叠驻炉旁，无需逐炉换装</small></div>
            <button type="button" class="fs-upgrade-btn ${slotCost !== null && state.coins >= slotCost ? 'fs-btn-gold' : ''}" data-up="slot" ${slotCost === null || state.coins < slotCost ? 'disabled' : ''}>${slotCost === null ? '已满6槽' : `${slotCost} 钱`}</button>
          </div>
          <div class="fs-upgrade-row">
            <div><strong>极速丹炉（${state.upgrades.furnaceSpeed ? '2阶' : '1阶'}）</strong><small>催炼 0.26s · 真火延至 7 步</small></div>
            <button type="button" class="fs-upgrade-btn ${speedCost !== null && state.coins >= speedCost ? 'fs-btn-gold' : ''}" data-up="speed" ${speedCost === null || state.coins < speedCost ? 'disabled' : ''}>${speedCost === null ? '已满阶' : `${speedCost} 钱`}</button>
          </div>
          <div class="fs-upgrade-group-title">二 · 门面</div>
          <div class="fs-upgrade-row">
            <div><strong>门面匾额（${state.upgrades.plaque}/2）</strong><small>1阶每日客流增加 · 2阶豪客更常到访</small></div>
            <button type="button" class="fs-upgrade-btn ${plaqueCost !== null && state.coins >= plaqueCost ? 'fs-btn-gold' : ''}" data-up="plaque" ${plaqueCost === null || state.coins < plaqueCost ? 'disabled' : ''}>${plaqueCost === null ? '金字招牌' : `${plaqueCost} 钱`}</button>
          </div>
          <div class="fs-upgrade-group-title">三 · 药引与货源</div>
          <div class="fs-upgrade-row">
            <div><strong>药引货源（${state.upgrades.channel}/3）</strong><small>1阶8类丹 · 2阶6造物 · 3阶进料8折</small></div>
            <button type="button" class="fs-upgrade-btn ${channelCost !== null && state.coins >= channelCost ? 'fs-btn-gold' : ''}" data-up="channel" ${channelCost === null || state.coins < channelCost ? 'disabled' : ''}>${channelCost === null ? '全源畅通' : `${channelCost} 钱`}</button>
          </div>
          <button type="button" id="btnCloseUpgrades">合上</button>
        </div>
      `;
      el.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => buyUpgrade(b.dataset.up)));
      document.getElementById('btnCloseUpgrades')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'tool-pick') {
      if (modal.pendingReplaceTool) {
        const newDef = TOOL_DEFS.find(t => t.id === modal.pendingReplaceTool);
        el.innerHTML = `
          <h2>常驻法器槽已满（${state.slots}/${state.slots}）</h2>
          <p class="fs-subtext">请选择 1 个旧法器替换成 <strong>${esc(newDef?.name)}</strong>：</p>
          <div class="fs-choice-list">
            ${state.equipped.map((id, i) => {
              const oldDef = TOOL_DEFS.find(t => t.id === id);
              const note = oldDef?.description || '';
              return `<button type="button" class="fs-choice-btn" data-rep-idx="${i}">
                <span><strong>替换：${esc(oldDef?.name || id)}</strong><small>${esc(note)}</small></span>
                <span>换入</span>
              </button>`;
            }).join('')}
            <button type="button" class="fs-choice-btn" data-act="skip-tool"><span>保留现有配置（放弃新法器）</span><span></span></button>
          </div>
        `;
        el.querySelectorAll('[data-rep-idx]').forEach(b => b.addEventListener('click', () => replaceToolSlot(Number(b.dataset.repIdx), modal.pendingReplaceTool)));
        el.querySelector('[data-act="skip-tool"]')?.addEventListener('click', finishToolReward);
        return;
      }

      el.innerHTML = `
        <h2>${esc(modal.title)}</h2>
        <div class="fs-subtext">${esc(modal.subtitle)}</div>
        <div class="fs-choice-list">
          ${modal.picks.map(t => {
            const desc = t.description;
            return `<button type="button" class="fs-choice-btn" data-pick-tool="${t.id}">
              <span class="fs-choice-left">
                <img class="fs-tool-icon" src="${toolImagePath(t.id)}" alt="" />
                <span><strong>${esc(t.name)}</strong><small>${esc(desc)}</small></span>
              </span>
              <strong>选取</strong>
            </button>`;
          }).join('')}
        </div>
      `;
      el.querySelectorAll('[data-pick-tool]').forEach(b => b.addEventListener('click', () => pickTool(b.dataset.pickTool)));
      return;
    }

    if (modal.type === 'confirm-end-day') {
      el.innerHTML = `
        <h2>确认今日打烊？</h2>
        <div class="fs-receipt-box">
          ${modal.hints.map(h => `<div>· ${esc(h)}</div>`).join('')}
        </div>
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="fs-btn-primary" id="btnCancelEndDay">返回继续营业</button>
          <button type="button" id="btnConfirmEndDay">确认打烊</button>
        </div>
      `;
      document.getElementById('btnCancelEndDay')?.addEventListener('click', closeModal);
      document.getElementById('btnConfirmEndDay')?.addEventListener('click', () => { closeModal(); endDay(true); });
      return;
    }

    if (modal.type === 'settlement') {
      const s = modal.summary;
      el.innerHTML = `
        <h2>第 ${s.day} 日打烊收据</h2>
        <div class="fs-receipt-box fs-num">
          今日售丹 <strong>${s.sold}</strong> 颗 · 入账 <strong>+${s.earned}</strong> 铜钱
          ${s.rentNotice ? `<br><span class="${s.rentTone === 'bad' ? 'fs-danger-hint' : ''}">${esc(s.rentNotice)}</span>` : ''}
          ${s.bidCount > 0 ? `<br>展架 ${s.bidCount} 件高转货品迎来次日加价竞买` : ''}
        </div>
        ${s.imperialNotice ? `<div class="fs-chronicle-item"><header>来客传讯 · 第 ${state.day} 天</header><div>${esc(s.imperialNotice)}</div></div>` : ''}
        ${s.rumor ? `
          <div class="fs-chronicle-item">
            <header><span>坊间传闻 · ${esc(s.rumor.title)}</span><span>第${s.day}日</span></header>
            <div>${esc(s.rumor.text)}</div>
          </div>
        ` : ''}
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="fs-btn-primary" id="btnCloseSettlementRoom">直入丹房开炉</button>
          <button type="button" id="btnCloseSettlement">迎第 ${state.day} 天新客</button>
        </div>
      `;
      document.getElementById('btnCloseSettlementRoom')?.addEventListener('click', () => {
        clearToast();
        state.view = 'room';
        closeModal();
        render();
      });
      document.getElementById('btnCloseSettlement')?.addEventListener('click', () => {
        closeModal();
      });
      return;
    }

    if (modal.type === 'rent-emergency') {
      const { rent, gap } = modal;
      el.innerHTML = `
        <h2>考核交租 · 现银尚差 ${gap} 钱</h2>
        <div class="fs-subtext">第 ${rent.targetDay} 天须交 ${rent.amount} 钱（现有 ${state.coins} 钱）。可急售展架现货应急补齐：</div>
        <div class="fs-choice-list">
          ${state.rack.map((item, i) => `
            <button type="button" class="fs-choice-btn fs-btn-gold" data-emerg-sell="${i}">
              <span><strong>急售 ${esc(item.name)}（${item.turn}转）</strong><small>药力 ${pillPotency(item)}</small></span>
              <strong>+${pillMarketQuote(item)} 钱</strong>
            </button>
          `).join('')}
          <button type="button" class="fs-choice-btn" id="btnForceEndDay"><span>暂不急售 · 直接记失考并打烊</span><span></span></button>
          <button type="button" class="fs-choice-btn" id="btnCancelRent"><span>返回继续炼丹</span><span></span></button>
        </div>
      `;
      el.querySelectorAll('[data-emerg-sell]').forEach(b => b.addEventListener('click', () => {
        const idx = Number(b.dataset.emergSell);
        const item = state.rack[idx];
        if (!item) return;
        const payout = pillMarketQuote(item);
        state.rack.splice(idx, 1);
        settleSaleCoins(payout, '急售凑租');
        saveState();
        if (state.coins >= rent.amount) {
          closeModal();
          endDay(true);
        } else {
          modal.gap = rent.amount - state.coins;
          render();
          renderModal();
        }
      }));
      document.getElementById('btnForceEndDay')?.addEventListener('click', () => { closeModal(); endDay(true); });
      document.getElementById('btnCancelRent')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'chronicles') {
      el.innerHTML = `
        <h2>坊间旧闻簿</h2>
        <div class="fs-subtext">收录来客境遇与城中坊间杂记</div>
        <div class="fs-choice-list">
          ${state.chronicles.length ? state.chronicles.map(ch => `
            <div class="fs-chronicle-item">
              <header><span>${esc(ch.title)}</span><span>第${ch.day}日</span></header>
              <div>${esc(ch.text)}</div>
            </div>
          `).join('') : '<div class="fs-rack-empty-line">尚无旧闻记录。完成来客悬赏或敲铃日结后自会载入。</div>'}
          <button type="button" id="btnCloseChronicles">合上旧闻簿</button>
        </div>
      `;
      document.getElementById('btnCloseChronicles')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'confirm-reset') {
      el.innerHTML = `
        <h2>确认重开新局？</h2>
        <div class="fs-subtext">当前第 ${state.day} 天进度、法器槽与铜钱记录将被清空，并为你免除渐进引导直接开局。</div>
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="fs-btn-primary" id="btnConfirmReset">确认重开</button>
          <button type="button" id="btnCancelReset">取消返回</button>
        </div>
      `;
      document.getElementById('btnConfirmReset')?.addEventListener('click', () => {
        clearToast();
        state = newGameState(true);
        heldPrimer = null;
        selectedRackIndex = -1;
        selectedGuestId = null;
        saveState();
        closeModal();
        render();
        showToast('已开新局');
      });
      document.getElementById('btnCancelReset')?.addEventListener('click', closeModal);
    }
  }

  function buildPlaytestSummary() {
    const metrics = state.runMetrics || {};
    const endTime = metrics.finishedAt || Date.now();
    const startTime = metrics.startedAt || endTime;
    const durationSec = Math.max(0, Math.round((endTime - startTime) / 1000));
    const endReason = state.finishOutcome === 'win'
      ? 'win'
      : (state.finishReason || ((state.misses || 0) >= 3 ? '累计失考 3 次 · 丹坊封灶' : 'in-progress'));
    return {
      durationSec,
      endDay: state.day,
      endReason,
      furnaceStarts: Number.isFinite(metrics.furnaceStarts) ? metrics.furnaceStarts : (state.stats?.attempts || 0),
      heavySurchargeCount: Number.isFinite(metrics.heavySurchargeCount) ? metrics.heavySurchargeCount : 0,
      draftPicks: Array.isArray(metrics.draftPicks) ? [...metrics.draftPicks] : [],
      day18Coins: metrics.day18Coins !== undefined ? metrics.day18Coins : null
    };
  }

  function downloadPlaytestSummary() {
    const summary = buildPlaytestSummary();
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `nine-turn-alchemy-summary-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('已导出本局试玩摘要 JSON');
    } catch (_) {
      showToast('导出试玩摘要失败，请检查浏览器权限');
    }
  }

  function renderFinishedOverlay() {
    const main = document.getElementById('fsMain');
    const win = state.finishOutcome === 'win';
    main.innerHTML = `
      <div class="fs-modal" style="margin:36px auto;text-align:center;">
          <h2>${win ? '长生仙丹已交付' : state.finishReason || '累计失考 3 次 · 丹坊封灶'}</h2>
        <div class="fs-receipt-box fs-num">
          结余铜钱 <strong>${state.coins}</strong> · 声望 <strong>${state.rep}/10</strong> · 累计售丹 <strong>${state.stats.sold}</strong>
        </div>
        <p class="fs-subtext">常驻法器：${state.equipped.map(id => TOOL_DEFS.find(t => t.id === id)?.name || id).join('、') || '无'}</p>
        <div class="fs-choice-list">
          <button type="button" class="fs-btn-primary" id="btnFinishRestart">再来一局</button>
          <button type="button" id="btnExportPlaytestSummary">导出本局试玩摘要 (JSON)</button>
        </div>
      </div>
    `;
    document.getElementById('btnExportPlaytestSummary')?.addEventListener('click', downloadPlaytestSummary);
    document.getElementById('btnEnterEndless')?.addEventListener('click', () => {
      state.finished = false;
      state.finishOutcome = '';
      state.endless = true;
      state.day = 22;
      state.market = createDailyMarket(state.day, false);
      state.customers = createDailyCustomers(state.day, state.rep, state.market, state.upgrades.plaque, false);
      saveState();
      render();
      showToast('已进入无尽经营模式');
    });
    document.getElementById('btnFinishRestart')?.addEventListener('click', () => {
      clearToast();
      state = newGameState(true);
      heldPrimer = null;
      selectedRackIndex = -1;
      selectedGuestId = null;
      saveState();
      render();
    });
  }

  function render(hitstop = '') {
    renderTopbar();
    if (state.finished) renderFinishedOverlay();
    else if (state.view === 'counter') renderCounterView();
    else if (state.view === 'furnace') renderFurnaceView(hitstop);
    else renderRoomView();

    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.syncAmbience === 'function') {
      const p = state.furnace;
      const brewing = !state.finished && !!(p && !p.ended) && (state.view === 'furnace' || state.view === 'room');
      const rExplode = brewing ? (computeProbs(p).risk?.explode || 0) : 0;
      window.SpotJuice.syncAmbience({ active: brewing, riskExplode: rExplode });
    }
  }

  window.addEventListener('resize', () => {
    if (!state.finished && (state.view === 'room' || state.view === 'furnace')) positionSceneAnchors();
  });

  // 支持从药匣拖曳药包投入炉口（同时保留两下点选：点药包 -> 点炉口）
  window.addEventListener('pointermove', e => {
    if (!dragState) return;
    if (!dragState.dragging && Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 10) {
      dragState.dragging = true;
      state.selectedPrimer = dragState.primerId;
      state.selectedTier = dragState.tier;
      heldPrimer = { primerId: dragState.primerId, tier: dragState.tier, useCredit: false };
      if (state.view === 'room') {
        state.view = 'furnace';
        render();
      } else {
        document.getElementById('btnFurnaceMouth')?.classList.add('is-target-lit');
      }
      const g = document.createElement('div');
      g.className = 'fs-drag-ghost';
      g.innerHTML = `<img src="assets/warm-cinnabar/props/parcel.webp" alt="" /><span>${esc(getPrimerDef(dragState.primerId).name.replace('主引', ''))}</span>`;
      document.body.appendChild(g);
      dragState.ghost = g;
    }
    if (dragState.dragging && dragState.ghost) {
      dragState.ghost.style.left = `${e.clientX}px`;
      dragState.ghost.style.top = `${e.clientY}px`;
    }
  });

  function finishDrag(e) {
    if (!dragState) return;
    const wasDragging = dragState.dragging;
    const ghost = dragState.ghost;
    dragState = null;
    if (ghost) ghost.remove();
    if (!wasDragging) return;
    suppressHerbClickUntil = Date.now() + 260;
    const mouth = document.getElementById('btnFurnaceMouth');
    if (mouth) {
      const r = mouth.getBoundingClientRect();
      if (e.clientX >= r.left - 18 && e.clientX <= r.right + 18 && e.clientY >= r.top - 18 && e.clientY <= r.bottom + 18) {
        commitHeldPrimer();
        return;
      }
    }
    render();
  }

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  document.addEventListener('click', e => {
    if (openMenu && !e.target.closest('.fs-menu-wrap')) {
      openMenu = null;
      renderTopbar();
    }
  });

  // 遵循以点击为主的约束：仅保留基础 Escape（必选法器不可 Escape 取消），不设 Space/Enter 炼丹快捷键
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (heldPrimer) {
      heldPrimer = null;
      render();
      return;
    }
    if (modal) {
      if (modal.type === 'tool-pick') return;
      closeModal();
      render();
      return;
    }
    if (openMenu) {
      openMenu = null;
      renderTopbar();
      return;
    }
    if (selectedGuestId) {
      selectedGuestId = null;
      render();
    }
  });

  preloadCraftFrames();
  state = loadState();
  if (state.pendingReward) {
    modal = { type: 'tool-pick', ...state.pendingReward,
      picks: state.pendingReward.picks.map(id => TOOL_DEFS.find(tool => tool.id === id)).filter(Boolean),
      pendingReplaceTool: null };
  }
  if (state.pendingPill) {
    stockTab = 'products';
    selectedRackIndex = -2;
  }
  window.AlchemyFastSim = {
    getState: () => state,
    refineStep,
    activateRush,
    activateSafeBuffer,
    claimDay1AdTool,
    collectPill,
    quickSellBest,
    startPill,
    commitHeldPrimer,
    endDay: (force = true) => endDay(force),
    buyUpgrade,
    closeModal,
    openUpgrades,
    exportRunSummary: buildPlaytestSummary,
    setView: v => { clearToast(); state.view = v; heldPrimer = null; selectedGuestId = null; render(); },
    reset: (skip = true) => {
      clearToast();
      state = newGameState(skip);
      closeModal();
      openMenu = null;
      heldPrimer = null;
      selectedRackIndex = -1;
      selectedGuestId = null;
      saveState();
      render();
    }
  };
  render();
  if (modal) renderModal();
  else if (!state.finished) checkRepToolMilestone();
  window.addEventListener('pointerup', stopHoldRefine);
  window.addEventListener('pointercancel', stopHoldRefine);
  const entry = document.getElementById('spotEntry');
  const startButton = document.getElementById('spotEntryStart');
  if (entry && startButton) {
    const slotPanel = document.getElementById('spotSlots');
    const slotButton = document.getElementById('spotEntrySlots');
    function updateEntry() {
      try {
        let selectedCorrupt = false;
        startButton.textContent = localStorage.getItem(saveSlotKey()) ? '继续营业' : '开始营业';
        for (const button of entry.querySelectorAll('[data-save-slot]')) {
          const slot = Number(button.dataset.saveSlot);
          let detail = '空存档';
          let corrupt = false;
          const saved = localStorage.getItem(saveSlotKey(slot));
          if (saved) {
            try {
              const data = JSON.parse(saved);
              corrupt = !(data && data.version >= 1 && data.version <= 4 && Number.isInteger(data.day) && Array.isArray(data.customers));
              detail = corrupt ? '存档无法读取' : `第 ${data.day} 天`;
            } catch (_) { corrupt = true; detail = '存档无法读取'; }
          }
          if (slot === activeSaveSlot) selectedCorrupt = corrupt;
          button.textContent = `存档 ${slot} · ${detail}${slot === activeSaveSlot ? ' · 已选择' : ''}`;
          button.setAttribute('aria-pressed', String(slot === activeSaveSlot));
        }
        startButton.disabled = selectedCorrupt;
        if (selectedCorrupt) startButton.textContent = '存档无法读取';
      } catch (_) {
        startButton.textContent = '开始营业';
      }
    }
    updateEntry();
    slotButton?.addEventListener('click', () => {
      slotPanel.hidden = !slotPanel.hidden;
      slotButton.setAttribute('aria-expanded', String(!slotPanel.hidden));
    });
    entry.querySelectorAll('[data-save-slot]').forEach(button => button.addEventListener('click', () => {
      const slot = Number(button.dataset.saveSlot);
      if (!Number.isInteger(slot) || slot < 1 || slot > 3) return;
      activeSaveSlot = slot;
      try { localStorage.setItem(ACTIVE_SLOT_KEY, String(slot)); } catch (_) {}
      closeModal();
      state = loadState();
      heldPrimer = null;
      selectedRackIndex = -1;
      selectedGuestId = null;
      if (state.pendingReward) {
        modal = { type: 'tool-pick', ...state.pendingReward,
          picks: state.pendingReward.picks.map(id => TOOL_DEFS.find(tool => tool.id === id)).filter(Boolean),
          pendingReplaceTool: null };
      }
      render();
      if (modal) renderModal();
      else if (!state.finished) checkRepToolMilestone();
      updateEntry();
    }));
    startButton.addEventListener('click', () => {
      entry.hidden = true;
      const firstAction = document.querySelector('#fsMain button:not([disabled])');
      if (firstAction) firstAction.focus();
    });
  }
})();
