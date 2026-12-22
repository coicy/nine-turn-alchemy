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
  const DAY1_STARTER_POOL = ['ward', 'seal', 'phoenix', 'chain', 'stone', 'lucky', 'hearth_pin', 'pulse_ring', 'cooling_tag', 'market_tag'];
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
    steady: { label: '稳', cls: 'proto-steady', desc: '炸炉率降低 15%，维持概率略高，更容易稳步炼成。' },
    crack: { label: '裂', cls: 'proto-crack', desc: '受损时不会倒退转数；每留下一道伤痕，售价提高 12%。' },
    fierce: { label: '烈', cls: 'proto-fierce', desc: '炸炉率提高 22%；2 转起基础药力提高 12%，且每次成功或大成额外提高 3% 药力。' }
  };

  const PRIMERS = [
    { id: 'warm_wood', name: '热木主引', nature: 'warm', appearance: 'ochre-brown', proto: 'steady', tier: 0, baseCost: 28 },
    { id: 'frost_ice', name: '寒霜主引', nature: 'cool', appearance: 'tin-white', proto: 'crack', tier: 0, baseCost: 28 },
    { id: 'blaze_fire', name: '赤炎主引', nature: 'warm', appearance: 'lead-red', proto: 'fierce', tier: 0, baseCost: 28 },
    { id: 'gold_metal', name: '庚金主引', nature: 'cool', appearance: 'magnetite-black', proto: 'steady', tier: 1, baseCost: 34, potencyMult: 1.08 },
    { id: 'earth_amber', name: '厚土主引', nature: 'neutral', appearance: 'lead-yellow', proto: 'steady', tier: 1, baseCost: 34, potencyMult: 1.08 },
    { id: 'yin_lotus', name: '玄阴主引', nature: 'cool', appearance: 'ochre-violet', proto: 'crack', tier: 1, baseCost: 38, potencyMult: 1.16 },
    { id: 'yang_sun', name: '纯阳主引', nature: 'warm', appearance: 'copper-red', proto: 'fierce', tier: 1, baseCost: 40, potencyMult: 1.20 },
    { id: 'plain_dew', name: '素露主引', nature: 'neutral', appearance: 'plain', proto: 'steady', tier: 1, baseCost: 26 }
  ];

  // 3 位主线贵客各演 2 幕，严格只占第 3/6/9/12/15/18 共 6 天；第 2 幕台词按第 1 幕结果切换。
  const GUEST_VOICE = {
    'special-hua': { portrait: 'assets/warm-cinnabar/hua-mantang.webp', note: 'courier', bubbleGood: '好火候，柱子嗓子有救！', bubbleDmg: '莫伤了丹，台上等着救命', bubbleExplode: '哎呀！这可如何登台？' },
    'special-bai': { portrait: 'assets/warm-cinnabar/bai-xiaoqi.webp', note: 'herbal', bubbleGood: '够猛！再扇旺三分才好', bubbleDmg: '带伤正好试毒，继续！', bubbleExplode: '炸得痛快！再来一炉！' },
    'imperial-gao': { portrait: 'assets/warm-cinnabar/gao-quan.webp', note: 'guard', bubbleGood: '稳当！太医署好写贺表', bubbleDmg: '御前之物切莫留下瘢痕', bubbleExplode: '空匣可不好交旨啊…' }
  };
  const MILESTONE_DAY_MAP = {
    3: { arcId: 'special-hua', stage: 1, minTurn: 4, mult: 1.55, intro: '今晚万寿堂会顶场，急求压咳好丹！' },
    6: { arcId: 'special-bai', stage: 1, minTurn: 5, mult: 1.65, intro: '别人怕丹毒，只管把火扇猛些给我练胆！' },
    9: { arcId: 'imperial-gao', stage: 1, minTurn: 6, mult: 1.75, intro: '九日过去，杂家来替司礼监瞧瞧火候——掌柜可有像样的现货？' },
    12: { arcId: 'special-hua', stage: 2, minTurn: 7, mult: 1.85, intro: '' },
    15: { arcId: 'special-bai', stage: 2, minTurn: 8, mult: 1.95, intro: '' },
    18: { arcId: 'imperial-gao', stage: 2, minTurn: 10, mult: 2.15, intro: '' }
  };
  for (const m of Object.values(MILESTONE_DAY_MAP)) Object.assign(m, GUEST_VOICE[m.arcId]);
  const MILESTONE_ARC_IDS = ['special-hua', 'special-bai', 'imperial-gao'];

  // 3 位专属换宝客：入池日、专属法器流派、补位流派（流派取自 economy.js 的 school 分类）。
  const TREASURE_GUESTS = [
    { id: 'special-jiao', name: '焦半仙', portrait: 'assets/warm-cinnabar/jiao-banxian.webp', note: 'recluse', joinDay: 2, schools: ['scar', 'overload'], fill: ['shared'] },
    { id: 'special-qin', name: '秦玉蝉', portrait: 'assets/warm-cinnabar/qin-yuchan.webp', note: 'guard', joinDay: 4, schools: ['stable', 'shared'], fill: ['all'] },
    { id: 'special-cui', name: '崔抱卷', portrait: 'assets/warm-cinnabar/cui-baojuan.webp', note: 'scholar', joinDay: 7, schools: ['business'], fill: ['shared', 'overload'] }
  ];
  const NOTICE_TEXT_EMPEROR = '皇帝正在收集长生的仙丹。炼制的轮转，丹药的药力都有很高的要求，你可得注意些。';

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
    { id: 'm_cool', text: '寒丹紧缺 · 寒丹 +50%', detail: '今日行情：寒性丹药紧缺，售出寒丹时售价提高 50%。', match: p => !p.craftKind && p.nature === 'cool', badge: '↑50%', bonus: 0.50 },
    { id: 'm_warm', text: '军驿急征热丹 · 热丹 +45%', detail: '今日行情：军驿急征热性丹药，售出热丹时售价提高 45%。', match: p => !p.craftKind && p.nature === 'warm', badge: '↑45%', bonus: 0.45 },
    { id: 'm_scar', text: '重金收裂丹 · 伤痕 +60%', detail: '今日行情：药商重金收购带伤痕的丹药，售出时售价提高 60%。', match: p => (p.scars || 0) > 0, badge: '裂↑', bonus: 0.60 },
    { id: 'm_high', text: '豪客追捧高转 · 10转+ +60%', detail: '今日行情：豪客追捧高转丹药，售出 10 转及以上丹药时售价提高 60%。', match: p => (p.turn || 1) >= 10, badge: '高转↑', bonus: 0.60 },
    { id: 'm_craft', text: '权贵急收丹器 · 丹器 +80%', detail: '今日行情：权贵急收丹器，售出丹器时售价提高 80%。', match: p => !!p.craftKind, badge: '↑80%', bonus: 0.80 }
  ];

  // 与 V220 scene-projection.js 一致的温暖金石炉前投影坐标
  const FURNACE_PROJ = {
    ox: 0.22, oy: 0.52,
    mouth: { x: 184 / 1254, y: 453 / 1254, w: 373 / 1254, h: 119 / 1254 },
    fire: { x: 263 / 1254, y: 824 / 1254, w: 209 / 1254, h: 105 / 1254 },
    pill: { x: 372 / 1254, y: 526 / 1254 },
    shoulder: { x: 540 / 1254, y: 635 / 1254 },
    pillDia: 80 / 1254,
    bodyRight: 650 / 1254
  };

  const TOOL_SCHOOL_MAP = Object.fromEntries(
    ((Economy && Array.isArray(Economy.TOOL_DEFS)) ? Economy.TOOL_DEFS : []).map(t => [t.id, t.school])
  );
  const SCHOOL_LABELS = { shared: '通用', stable: '稳炉', overload: '险炉', scar: '伤痕', business: '商道' };

  let state = null;
  let lastRefineAt = 0;
  let refineCooldownMs = 0;
  let modal = null;
  let openMenu = null;        // null | 'more'
  let stockTab = 'materials'; // 'materials' | 'products'
  let heldPrimer = null;      // null | { primerId, tier, useCredit }
  let counterPage = 0;
  let selectedRackIndex = -1; // -1 when none
  let selectedCounterPillIdx = -1; // 前堂桌面就地选中待售的成丹索引
  let selectedToolId = null;  // 炉前左侧法器栏点击弹出说明
  let oddsDetailOpen = false;
  let selectedGuestId = null;
  let compendiumTab = 'demands'; // 'demands' | 'tools' | 'chronicles'
  let lastCollectedFinalBanner = null;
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

  let lastRenderedView = '';

  function resetJuiceEffects() {
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.resetEffects === 'function') {
      window.SpotJuice.resetEffects();
    }
  }

  function syncJuiceAudioPrefs() {
    if (typeof window !== 'undefined' && window.SpotJuice) {
      if (typeof window.SpotJuice.setAudioPrefs === 'function') {
        window.SpotJuice.setAudioPrefs({
          sfx: state?.soundEnabled !== false,
          ambience: state?.ambienceEnabled !== false,
          bgm: state?.bgmEnabled !== false
        });
      } else if (typeof window.SpotJuice.setSoundEnabled === 'function') {
        window.SpotJuice.setSoundEnabled(!(state && state.soundEnabled === false));
      }
    }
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
      if (kind === 'big' || kind === 'immortal_pill' || kind === 'ending_win') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      } else if (kind === 'explode' || kind === 'ending_lose' || kind === 'inspector_warn') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(kind === 'sell' ? 660 : kind === 'ui_click' ? 520 : 380, now);
        gain.gain.setValueAtTime(kind === 'ui_click' || kind === 'paper' ? 0.02 : 0.045, now);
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

  function natureName(nature) {
    return ({ warm: '热性', cool: '寒性', neutral: '平性' })[nature] || '';
  }

  function formatCustomerDetail(c) {
    if (!c) return '';
    if (c.kind === 'final') return `终考交付：需单枚 ${c.minTurn} 转及以上且药力达到 ${c.minValue} 及以上的长生仙丹。`;
    if (c.kind === 'treasure') return `换宝客：交付 ${c.minTurn} 转及以上丹药，可三选一换取常驻法器。`;
    const natLabel = (natureName(c.nature) || '任意') + '丹药';
    if (c.kind === 'milestone' || c.arcId || String(c.cid || '').startsWith('milestone-')) {
      const bonus = c.traitBonus || 20;
      const traitNote = c.traitRule === 'unscarred'
        ? `（无伤痕另赏 ${bonus} 钱）`
        : c.traitRule === 'scarred'
          ? `（带伤痕或高险另赏 ${bonus} 钱）`
          : c.traitRule === 'highRisk'
            ? `（热性/7转+/高险另赏 ${bonus} 钱）`
            : c.traitRule === 'highTurn'
              ? `（5转+另赏 ${bonus} 钱）`
              : '';
      const pct = Math.round((c.mult || (1 + (c.bonusRate || 0.5))) * 100);
      return `贵客求丹 · 高价加声望：需 ${c.minTurn} 转及以上${natLabel}${traitNote}，成交按 ${pct}% 计价（不封顶）。${c.nature === 'neutral' ? '平性可选素露或厚土，需药引货源一阶。' : ''}`;
    }
    if (c.isCraftBuyer || String(c.cid || '').startsWith('craft-buyer-')) {
      return `收丹器：收购丹器或 ${c.minTurn} 转及以上丹药，成交售价提高 ${Math.round((c.bonusRate || 0.4) * 100)}%${c.kind === 'demand' ? `（计价药力上限 ${Math.max(80, c.minValue || 0) * 3}）` : '（不封顶）'}。`;
    }
    if (c.kind === 'rich') {
      return `豪客收购任意 ${c.minTurn} 转及以上丹药，成交售价提高 ${Math.round((c.bonusRate || 0) * 100)}%（不封顶）。`;
    }
    const bonusPct = Math.round((c.bonusRate || 0) * 100);
    if (c.fixedMinPayout) {
      return `收购${natLabel}，药力需达到 ${c.minValue} 以上，成交保底赏 ${c.fixedMinPayout} 钱（售价提高 ${bonusPct}%）。`;
    }
    return `收购${natLabel}，药力需达到 ${c.minValue} 以上，成交售价提高 ${bonusPct}%。`;
  }

  function repTierInfo(rep, day = 4) {
    const heavyUnlocked = day >= 4;
    if (rep <= 2) return { name: '门可罗雀', mult: 0.8, richBonus: -1, primerDisc: 1, desc: heavyUnlocked ? '豪客不再登门，来客出价压低 20%，铺中暂停供应灵材。' : '豪客不再登门，来客出价压低 20%。' };
    if (rep <= 5) return { name: '小本立足', mult: 1.0, richBonus: 0.1, primerDisc: 1, desc: '来客正常登门，按基准价收购。' };
    if (rep <= 8) return { name: '远近闻名', mult: 1.2, richBonus: 0.35, primerDisc: 0.9, desc: heavyUnlocked ? '售价提高 20%，进购灵材享 9 折，更容易遇到豪客。' : '售价提高 20%，更容易遇到豪客。' };
    return { name: '名震京畿', mult: 1.4, richBonus: 0.6, primerDisc: 0.85, desc: heavyUnlocked ? '售价提高 40%，豪客明显增多，进购灵材享 85 折。' : '售价提高 40%，豪客明显增多。' };
  }

  function createDailyMarket(day, tutorialActive) {
    if (tutorialActive && day === 1) return MARKETS[0];
    const pool = day < 5 ? MARKETS.slice(0, 4) : MARKETS;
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

  function customerSortRank(c) {
    if (!c) return 9;
    if (c.kind === 'final' || c.cid === 'imperial-final') return 0;
    if (c.kind === 'milestone') return 1;
    if (c.kind === 'treasure') return 2;
    return 3;
  }

  function sortCustomerQueue(list) {
    return list
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => (customerSortRank(a.item) - customerSortRank(b.item)) || (a.idx - b.idx))
      .map(x => x.item);
  }

  function treasureMinTurnForDay(day) {
    if (day <= 5) return 4;
    if (day <= 10) return 6;
    if (day <= 15) return 8;
    return 10;
  }

  function pickTreasureGuestForDay(day, treasureSeenDay = {}) {
    if (day === 2) return TREASURE_GUESTS[0];
    const eligible = TREASURE_GUESTS.filter(g => day >= (g.joinDay || 2));
    if (!eligible.length) return TREASURE_GUESTS[0];
    const unseen = eligible.filter(g => !(treasureSeenDay[g.id] > 0));
    if (unseen.length > 0) {
      return unseen[Math.floor(Math.random() * unseen.length)];
    }
    const minDay = Math.min(...eligible.map(g => treasureSeenDay[g.id] || 0));
    const oldest = eligible.filter(g => (treasureSeenDay[g.id] || 0) === minDay);
    return oldest[Math.floor(Math.random() * oldest.length)];
  }

  function treasureGuestIntro(g, treasureMet = {}, reqTurn = 4) {
    const met = Boolean(treasureMet && treasureMet[g.id]);
    if (g.id === 'special-jiao') {
      return met
        ? '后山古窑新出几件压箱底的物件，照旧来换你一炉高转好丹！'
        : `铜鹤做旧差个实心药胎！有 ${reqTurn} 转及以上的丹药，拿来换老道一件秘藏法器。`;
    }
    if (g.id === 'special-qin') {
      return met
        ? '近日府里侍疾与城南铺契事多，再借掌柜一炉好丹，私库法器任择其一。'
        : `侯府私库藏着几件老辈炉具法器，今日特来以宝换取 ${reqTurn} 转及以上成丹。`;
    }
    return met
      ? '挂名分润的买卖讲究细水长流，衙门秘藏的法器照旧换你一炉好丹。'
      : `下官经手契书顺道收罗了几件炉前法器，若有 ${reqTurn} 转及以上成丹，不妨交换。`;
  }

  function createMilestoneCustomer(day, milestoneArcs = {}) {
    const m = MILESTONE_DAY_MAP[day];
    if (!m) return null;
    const arc = Catalog?.specialArcs?.[m.arcId];
    const stg = arc?.stages?.[m.stage];
    const reqVal = Math.round(90 + day * 28);
    const nature = stg?.preferredNature || null;
    const natStr = natureName(nature);
    const traitHint = stg?.traitRule === 'unscarred'
      ? '无伤加赏'
      : stg?.traitRule === 'scarred'
        ? '带裂加赏'
        : stg?.traitRule === 'highRisk'
          ? '猛火/高险加赏'
          : stg?.traitRule === 'highTurn'
            ? '高转加赏'
            : '';
    const s1Result = milestoneArcs?.[m.arcId]?.stage1Result || 'none';
    let intro = m.intro || stg?.pending || '';
    if (m.stage === 2) {
      if (s1Result === 'done' && stg?.prevCompleted) {
        intro = `${stg.prevCompleted}\n${stg.pending || ''}`.trim();
      } else if (s1Result === 'fail' && stg?.prevFailed) {
        intro = `${stg.prevFailed}\n${stg.pending || ''}`.trim();
      } else {
        intro = stg?.pending || intro;
      }
    }
    return {
      cid: `milestone-${day}`,
      name: arc?.name || m.arcId,
      role: arc?.role || '贵客',
      portrait: m.portrait,
      noteStyle: m.note,
      kind: 'milestone',
      arcId: m.arcId,
      arcStage: m.stage,
      orderName: stg?.orderName || '贵客急单',
      tag: `${stg?.orderName || '贵客求丹'} · ${natStr}${m.minTurn}转+${traitHint ? ' · ' + traitHint : ''}`,
      intro,
      nature,
      minValue: reqVal,
      minTurn: m.minTurn,
      mult: m.mult,
      bonusRate: Number((m.mult - 1).toFixed(2)),
      traitRule: stg?.traitRule || null,
      traitBonus: stg?.traitBonus || 24,
      bubbleGood: m.bubbleGood,
      bubbleDmg: m.bubbleDmg,
      bubbleExplode: m.bubbleExplode,
      completedText: stg?.completed || '',
      traitReactionText: stg?.traitReaction || '',
      journalDone: stg?.journalDone || `${arc?.name || ''}取走了满意的${stg?.orderName || '丹药'}。`,
      journalFailed: stg?.journalFailed || `${arc?.name || ''}未能按期求得${stg?.orderName || '丹药'}，悄然离去。`,
      journalSkipped: stg?.journalSkipped || `${arc?.name || ''}之单被他单截胡跳过，只留下一段坊间传闻。`,
      fulfilled: false,
      breached: false
    };
  }

  function createDailyCustomers(day, rep, market, plaqueLevel, tutorialActive, extraOpts = {}) {
    const tier = repTierInfo(rep);
    if (tutorialActive && day === 1) {
      return [
        {
          cid: 'cust-1-0',
          name: '张员外',
          portrait: COMMON_CUSTOMERS[0].portrait,
          noteStyle: COMMON_CUSTOMERS[0].note,
          kind: 'demand',
          tag: '热丹 ≥60 · 赏 75 钱',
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
    const milestone = createMilestoneCustomer(day, extraOpts?.milestoneArcs);
    if (milestone) list.push(milestone);

    const commonCount = milestone ? (plaqueLevel >= 1 ? 3 : 2) : (plaqueLevel >= 1 ? 4 : 3);
    const baseReq = Math.round(55 + day * 18 + plaqueLevel * 20);
    const commonPool = (day >= 5 && market?.id !== 'm_craft') ? COMMON_CUSTOMERS : COMMON_CUSTOMERS.slice(0, 4);
    for (let i = 0; i < commonCount; i++) {
      // 第五天把器铺掌柜放在普通客的最后一位，丹器行情日由专席接待。
      const c = day === 5 && market?.id !== 'm_craft' && i === commonCount - 1
        ? COMMON_CUSTOMERS[4] : commonPool[(day + i) % commonPool.length];
      const isArtificer = c.id === 'artificer';
      const isRich = !isArtificer && rep > 2 && i === commonCount - 1 && (Math.random() < 0.35 + tier.richBonus + plaqueLevel * 0.15);
      const wantCool = (day + i) % 3 === 1;
      const wantWarm = (day + i) % 3 === 0;
      const nature = (isRich || isArtificer) ? null : (wantCool ? 'cool' : wantWarm ? 'warm' : null);
      const minTurn = (isRich || isArtificer) ? Math.min(15, 4 + Math.floor(day / 2)) : 1;
      const minValue = Math.round(baseReq * (isRich ? 1.35 : 0.9 + i * 0.15));
      const bonusRate = Number((isRich ? 0.40 + plaqueLevel * 0.08 : isArtificer ? 0.35 : 0.25 + (i === 0 ? 0.10 : 0)).toFixed(2));
      const pctStr = `+${Math.round(bonusRate * 100)}%`;
      const tag = isArtificer
        ? `收丹器或 ${minTurn}转+丹 · ${pctStr}`
        : isRich
          ? `豪客 · 任意${minTurn}转+ (${pctStr})`
          : `${nature === 'cool' ? '寒丹' : nature === 'warm' ? '热丹' : '任意丹'} ≥${minValue} · ${pctStr}`;
      list.push({
        cid: `cust-${day}-${i}`,
        name: c.name,
        portrait: c.portrait,
        noteStyle: c.note,
        kind: isRich ? 'rich' : 'demand',
        isCraftBuyer: isArtificer,
        tag,
        nature,
        minValue,
        minTurn,
        bonusRate,
        fulfilled: false
      });
    }

    const lastTD = Number.isFinite(extraOpts?.lastTreasureDay) ? extraOpts.lastTreasureDay : 0;
    const dayGap = day - lastTD;
    const spawnTreasure = day === 2 || (day >= 4 && day <= 20 && (dayGap >= 3 || (dayGap === 2 && Math.random() < 0.5)));
    if (spawnTreasure) {
      const g = pickTreasureGuestForDay(day, extraOpts?.treasureSeenDay);
      const reqTurn = treasureMinTurnForDay(day);
      list.push({
        cid: `treasure-${day}`,
        treasureId: g.id,
        name: g.name,
        portrait: g.portrait,
        noteStyle: g.note,
        kind: 'treasure',
        tag: `以丹换法器 · ${reqTurn}转+`,
        intro: treasureGuestIntro(g, extraOpts?.treasureMet, reqTurn),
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
        isCraftBuyer: true,
        tag: '收丹器或 9 转+丹 · +40%',
        nature: null,
        minValue: 100,
        minTurn: 9,
        bonusRate: 0.40,
        fulfilled: false
      });
    }
    if (day === 21) list.unshift({
      cid: 'imperial-final', name: '宫廷使者', portrait: COMMON_CUSTOMERS[0].portrait,
      noteStyle: COMMON_CUSTOMERS[0].note, kind: 'final',
      tag: `长生仙丹 · ${FINAL_TURN_REQ}转及以上 · 药力${FINAL_POTENCY_REQ}及以上`, nature: null,
      minValue: FINAL_POTENCY_REQ, minTurn: FINAL_TURN_REQ, bonusRate: 0, fulfilled: false
    });
    return sortCustomerQueue(list);
  }

  function newGameState(skipTutorial = false) {
    if (typeof window !== 'undefined' && window.OpeningSequence && typeof window.OpeningSequence.reset === 'function') {
      window.OpeningSequence.reset();
    }
    const tutorialActive = !skipTutorial;
    const market = createDailyMarket(1, tutorialActive);
    const milestoneArcs = {
      'special-hua': { stage1Result: 'none', stage2Result: 'none' },
      'special-bai': { stage1Result: 'none', stage2Result: 'none' },
      'imperial-gao': { stage1Result: 'none', stage2Result: 'none' }
    };
    const treasureMet = { 'special-jiao': false, 'special-qin': false, 'special-cui': false };
    const treasureSeenDay = { 'special-jiao': 0, 'special-qin': 0, 'special-cui': 0 };
    return {
      version: 4,
      view: 'furnace',
      day: 1,
      soundEnabled: true,
      ambienceEnabled: true,
      bgmEnabled: true,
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
      oldTalismanUsed: false,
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
      heavyUnlockNotified: false,
      heavyUnlockBanner: false,
      craftUnlockNotified: false,
      craftUnlockBanner: false,
      selectedPrimer: 'warm_wood',
      primerTab: 'pill',
      selectedTier: 'regular',
      equipped: [],
      discoveredTools: [],
      slots: 3,
      upgrades: {
        furnaceSpeed: 0,
        plaque: 0,
        channel: 0
      },
      rack: [],
      market,
      customers: createDailyCustomers(1, 5, market, 0, tutorialActive, { milestoneArcs, treasureSeenDay, lastTreasureDay: 0, treasureMet }),
      banners: [],
      milestoneArcs,
      treasureMet,
      treasureSeenDay,
      lastTreasureDay: 0,
      furnace: null,
      lastTriggeredTools: [],
      guestBubble: null,
      lastFeedback: { text: '', tone: '', until: 0 },
      todaySummary: { earned: 0, sold: 0, spent: 0, otherIncome: 0, openingRep: 5 },
      lastDaySummary: null,
      chronicles: [],
      tutorialDone: !tutorialActive,
      tutorial: {
        active: tutorialActive,
        step: tutorialActive ? '0' : 'done',
        startedAt: Date.now(),
        step5Dismissed: false,
        secondFurnaceExploded: false,
        seenBrokeTip: false,
        seenExplodeTip: false
      },
      uiHints: { holdUses: 0, seenYuanReturn: false },
      stats: { attempts: 0, sold: 0, explosions: 0, maxTurn: 1 },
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
        if (raw.view === 'room' || !['furnace', 'counter'].includes(raw.view)) raw.view = 'furnace';
        raw.rack = Array.isArray(raw.rack) ? raw.rack : [];
        if (raw.pendingPill && typeof raw.pendingPill === 'object') {
          raw.rack.push(raw.pendingPill);
        }
        delete raw.pendingPill;
        delete raw.bidCount;
        delete raw.endless;
        delete raw.lastExplodeDamp;

        raw.banners = Array.isArray(raw.banners) ? raw.banners : [];
        const migratedNotices = raw.customers.filter(c => c && c.kind === 'notice' && !c.fulfilled);
        for (const nc of migratedNotices) {
          if (!raw.banners.some(b => b.id === nc.cid)) {
            raw.banners.push({
              id: nc.cid,
              speaker: nc.name || '告示',
              title: nc.tag || '坊间告示',
              portrait: (nc.portrait && LEGACY_PORTRAIT_UPGRADE[nc.portrait]) || nc.portrait || 'assets/warm-cinnabar/scholar.webp',
              text: nc.intro || nc.tag || '',
              recorded: false
            });
          }
        }
        raw.customers = sortCustomerQueue(raw.customers.filter(c => c && c.kind !== 'notice'));

        raw.chronicles = Array.isArray(raw.chronicles) ? raw.chronicles : [];
        raw.todaySummary = raw.todaySummary || { earned: 0, sold: 0 };
        if (!Number.isFinite(raw.todaySummary.spent)) {
          Object.assign(raw.todaySummary, { spent: 0, otherIncome: 0, openingRep: raw.rep, partial: true });
        }
        raw.lastTriggeredTools = Array.isArray(raw.lastTriggeredTools) ? raw.lastTriggeredTools : [];
        if (raw.soundEnabled === undefined) raw.soundEnabled = true;
        if (raw.ambienceEnabled === undefined) raw.ambienceEnabled = true;
        if (raw.bgmEnabled === undefined) raw.bgmEnabled = true;
        if (!raw.primerTab) raw.primerTab = 'pill';
        if (raw.day1AdToolClaimed === undefined) raw.day1AdToolClaimed = raw.day > 2;
        if (raw.oldTalismanUsed === undefined) raw.oldTalismanUsed = raw.day > 1;
        if (raw.furnace && typeof raw.furnace === 'object') {
          if (raw.furnace.quenched === undefined) raw.furnace.quenched = false;
          if (raw.furnace.scorchedEdge === undefined) raw.furnace.scorchedEdge = false;
        }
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
        if (raw.heavyUnlockNotified === undefined) raw.heavyUnlockNotified = raw.day >= 5;
        if (raw.heavyUnlockBanner === undefined) raw.heavyUnlockBanner = false;
        if (raw.craftUnlockNotified === undefined) raw.craftUnlockNotified = raw.day >= 6;
        if (raw.craftUnlockBanner === undefined) raw.craftUnlockBanner = false;
        raw.equipped = Array.isArray(raw.equipped) ? raw.equipped : [];
        raw.discoveredTools = Array.isArray(raw.discoveredTools) ? [...new Set([...raw.discoveredTools, ...raw.equipped])] : [...raw.equipped];

        if (!raw.milestoneArcs || typeof raw.milestoneArcs !== 'object') raw.milestoneArcs = {};
        for (const arcId of MILESTONE_ARC_IDS) {
          if (!raw.milestoneArcs[arcId] || typeof raw.milestoneArcs[arcId] !== 'object') {
            raw.milestoneArcs[arcId] = { stage1Result: 'none', stage2Result: 'none' };
          } else {
            raw.milestoneArcs[arcId].stage1Result = raw.milestoneArcs[arcId].stage1Result || 'none';
            raw.milestoneArcs[arcId].stage2Result = raw.milestoneArcs[arcId].stage2Result || 'none';
          }
        }
        if (!raw.treasureMet || typeof raw.treasureMet !== 'object') raw.treasureMet = {};
        if (!raw.treasureSeenDay || typeof raw.treasureSeenDay !== 'object') raw.treasureSeenDay = {};
        for (const tg of TREASURE_GUESTS) {
          if (raw.treasureMet[tg.id] === undefined) raw.treasureMet[tg.id] = false;
          if (!Number.isFinite(raw.treasureSeenDay[tg.id])) raw.treasureSeenDay[tg.id] = 0;
        }
        if (!Number.isFinite(raw.lastTreasureDay)) raw.lastTreasureDay = raw.day >= 2 ? 2 : 0;

        if (!raw.tutorial || typeof raw.tutorial !== 'object') {
          raw.tutorial = { active: false, step: 'done', step5Dismissed: false, secondFurnaceExploded: false, seenBrokeTip: false, seenExplodeTip: false };
        }
        if (typeof raw.tutorial.step === 'number') {
          if (!raw.tutorial.active || raw.day > 3) {
            raw.tutorial.active = false;
            raw.tutorial.step = 'done';
          } else if (raw.day === 3) {
            raw.tutorial.step = '6';
          } else if (raw.day === 2) {
            raw.tutorial.step = '4';
          } else if (raw.tutorial.step === 1) {
            raw.tutorial.step = raw.furnace && !raw.furnace.ended ? (raw.tutorial.p1ReadySell ? '1C' : '1B') : raw.rack.length > 0 ? '1D' : '1A';
          } else if (raw.tutorial.step === 2) {
            raw.tutorial.step = !raw.day1AdToolClaimed ? '2A' : '2B';
          } else if (raw.tutorial.step === 3) {
            raw.tutorial.step = '3';
          } else {
            raw.tutorial.step = '4';
          }
        }
        if (raw.day > 3 && raw.tutorial.active) {
          raw.tutorial.active = false;
          raw.tutorial.step = 'done';
        }
        if (raw.tutorialDone === undefined) raw.tutorialDone = !raw.tutorial.active;
        if (raw.tutorial.step5Dismissed === undefined) raw.tutorial.step5Dismissed = false;
        if (raw.tutorial.secondFurnaceExploded === undefined) raw.tutorial.secondFurnaceExploded = false;

        raw.stats = raw.stats || { attempts: 0, sold: 0, explosions: 0 };
        if (!Number.isFinite(raw.stats.maxTurn)) {
          raw.stats.maxTurn = Math.max(1, raw.furnace?.turn || 1, ...raw.rack.map(p => p?.turn || 1));
        }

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
        raw.market = MARKETS.find(market => market.id === raw.market?.id) || MARKETS[0];
        for (const c of raw.customers) {
          if (c && LEGACY_PORTRAIT_UPGRADE[c.portrait]) c.portrait = LEGACY_PORTRAIT_UPGRADE[c.portrait];
          if (c && !c.noteStyle) c.noteStyle = 'merchant';
          if (c.kind === 'milestone' && c.arcStage === 2 && !c.nature &&
              Catalog?.specialArcs?.[c.arcId]?.stages?.[2]?.preferredNature === 'neutral') {
            c.nature = 'neutral';
            c.tag = createMilestoneCustomer(raw.day, raw.milestoneArcs)?.tag || c.tag;
          }
        }
        return raw;
      }
    } catch (_) {}
    return newGameState(false);
  }

  let storageWarned = false;

  function requestCloudSaveSync(force = false) {
    try {
      const platform = window.AlchemySavePlatform;
      if (platform && typeof platform.requestCloudSync === 'function') {
        return platform.requestCloudSync(activeSaveSlot, state, { force });
      }
    } catch (_) {}
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }

  function saveState() {
    try {
      state.savedAt = Date.now();
      const serialized = JSON.stringify(state);
      localStorage.setItem(saveSlotKey(), serialized);
      try {
        window.AlchemySavePlatform?.writeLocalMirror?.(activeSaveSlot, serialized);
      } catch (_) {}
      return true;
    } catch (_) {
      if (!storageWarned) {
        storageWarned = true;
        showToast('存档未能保存，请检查浏览器存储空间或权限');
      }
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
    if (!state.market || !isTutorialStageAtLeast2()) return false;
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
    let cost = tier === 'heavy' ? Math.round(base * 4.2) : base;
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

  function isFinalQualified(pill) {
    return !!(pill && (pill.turn || 1) >= FINAL_TURN_REQ && pillPotency(pill) >= FINAL_POTENCY_REQ);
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

    let successW = 49 + (hasTool('stone') ? 16 : 0) + (pill.marketTagActive ? 6 : 0) + (hasTool('broken_link') && pill.brokenLinkBoost ? 10 : 0);
    let bigW = 8.2 + (hasTool('lucky') ? 14 : 0) + (pill.marketTagActive ? 6 : 0);
    let holdW = 25 + (pill.proto === 'steady' ? 5 : 0);
    let damageW = 8.2 + (pill.proto === 'crack' ? 4 : 0);
    const safeRun = (pill.ritualSafe || 0) > 0 || (pill.safeBuffer || 0) > 0;
    const total = successW + bigW + holdW + damageW;
    const surv = safeRun ? 1 : 1 - explode;

    let protection = null;
    if (!safeRun) {
      if (hasTool('seal') && (pill.toolUses.seal || 0) < 2) protection = { source: 'seal', outcome: 'damage', label: '镇炉印可抵挡本次炸炉，改为受损' };
      else if (hasTool('phoenix') && (pill.toolUses.phoenix || 0) < 2) protection = { source: 'phoenix', outcome: 'hold', label: '返生鼎符可抵挡本次炸炉，但药力降至 88%' };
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

  function calcBaseValue(turn, quality, factor = 1, tier = 'regular', proto = 'steady', refineCount = 0) {
    const t = turn - 1;
    const heavyMult = 1 + (HEAVY_POTENCY_MULT - 1) * Math.min(1, Math.max(0, refineCount) / 6);
    const tierMult = tier === 'free_grass' ? 0.62 : tier === 'heavy' ? heavyMult : 1.0;
    const protoMult = proto === 'fierce' && turn > 1 ? 1.12 : 1.0;
    return Math.round((24 + 9 * t + 2.4 * t * t + 0.09 * t * t * t) * (1 + quality * 0.08) * factor * tierMult * protoMult);
  }

  function pillMarketQuote(pill, customer = null) {
    if (!pill) return 0;
    const gross = pillPotency(pill);
    const isOrdinaryDemand = customer && customer.kind === 'demand' && !customer.arcId && !String(customer.cid || '').startsWith('milestone-');
    const effectiveGross = isOrdinaryDemand
      ? Math.min(gross, Math.max(80, customer.minValue || 0) * 3)
      : gross;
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

    let total = Math.round(effectiveGross * 0.58 * (1 + addBonus) * repMult);
    if (ordinarySale) {
      if (customer.kind === 'milestone' && customer.traitRule && traitMatches(customer.traitRule, pill)) {
        total += customer.traitBonus || 24;
      }
      if (hasTool('medicine_seal') && effectiveGross > customer.minValue) {
        total += Math.round((effectiveGross - customer.minValue) * 0.58 * 0.18);
      }
      if (hasTool('ash_contract') && (pill.riskPeak || 0) >= 0.45 && effectiveGross > customer.minValue) {
        total += Math.round((effectiveGross - customer.minValue) * 0.58 * 0.15);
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
      playTone('ui_deny');
      showToast('炉中尚有丹药，请先收丹或炼完本炉');
      return false;
    }
    const primer = getPrimerDef(state.selectedPrimer);
    if (tier === 'heavy' && !primer.isCraft) {
      if (state.day < 4) {
        playTone('ui_deny');
        showToast('第 4 天起方开放灵材');
        return false;
      }
      if (state.rep <= 2) {
        playTone('ui_deny');
        showToast('声望过低，药商暂停供应灵材');
        return false;
      }
    }
    if (tier === 'free_grass' && state.freeGrassUsedDay === state.day) {
      playTone('ui_deny');
      showToast('今日免费粗草已用完，请买主引或赊账');
      return false;
    }

    let cost = effectivePrimerPrice(primer, tier);
    let creditUsed = false;
    if (useCredit) {
      if (state.rep <= 1) {
        playTone('ui_deny');
        showToast('声望仅剩 1，不可再赊');
        return false;
      }
      state.rep = Math.max(1, state.rep - 1);
      state.debtCoins += 35;
      cost = 0;
      creditUsed = true;
    } else {
      if (state.coins < cost) {
        playTone('ui_deny');
        if (!state.tutorial.seenBrokeTip) {
          state.tutorial.seenBrokeTip = true;
          showToast('铜钱不足！可用每日免费粗草或扣 1 声望赊药材');
        } else {
          showToast(`铜钱不足（需 ${cost} 钱）`);
        }
        render();
        return false;
      }
      payCoins(cost);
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
    const startFactor = 1.0 * primerPotencyMult * talismanMult;
    const startVal = startTurn > 1
      ? calcBaseValue(startTurn, startQuality, startFactor, tier, primer.proto, 0)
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
      brokenLinkBoost: false,
      safeBuffer: safeBuf,
      pouchStacks,
      talismanStacks,
      contractStacks,
      marketTagActive,
      toolUses: {},
      triggers: [],
      lastOutcome: '',
      quenched: false,
      scorchedEdge: false,
      tutGreedPushes: 0,
      ended: false,
      endReason: ''
    };
    state.ashCarry = 0;
    state.lastStart = { primerId: primer.id, tier };
    state.stats.maxTurn = Math.max(state.stats.maxTurn || 1, startTurn);
    lastCollectedFinalBanner = null;
    const wasStep0 = state.tutorial.active && state.tutorial.step === '0';
    const feedFromRect = lastSelectedHerbRect;
    lastSelectedHerbRect = null;
    if (state.tutorial.active) {
      if (state.tutorial.step === '0' || state.tutorial.step === '1A') state.tutorial.step = '1B';
      else if (state.tutorial.step === '1D' || state.stats.sold >= 1) {
        state.tutorial.active = false;
        state.tutorial.step = 'done';
        state.tutorialDone = true;
      } else if (state.tutorial.step === '2A') {
        state.tutorial.step = '2B';
      }
    }
    if (creditUsed) {
      setTransientFeedback('赊得常规主引（卖丹扣还35钱）', 'good');
    } else {
      state.lastFeedback = { text: '', tone: '', until: 0 };
    }
    playTone('start');
    cancelPendingRefine();
    stopHoldRefine();
    resetJuiceEffects();
    lastRefineAppreciationMs = 0;
    saveState();
    render();
    if (typeof window !== 'undefined' && window.SpotJuice) {
      if (feedFromRect && typeof window.SpotJuice.onFeedHerb === 'function') {
        window.SpotJuice.onFeedHerb({ fromRect: feedFromRect });
      }
      if (state.tutorial?.active && state.tutorial.step === '1B' && !firstMouthRippleShown && typeof window.SpotJuice.showMouthRippleDemo === 'function') {
        firstMouthRippleShown = true;
        setTimeout(() => {
          const btn = document.getElementById('btnRefine');
          if (btn && state.furnace && !state.furnace.ended) window.SpotJuice.showMouthRippleDemo(btn);
        }, 200);
      }
    }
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
  let tutStageKey = '';
  let tutTimer3s = 0;
  let tutTimer6s = 0;
  let lastSelectedHerbRect = null;
  let firstMouthRippleShown = false;
  let pendingRefineTimer = 0;
  let pendingRefineIsHold = false;
  let pendingRefineWhooshed = false;
  let lastRefineAppreciationMs = 0;
  let lastFreshPinIdx = -1;

  function shouldSkipRefineWindup() {
    try {
      const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return true;
      const isWebdriver = typeof navigator !== 'undefined' && !!navigator.webdriver;
      const feelPreview = typeof location !== 'undefined' && /[?&]feelPreview=1(?:&|$)/.test(location.search || '');
      return isWebdriver && !feelPreview;
    } catch (_) {
      return false;
    }
  }

  function getRefineBeatConfig(pill, probsInput) {
    const hasSpeed = !!(state && state.upgrades && state.upgrades.furnaceSpeed >= 1);
    const skipWindup = shouldSkipRefineWindup();
    if (pill && pill.ritualSafe > 0) {
      return { windupMs: 0, cooldownMs: hasSpeed ? 180 : 220, highRisk: false };
    }
    const probs = probsInput || (pill ? computeProbs(pill) : null);
    const highRisk = !!(probs && !probs.safeRun && probs.risk && probs.risk.explode >= 0.30);
    if (highRisk) {
      return { windupMs: skipWindup ? 0 : 240, cooldownMs: skipWindup ? 380 : 260, highRisk: true };
    }
    if (hasSpeed) {
      return { windupMs: skipWindup ? 0 : 80, cooldownMs: skipWindup ? 260 : 180, highRisk: false };
    }
    return { windupMs: skipWindup ? 0 : 110, cooldownMs: skipWindup ? 340 : 230, highRisk: false };
  }

  function cancelPendingRefine() {
    if (pendingRefineTimer) {
      clearTimeout(pendingRefineTimer);
      pendingRefineTimer = 0;
    }
    pendingRefineIsHold = false;
    pendingRefineWhooshed = false;
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.cancelFanWindup === 'function') {
      window.SpotJuice.cancelFanWindup();
    }
  }

  function stopHoldRefine() {
    const wasHoldActive = holdRefineActive;
    holdRefineActive = false;
    if (holdRefineTimer) {
      clearTimeout(holdRefineTimer);
      holdRefineTimer = 0;
    }
    if (pendingRefineTimer && (pendingRefineIsHold || wasHoldActive)) {
      cancelPendingRefine();
    }
    if (holdRefineDidAuto) {
      if (state) {
        state.uiHints = state.uiHints || { holdUses: 0, seenYuanReturn: false };
        state.uiHints.holdUses = (state.uiHints.holdUses || 0) + 1;
      }
      setTimeout(() => { holdRefineDidAuto = false; }, 0);
    }
    const btn = document.getElementById('btnRefine');
    if (btn) btn.classList.remove('is-holding');
    const hint = document.getElementById('holdRefineHint');
    if (hint) {
      const holdLearned = !!(state && state.uiHints && state.uiHints.holdUses >= 3);
      hint.textContent = '按住可连催';
      hint.hidden = holdLearned;
    }
  }

  function currentRefineCooldownMs(pill) {
    return getRefineBeatConfig(pill).cooldownMs;
  }

  function triggerRefineWithWindup(options = {}) {
    const isHold = !!options.isHold;
    const onSettled = typeof options.onSettled === 'function' ? options.onSettled : null;
    const pill = state.furnace;
    if (!pill || pill.ended || pill.quenched || pill.turn >= 100 || state.finished || modal) {
      if (onSettled) onSettled('');
      return;
    }
    if (pendingRefineTimer) return;

    const probs = computeProbs(pill);
    const beat = getRefineBeatConfig(pill, probs);
    const now = Date.now();
    const cooldown = beat.cooldownMs + lastRefineAppreciationMs;
    if (now - lastRefineAt < cooldown) {
      if (!isHold) {
        const btn = document.getElementById('btnRefine');
        if (btn) {
          btn.classList.remove('is-cooling');
          void btn.offsetWidth;
          btn.classList.add('is-cooling');
          setTimeout(() => btn.classList.remove('is-cooling'), 140);
        }
      }
      if (onSettled) onSettled('');
      return;
    }

    const skipWindup = shouldSkipRefineWindup() || beat.windupMs <= 0;
    if (skipWindup) {
      const outcome = refineStep();
      if (onSettled) onSettled(outcome);
      return;
    }

    let windupRes = { skipped: false, windupWhooshed: false };
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.beginFanWindup === 'function') {
      windupRes = window.SpotJuice.beginFanWindup({
        durationMs: beat.windupMs,
        highRisk: beat.highRisk,
        riskExplode: probs.risk?.explode || 0
      }) || windupRes;
    }
    if (windupRes.skipped) {
      const outcome = refineStep();
      if (onSettled) onSettled(outcome);
      return;
    }

    pendingRefineIsHold = isHold;
    pendingRefineWhooshed = !!windupRes.windupWhooshed;
    pendingRefineTimer = setTimeout(() => {
      const whooshed = pendingRefineWhooshed;
      pendingRefineTimer = 0;
      pendingRefineIsHold = false;
      pendingRefineWhooshed = false;
      const outcome = refineStep({ windupWhooshed: whooshed });
      if (onSettled) onSettled(outcome);
    }, beat.windupMs);
  }

  function runHoldRefineTick() {
    holdRefineTimer = 0;
    if (!holdRefineActive) return;
    const pill = state.furnace;
    if (!pill || pill.ended || pill.quenched || pill.turn >= 100 || state.finished || modal) {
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
    triggerRefineWithWindup({
      isHold: true,
      onSettled(outcome) {
        if (!holdRefineActive) {
          stopHoldRefine();
          return;
        }
        if (!outcome) {
          const cur = state.furnace;
          if (!cur || cur.ended || cur.turn >= 100 || state.finished || modal) {
            stopHoldRefine();
          } else {
            const rem = Math.max(12, (lastRefineAt + currentRefineCooldownMs(cur) + lastRefineAppreciationMs + 4) - Date.now());
            holdRefineTimer = setTimeout(runHoldRefineTick, rem);
          }
          return;
        }
        const after = state.furnace;
        const hitEvent = !after || after.ended || after.quenched || state.finished || !!modal ||
          outcome === 'damage' ||
          outcome === 'quenched' ||
          (after.scars || 0) > beforeScars ||
          ((after.toolUses && after.toolUses.seal) || 0) > beforeSeal ||
          ((after.toolUses && after.toolUses.phoenix) || 0) > beforePhoenix ||
          (beforeCharge < 9 && canUseRitual()) ||
          Math.floor((after.turn || 1) / 9) > Math.floor(beforeTurn / 9) ||
          (!wasFinal && (after.turn || 1) >= FINAL_TURN_REQ && pillPotency(after) >= FINAL_POTENCY_REQ) ||
          (after.turn || 1) >= 100;

        if (hitEvent || !holdRefineActive) {
          stopHoldRefine();
          return;
        }
        holdRefineTimer = setTimeout(runHoldRefineTick, currentRefineCooldownMs(after) + lastRefineAppreciationMs + 4);
      }
    });
  }

  function startHoldRefine(event) {
    if (event && event.pointerType === 'mouse' && event.button !== 0) return;
    holdRefineDidAuto = false;
    const pill = state.furnace;
    if (!pill || pill.ended || pill.quenched || pill.turn >= 100 || state.finished || modal) return;
    if (pill.safeBuffer > 0 || (canUseRitual() && pill.ritualSafe === 0)) return;
    stopHoldRefine();
    if (pendingRefineTimer) return;
    holdRefineActive = true;
    const btn = document.getElementById('btnRefine');
    if (btn) btn.classList.add('is-holding');
    const hint = document.getElementById('holdRefineHint');
    if (hint) {
      hint.hidden = false;
      hint.textContent = '连催中 · 遇变即停';
    }
    const rem = Math.max(0, (lastRefineAt + currentRefineCooldownMs(pill) + lastRefineAppreciationMs) - Date.now());
    holdRefineTimer = setTimeout(runHoldRefineTick, Math.max(150, rem));
  }

  function refineStep(opts = {}) {
    const pill = state.furnace;
    if (!pill || pill.ended || pill.quenched || pill.turn >= 100 || state.finished) return '';
    const now = Date.now();
    const probs = computeProbs(pill);
    const beat = getRefineBeatConfig(pill, probs);
    const cooldown = beat.cooldownMs + lastRefineAppreciationMs;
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

    pill.brokenLinkBoost = false;
    const safeRun = probs.safeRun;
    const rawExplode = probs.risk.explode;
    const preStepValue = pill.value;
    const wager = hasTool('ignite_pearl') && (pill.toolUses.ignite || 0) < 2 && !safeRun &&
      canUseRitual() && pill.turn >= 9 && rawExplode >= 0.3;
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
      ritualJustFilled = canUseRitual();
    }
    if (pill.safeBuffer > 0) pill.safeBuffer--;
    else if (pill.ritualSafe > 0) pill.ritualSafe--;

    const explodeRoll = safeRun ? false : Math.random() < rawExplode;
    const roll = Math.random();
    const w = probs.weights;
    const total = probs.total;
    let outcome = explodeRoll ? 'explode' : roll < w.big / total ? 'big' : roll < (w.big + w.success) / total ? 'success' : roll < (w.big + w.success + w.hold) / total ? 'hold' : 'damage';

    // 首炉教学安全试错编排：1B 过 60 线前防意外炸炉；1C 过线后贪第 1 下出警报，贪第 2 下稳定触发旧镇符熄火护炉。
    let tutGreedWarned = false;
    const isTut1BProtected = !!(state.tutorial?.active && state.tutorial.step === '1B' && state.day === 1 && !state.oldTalismanUsed && pillPotency(pill) < 60);
    const isTut1CGreedArc = !!(state.tutorial?.active && state.tutorial.step === '1C' && state.day === 1 && !state.oldTalismanUsed);
    if (isTut1BProtected && outcome === 'explode') {
      outcome = 'hold';
    } else if (isTut1CGreedArc) {
      pill.tutGreedPushes = (pill.tutGreedPushes || 0) + 1;
      if (pill.tutGreedPushes === 1) {
        if (outcome === 'explode' || outcome === 'damage') outcome = 'hold';
        tutGreedWarned = true;
      } else if (pill.tutGreedPushes >= 2) {
        outcome = 'explode';
      }
    }

    let protectedBy = null;
    if (outcome === 'explode' && probs.protection) {
      protectedBy = probs.protection;
      pill.toolUses[protectedBy.source] = (pill.toolUses[protectedBy.source] || 0) + 1;
      fired.push(protectedBy.source);
      outcome = protectedBy.outcome;
      if (protectedBy.source === 'phoenix') {
        pill.valueFactor *= 0.88;
        pill.triggers.push('返生鼎符抵挡炸炉，药力降至 88%');
      } else {
        pill.triggers.push('镇炉印抵挡炸炉，改为受损');
      }
    }
    let quenchedByOldTalisman = false;
    if (outcome === 'explode' && state.day === 1 && !state.oldTalismanUsed) {
      state.oldTalismanUsed = true;
      pill.quenched = true;
      pill.scorchedEdge = true;
      outcome = 'quenched';
      quenchedByOldTalisman = true;
      protectedBy = { source: 'old_talisman', outcome: 'quenched' };
      pill.valueFactor *= 0.72;
      pill.value = Math.max(8, Math.round(pill.value * 0.72));
      // 教学首单退火后无法再催炼，保留张员外要求的最低药力。
      if (state.tutorial.active && ['1B', '1C'].includes(state.tutorial.step) && pill.nature === 'warm') {
        const order = state.customers.find(c => c.cid === 'cust-1-0' && !c.fulfilled);
        if (order && pillPotency(pill) < order.minValue) {
          pill.value += order.minValue - pillPotency(pill);
        }
      }
      pill.triggers.push('炉肩旧镇符强压住火势，化灰熄火');
    }
    let juiceProtectedBy = protectedBy;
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
      if (wager) { turnGain += 9; fired.push('ignite_pearl'); }
      if (hasTool('chain')) {
        pill.successChain++;
        if (pill.successChain % 2 === 0) {
          turnGain += 2;
          pill.valueFactor *= 1.06;
          fired.push('chain');
          pill.triggers.push('双仪环生效：额外升 2 转，药力提高 6%');
        }
      }
      if (pill.pendingReverseFire) {
        turnGain += 2;
        pill.pendingReverseFire = false;
        fired.push('reverse_fire');
        pill.triggers.push('逆火符生效：额外升 2 转');
      }
      pill.turn = Math.min(100, pill.turn + turnGain);
      stepTurnGain = turnGain;
      pill.quality = qualityAtTurn(pill.turn);
      pill.safeStreak++;
      if (isBig) {
        pill.valueFactor *= 1.11;
        hitstop = 'is-hitstop-big';
        if (!opts.silentRender) playTone('big', { turn: pill.turn, riskExplode: rawExplode });
        triggerGuestBubble('big');
      } else {
        if (!opts.silentRender) playTone('step', { turn: pill.turn, riskExplode: rawExplode });
      }
      if (pill.proto === 'fierce') pill.valueFactor *= 1.03;
      if (hasTool('fissure_cone') && pill.riskPeak >= 0.3 && (pill.toolUses.fissure || 0) < 7) {
        pill.valueFactor *= 1.14;
        pill.toolUses.fissure = (pill.toolUses.fissure || 0) + 1;
        fired.push('fissure_cone');
        pill.triggers.push('裂炉锥生效：药力提高 14%');
      }
      pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
      if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
      setTransientFeedback(
        ritualJustFilled ? '护炉符已满 9/9，点火门开启免炸冲刺' : isBig ? `大成 · 跃升 ${pill.turn} 转` : `成功 · ${pill.turn} 转`,
        'good'
      );
    } else if (outcome === 'hold') {
      pill.safeStreak++;
      pill.damageStreak = 0;
      if (!hasTool('broken_link')) pill.successChain = 0;
      else {
        pill.brokenLinkBoost = true;
        fired.push('broken_link');
      }
      if (hasTool('still_incense')) {
        pill.stillDamp = true;
        fired.push('still_incense');
        if (Math.random() < 0.55) {
          pill.turn = Math.min(100, pill.turn + 1);
          pill.quality = qualityAtTurn(pill.turn);
          pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
          if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
          pill.triggers.push('定息香生效：升 1 转，下一步炸炉率减半');
        } else {
          pill.triggers.push('定息香生效：下一步炸炉率减半');
        }
      }
      if (!opts.silentRender) playTone('hold');
      setTransientFeedback(protectedBy ? '返生鼎符抵挡炸炉 · 火候维持' : '火候维持', '');
    } else if (outcome === 'damage') {
      pill.safeStreak = 0;
      pill.damageStreak = (pill.damageStreak || 0) + 1;
      if (!hasTool('broken_link') || pill.damageStreak >= 2) pill.successChain = 0;
      if (hasTool('broken_link')) {
        pill.brokenLinkBoost = true;
        fired.push('broken_link');
      }
      const crackNoDrop = pill.proto === 'crack';
      const guardCasket = hasTool('guard_casket') && (pill.toolUses.guard_casket || 0) < 2;
      if (guardCasket) {
        pill.toolUses.guard_casket = (pill.toolUses.guard_casket || 0) + 1;
        fired.push('guard_casket');
        if (!juiceProtectedBy) juiceProtectedBy = { source: 'guard_casket', outcome: 'damage' };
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
            pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
            if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
            pill.triggers.push('逆火符生效：立刻升 1 转');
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
    } else if (outcome === 'quenched') {
      pill.safeStreak = 0;
      pill.successChain = 0;
      hitstop = 'is-hitstop-damage';
      if (!opts.silentRender) playTone('protect');
      setTransientFeedback('旧镇符压住暴火，化灰了——趁余温赶紧收丹', 'warn', 3200);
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
        receiveOtherIncome(back);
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

    if (!pill.ended && !pill.quenched) {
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
          pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
          if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
          pill.yuanHigh = Math.max(pill.yuanHigh, pill.value);
          fired.push('risk_ruler');
        }
      }
    }

    state.lastTriggeredTools = [...new Set(fired)];
    if (!pill.ended) {
      state.stats.maxTurn = Math.max(state.stats.maxTurn || 1, pill.turn || 1);
    }

    if (state.tutorial.active) {
      if ((state.tutorial.step === '1A' || state.tutorial.step === '1B') && !pill.ended && (pillPotency(pill) >= 60 || outcome === 'quenched')) {
        state.tutorial.step = '1C';
      } else if (pill.ended && pill.endReason === 'explode') {
        if (['1A', '1B', '1C'].includes(state.tutorial.step)) {
          state.tutorial.step = '1A';
        } else if (state.tutorial.step === '2B') {
          state.tutorial.secondFurnaceExploded = true;
          state.tutorial.step = '3';
          if (!opts.silentRender) showToast('炸炉常有，缺本钱可领每日免费草再开炉');
        }
      }
    }

    const crossedNodeNow = !pill.ended && (pill.yuanNode || 0) > preYuanNode;
    if (crossedNodeNow) {
      state.uiHints = state.uiHints || { holdUses: 0, seenYuanReturn: false };
      state.uiHints.seenYuanReturn = true;
    }
    lastRefineAppreciationMs = pill.ended
      ? 0
      : (crossedNodeNow ? 260 : ((outcome === 'damage' || !!protectedBy) ? 140 : (outcome === 'big' ? 120 : 0)));
    const postBeat = getRefineBeatConfig(pill);
    const postCooldownMs = postBeat.cooldownMs + lastRefineAppreciationMs;
    refineCooldownMs = postCooldownMs;

    if (!opts.silentRender) {
      const nextPotency = pill.ended ? prePotency : pillPotency(pill);
      const nowFinal = !pill.ended && (pill.turn || 1) >= FINAL_TURN_REQ && nextPotency >= FINAL_POTENCY_REQ;
      const nowMatched = !pill.ended && activeCustsBefore.some(c => matchCustomerForPill(c, pill));
      const reachedFinal = !preWasFinal && nowFinal;
      const reachedCustomer = !preHadMatched && nowMatched;
      lastFreshPinIdx = (!pill.ended && (state.ritualCharge || 0) > preCharge) ? (state.ritualCharge - 1) : -1;
      const showFirstRiteToast = !pill.ended && isTutorialStageAtLeast2() && preCharge === 0 && (state.ritualCharge || 0) >= 1 && !(state.uiHints && state.uiHints.seenRiteIntro);
      if (showFirstRiteToast) {
        state.uiHints = state.uiHints || { holdUses: 0, seenYuanReturn: false };
        state.uiHints.seenRiteIntro = true;
      }

      const talismanEl = quenchedByOldTalisman && typeof document !== 'undefined'
        ? document.getElementById('fsOldTalisman')
        : null;
      const talismanRect = talismanEl && typeof talismanEl.getBoundingClientRect === 'function'
        ? talismanEl.getBoundingClientRect()
        : null;

      saveState();
      render(hitstop);
      if (tutGreedWarned && typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.showInnerVoice === 'function') {
        window.SpotJuice.showInnerVoice('炉身发烫、旧镇符直冒青烟——再催怕要炸炉！', 3800);
      }
      if (showFirstRiteToast) showToast('护炉符亮起：连催 9 次满符可开免炸冲刺');
      if (pill.ended) checkRepToolMilestone();

      if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onRefine === 'function') {
        syncJuiceAudioPrefs();
        const stepTriggers = (pill.triggers || []).slice(preTriggersLen);
        const toolEffectTag = (tid, defName) => {
          const matchedLine = stepTriggers.find(line => defName && line.includes(defName));
          if (tid === 'seal') return '改为受损';
          if (tid === 'phoenix') return '抵挡炸炉（药力88%）';
          if (tid === 'guard_casket') return '受损不退转';
          if (tid === 'chain') return '+2转 · 药力+6%';
          if (tid === 'fissure_cone') return '药力+14%';
          if (tid === 'still_incense') return matchedLine && matchedLine.includes('升 1 转') ? '+1转 · 下步险减半' : '下步险减半';
          if (tid === 'reverse_fire') return matchedLine && matchedLine.includes('立刻') ? '立刻 +1转' : '额外 +2转';
          if (protectedBy && protectedBy.source === tid) return '抵挡炸炉';
          if (tid === 'pressure_plate' || tid === 'red_nail' || tid === 'crack_bowl' || tid === 'scar_ruler' || tid === 'reverse_lamp') return '+余火';
          if (tid === 'steady_talisman') return '余火保底';
          if (tid === 'risk_ruler') return '+4转';
          if (tid === 'lucky' || tid === 'stone') return '吉运';
          if (tid === 'ward' || tid === 'repair') return '稳炉';
          if (tid === 'broken_link') return '续连';
          if (tid === 'ignite_pearl') return '+9转';
          if (tid === 'ash_box') return '留余火';
          if (tid === 'failed_contract') return '返还料本';
          if (matchedLine) {
            const cleaned = matchedLine.replace(defName, '').replace(/^生效[：:]\s*/, '').trim();
            if (cleaned) return cleaned;
          }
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
          protectedBy: juiceProtectedBy,
          pillQuality: pill.quality,
          craftKind: pill.craftKind || '',
          crossedNode: crossedNodeNow,
          nodeGain: stepNodeGain,
          ritualJustFilled,
          prevPower: prePotency,
          nextPower: nextPotency,
          reachedMilestone: reachedFinal || reachedCustomer,
          milestoneText: reachedFinal ? '长生仙丹已成！' : reachedCustomer ? '丹成可交客求！' : '',
          triggeredTools: juiceTools,
          windupWhooshed: !!opts.windupWhooshed,
          quenchedByOldTalisman,
          talismanRect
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
          if (juiceProtectedBy) pillAnchor.classList.add('is-anim-protect');
          if (animCls || juiceProtectedBy) {
            setTimeout(() => {
              if (animCls) pillAnchor.classList.remove(animCls);
              if (juiceProtectedBy) pillAnchor.classList.remove('is-anim-protect');
            }, 380);
          }
        }
      }

      if (!pill.ended) {
        const btn = document.getElementById('btnRefine');
        if (btn) {
          btn.style.setProperty('--cd-ms', `${postCooldownMs}ms`);
          btn.classList.add('is-cooling-sweep');
          setTimeout(() => btn.classList.remove('is-cooling-sweep'), postCooldownMs);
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
    state.stats.maxTurn = Math.max(state.stats.maxTurn || 1, endTurn || 1);
    const gained = Math.max(0, endTurn - startTurn);
    const label = kind === 'buffer' ? '安全步连催' : '免炸冲刺';
    setTransientFeedback(
      `${label} ${steps} 步 · +${gained}转${bigCount ? `（大成×${bigCount}）` : ''} · 当前 ${endTurn} 转`,
      'good'
    );
    saveState();
    render('is-hitstop-big');
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onBatchRefine === 'function') {
      syncJuiceAudioPrefs();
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
    if (state.finished || !pill || pill.ended || pill.quenched || pill.ritualSafe > 0 || !canUseRitual()) return false;
    state.ritualCharge = 0;
    state.seenRitualRush = true;
    pill.ritualSafe = state.upgrades.furnaceSpeed >= 1 ? 7 : 5;
    if (state.tutorial.active) state.tutorial.p3Rushed = true;
    playTone('rush_start');
    runSafeStepsBatch('rush');
    return true;
  }

  function activateSafeBuffer() {
    const pill = state.furnace;
    if (state.finished || !pill || pill.ended || pill.quenched || !(pill.safeBuffer > 0)) return false;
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
      setTransientFeedback('灵材至少催炼 1 次方可收丹', 'warn');
      render();
      return;
    }
    const fromEl = typeof document !== 'undefined' ? document.getElementById('fsPillAnchor') : null;
    const fromRect = fromEl && typeof fromEl.getBoundingClientRect === 'function' ? fromEl.getBoundingClientRect() : null;
    cancelPendingRefine();
    stopHoldRefine();
    resetJuiceEffects();
    lastRefineAppreciationMs = 0;
    finalizePillForSale(pill);
    state.furnace = null;
    state.rack.push(pill);
    state.stats.maxTurn = Math.max(state.stats.maxTurn || 1, pill.turn || 1);
    selectedRackIndex = state.rack.length - 1;
    selectedCounterPillIdx = -1;
    lastCollectedFinalBanner = isFinalQualified(pill)
      ? { name: pill.name, turn: pill.turn, potency: pillPotency(pill) }
      : null;
    if (state.tutorial.active) {
      if (['0', '1A', '1B', '1C'].includes(state.tutorial.step)) {
        state.tutorial.step = '1D';
      } else if (state.tutorial.step === '2B') {
        const hasMatch = state.customers.some(c => !c.fulfilled && !c.breached && matchCustomerForPill(c, pill));
        if (!hasMatch) state.tutorial.step = '3';
      }
    }
    if (state.tutorial.active && state.tutorial.step === '1D' && !isFinalQualified(pill)) {
      clearTimeout(feedbackTimer);
      state.lastFeedback = { text: '', tone: '', until: 0 };
    } else {
      setTransientFeedback(isFinalQualified(pill) ? '长生仙丹已成！可提前献丹通关' : '已收丹上架', 'good');
    }
    stockTab = 'products';
    saveState();
    render();
    const matchedCounter = state.customers.some(c => !c.fulfilled && !c.breached && matchCustomerForPill(c, pill));
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onCollect === 'function') {
      window.SpotJuice.onCollect({
        fromRect,
        highlightCounter: !!(state.tutorial?.active && state.tutorial.step === '1D') || matchedCounter
      });
    }
    playTone(isFinalQualified(pill) ? 'immortal_pill' : 'collect');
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
    if (cust.kind === 'final') return isFinalQualified(pill);
    if (isFinalQualified(pill) && !pill.unlockedForSale) return false;
    if (cust.isCraftBuyer) return Boolean(pill.craftKind) || (pill.turn || 1) >= cust.minTurn;
    if (cust.kind === 'treasure') return !(state.furnace && !state.furnace.ended) && (pill.turn || 1) >= cust.minTurn;
    if (cust.kind === 'milestone') {
      if (pill.craftKind && cust.nature === 'neutral') return false;
      if (cust.nature && pill.nature !== cust.nature) return false;
      return (pill.turn || 1) >= (cust.minTurn || 1);
    }
    if (cust.nature && pill.nature !== cust.nature) return false;
    if ((pill.turn || 1) < (cust.minTurn || 1)) return false;
    return pillPotency(pill) >= (cust.minValue || 0);
  }

  function payCoins(amount) {
    state.coins -= amount;
    state.todaySummary.spent = (state.todaySummary.spent || 0) + amount;
  }

  function receiveOtherIncome(amount) {
    state.coins += amount;
    state.todaySummary.otherIncome = (state.todaySummary.otherIncome || 0) + amount;
  }

  function settleSaleCoins(rawCoins, label, fromRect = null) {
    let earned = rawCoins;
    let repaid = 0;
    if (state.debtCoins > 0) {
      repaid = Math.min(earned, state.debtCoins);
      state.debtCoins -= repaid;
      earned -= repaid;
    }
    state.coins += earned;
    state.stats.sold++;
    state.todaySummary.sold = (state.todaySummary.sold || 0) + 1;
    state.todaySummary.earned = (state.todaySummary.earned || 0) + earned;
    const toastMsg = repaid > 0
      ? (earned > 0 ? `${label} +${earned} 钱（抵赊账 ${repaid} 钱）` : `${label} · 抵赊账 ${repaid} 钱`)
      : `${label} +${earned} 钱`;
    showToast(toastMsg);
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onSell === 'function') {
      syncJuiceAudioPrefs();
      window.SpotJuice.onSell({ earned, repaid, label, fromRect });
    } else {
      playTone('sell');
    }
  }

  function recordChronicle(title, text) {
    state.chronicles.unshift({ day: state.day, title, text });
    if (state.chronicles.length > 24) state.chronicles.length = 24;
  }

  function clearRemovedPillSelection(fromRackIndex) {
    if (fromRackIndex >= 0) {
      state.rack.splice(fromRackIndex, 1);
      selectedRackIndex = state.rack.length ? Math.min(fromRackIndex, state.rack.length - 1) : -1;
      if (selectedCounterPillIdx === fromRackIndex) selectedCounterPillIdx = -1;
      else if (selectedCounterPillIdx > fromRackIndex) selectedCounterPillIdx--;
    } else {
      state.furnace = null;
    }
    if (stockTab === 'products' && state.rack.length === 0) {
      stockTab = 'materials';
    }
  }

  function shuffleList(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function pickTiltedToolsForGuest(guestId) {
    const g = TREASURE_GUESTS.find(x => x.id === guestId);
    if (!g) return null;
    const unowned = TOOL_DEFS.filter(t => !state.equipped.includes(t.id));
    if (!unowned.length) return null;
    const primary = shuffleList(unowned.filter(t => g.schools.includes(TOOL_SCHOOL_MAP[t.id])));
    const fill = shuffleList(unowned.filter(t =>
      g.fill.includes('all') ? !g.schools.includes(TOOL_SCHOOL_MAP[t.id]) : g.fill.includes(TOOL_SCHOOL_MAP[t.id])
    ));
    const picks = [];
    while (picks.length < 2 && primary.length > 0) picks.push(primary.shift());
    const fillChoice = fill.find(t => !picks.some(p => p.id === t.id));
    if (fillChoice) picks.push(fillChoice);
    const restUnowned = shuffleList(unowned.filter(t => !picks.some(p => p.id === t.id)));
    while (picks.length < 3 && restUnowned.length > 0) picks.push(restUnowned.shift());
    if (picks.length < 3) {
      const fallback = shuffleList(TOOL_DEFS.filter(t => !picks.some(p => p.id === t.id)));
      while (picks.length < 3 && fallback.length > 0) picks.push(fallback.shift());
    }
    return picks;
  }

  function checkFeatureUnlockHints() {
    if (!state || state.finished) return;
    if (state.day >= 4 && state.rep > 2 && !state.heavyUnlockNotified) {
      state.heavyUnlockNotified = true;
      state.heavyUnlockBanner = true;
    }
    if (state.day >= 5 && !state.craftUnlockNotified) {
      state.craftUnlockNotified = true;
      state.craftUnlockBanner = true;
    }
  }

  function sellPillToCustomer(pill, custId, fromRackIndex = -1) {
    const cust = state.customers.find(c => c.cid === custId);
    if (!cust || !matchCustomerForPill(cust, pill) || fromRackIndex < 0 || state.rack[fromRackIndex] !== pill) return;
    cust.fulfilled = true;
    selectedCounterPillIdx = -1;
    selectedGuestId = null;

    clearRemovedPillSelection(fromRackIndex);

    if (cust.kind === 'final') {
      state.finished = true;
      state.finishOutcome = 'win';
      state.finishReason = state.day <= 20 ? '甲等 · 丹道奇才 · 提前交旨' : '乙等 · 九转功成 · 如期交旨';
      if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
      playTone('ending_win');
      saveState();
      requestCloudSaveSync(false);
      closeModal();
      render();
      return;
    }
    if (cust.kind === 'treasure') {
      const tId = cust.treasureId || TREASURE_GUESTS.find(g => g.name === cust.name)?.id;
      if (tId) {
        state.treasureMet = state.treasureMet || {};
        state.treasureMet[tId] = true;
      }
      state.rep = Math.min(10, state.rep + 1);
      if (state.tutorial.active && state.tutorial.step === '4') {
        state.tutorial.step = state.day >= 3 ? '6' : '4_done';
      }
      checkFeatureUnlockHints();
      closeModal();
      const tiltedPicks = pickTiltedToolsForGuest(tId);
      openToolPickModal(`以丹换法器 · ${cust.name}`, '择取一件秘藏法器入驻丹炉（永久叠加）', null, tiltedPicks);
      return;
    }

    if (cust.kind === 'milestone' && cust.arcId) {
      state.milestoneArcs = state.milestoneArcs || {};
      state.milestoneArcs[cust.arcId] = state.milestoneArcs[cust.arcId] || { stage1Result: 'none', stage2Result: 'none' };
      const stgKey = cust.arcStage === 2 ? 'stage2Result' : 'stage1Result';
      state.milestoneArcs[cust.arcId][stgKey] = 'done';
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
    const custEl = typeof document !== 'undefined' && typeof document.querySelector === 'function'
      ? (document.querySelector(`.fs-cust-figure[data-guest-pick="${custId}"]`) || document.querySelector(`[data-guest-pick="${custId}"]`))
      : null;
    const saleFromRect = custEl && typeof custEl.getBoundingClientRect === 'function' ? custEl.getBoundingClientRect() : null;
    const prevCoinsBeforeSale = state.coins;
    const isFirstEverSale = state.day === 1 && state.stats.sold === 0;
    settleSaleCoins(price, `售予 ${cust.name}`, saleFromRect);

    if (state.tutorial.active) {
      if (['0', '1A', '1B', '1C', '1D'].includes(state.tutorial.step)) {
        state.tutorial.active = false;
        state.tutorial.step = 'done';
        state.tutorialDone = true;
      } else if (state.tutorial.step === '2A') {
        state.tutorial.step = '2B';
      } else if (state.tutorial.step === '2B' && state.stats.sold >= 2) {
        state.tutorial.step = '3';
      }
    }

    checkFeatureUnlockHints();
    saveState();
    closeModal();
    render();
    if (isFirstEverSale && typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.showRentGapBar === 'function') {
      window.SpotJuice.showRentGapBar({
        prevCoins: prevCoinsBeforeSale,
        nextCoins: state.coins,
        rentAmount: nextRentInfo(1).amount
      });
    }
    checkRepToolMilestone();
  }

  function ensureTutorialTreasureGuest() {
    if (!state.customers.some(c => c.kind === 'treasure' && !c.fulfilled)) {
      const g = TREASURE_GUESTS[0];
      const reqTurn = treasureMinTurnForDay(state.day);
      state.customers.push({
        cid: `treasure-tut-${state.day}`,
        treasureId: g.id,
        name: g.name,
        portrait: g.portrait,
        noteStyle: g.note,
        kind: 'treasure',
        tag: `以丹换法器 · ${reqTurn}转+`,
        intro: treasureGuestIntro(g, state.treasureMet, reqTurn),
        nature: null,
        minValue: 0,
        minTurn: reqTurn,
        bonusRate: 0,
        fulfilled: false
      });
      state.customers = sortCustomerQueue(state.customers);
      state.treasureSeenDay = state.treasureSeenDay || {};
      state.treasureSeenDay[g.id] = state.day;
      state.lastTreasureDay = state.day;
      showToast(`换宝客 ${g.name} 到访前堂（${reqTurn} 转及以上丹药可换法器）`);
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
    const finish = (rewarded, rawResult = null) => {
      if (settled) return;
      settled = true;
      const resultObj = (rawResult && typeof rawResult === 'object')
        ? rawResult
        : { rewarded: Boolean(rewarded) };
      onResult(Boolean(rewarded), resultObj);
    };
    const bridge = window.AlchemyAdBridge;
    if (!bridge || typeof bridge.showRewardedAd !== 'function') {
      const mockRes = { rewarded: true, mock: true };
      finish(true, mockRes);
      return Promise.resolve(mockRes);
    }
    try {
      const ret = bridge.showRewardedAd(placement, result => finish(isAdRewarded(result), result));
      if (ret && typeof ret.then === 'function') {
        return ret.then(
          result => {
            const ok = isAdRewarded(result);
            finish(ok, result);
            return result;
          },
          () => {
            const failRes = { rewarded: false, reason: 'unavailable' };
            finish(false, failRes);
            return failRes;
          }
        );
      }
      if (ret !== undefined) finish(isAdRewarded(ret), ret);
      return Promise.resolve(ret);
    } catch (_) {
      const failRes = { rewarded: false, reason: 'unavailable' };
      finish(false, failRes);
      return Promise.resolve(failRes);
    }
  }

  function claimDay1AdTool() {
    if (state.finished || (state.day !== 1 && state.day !== 2) || state.day1AdToolClaimed || state.pendingReward || adClaimPending) {
      return false;
    }
    adClaimPending = true;
    return requestRewardedAd('day1_starter_tool', (rewarded, result) => {
      adClaimPending = false;
      if (!rewarded) {
        if (result && result.reason === 'closed_early') {
          showToast('未完整观看，未获得奖励');
        } else {
          showToast('广告暂不可用，可稍后再试或直接开炉');
        }
        render();
        return;
      }
      if (state.finished || (state.day !== 1 && state.day !== 2) || state.day1AdToolClaimed || state.pendingReward) return;
      state.day1AdToolClaimed = true;
      openToolPickModal('稳过铺租 · 赠取法器', '第 3 天需交 150 文铺租，从三件法器中择一常驻丹炉', DAY1_STARTER_POOL);
      render();
    });
  }

  function earlyFinalSubmit() {
    if (state.finished) return false;
    const idx = state.rack.findIndex(isFinalQualified);
    if (idx < 0) return false;
    clearRemovedPillSelection(idx);
    state.finished = true;
    state.finishOutcome = 'win';
    state.finishReason = state.day <= 20 ? '甲等 · 丹道奇才 · 提前交旨' : '乙等 · 九转功成 · 如期交旨';
    if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
    playTone('ending_win');
    saveState();
    requestCloudSaveSync(false);
    closeModal();
    render();
    return true;
  }

  function openEarlyFinalConfirm(pillIdx = -1) {
    if (state.finished) return false;
    const idx = (pillIdx >= 0 && isFinalQualified(state.rack[pillIdx]))
      ? pillIdx
      : state.rack.findIndex(isFinalQualified);
    if (idx < 0) return false;
    clearToast();
    modal = { type: 'confirm-early-final', pillIdx: idx };
    renderModal();
    return true;
  }

  function openToolPickModal(title, subtitle, allowedIds = null, forcedPicks = null) {
    clearToast();
    let picks = Array.isArray(forcedPicks) && forcedPicks.length ? [...forcedPicks] : null;
    if (!picks) {
      const baseDefs = Array.isArray(allowedIds) && allowedIds.length
        ? TOOL_DEFS.filter(t => allowedIds.includes(t.id))
        : TOOL_DEFS;
      const unowned = baseDefs.filter(t => !state.equipped.includes(t.id));
      const pool = unowned.length >= 3 ? unowned : baseDefs;
      const shuffled = shuffleList(pool);
      shuffled.length = Math.min(3, shuffled.length);
      picks = shuffled;
    }
    modal = { type: 'tool-pick', title, subtitle, picks, pendingReplaceTool: null };
    state.pendingReward = { title, subtitle, picks: picks.map(t => t.id) };
    playTone('artifact_offer');
    saveState();
    renderModal();
  }

  function finishToolReward() {
    state.pendingReward = null;
    if (state.tutorial.active && state.tutorial.step === '2A' && state.day1AdToolClaimed) {
      state.tutorial.step = '2B';
      state.selectedPrimer = 'frost_ice';
      stockTab = 'materials';
    }
    closeModal();
    saveState();
    render();
    checkRepToolMilestone();
  }

  function pickTool(toolId) {
    state.discoveredTools = state.discoveredTools || [];
    if (!state.discoveredTools.includes(toolId)) state.discoveredTools.push(toolId);
    if (state.equipped.includes(toolId)) {
      showToast('已持有同款法器，改赠 60 铜钱');
      receiveOtherIncome(60);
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
      playTone('equip_tool');
      finishToolReward();
      return;
    }
    modal.pendingReplaceTool = toolId;
    renderModal();
  }

  function replaceToolSlot(replaceIdx, newToolId) {
    state.equipped.splice(replaceIdx, 1, newToolId);
    state.discoveredTools = state.discoveredTools || [];
    if (!state.discoveredTools.includes(newToolId)) state.discoveredTools.push(newToolId);
    if (state.runMetrics) {
      state.runMetrics.draftPicks = Array.isArray(state.runMetrics.draftPicks) ? state.runMetrics.draftPicks : [];
      state.runMetrics.draftPicks.push(newToolId);
    }
    const def = TOOL_DEFS.find(t => t.id === newToolId);
    showToast(`法器已更替为：${def?.name || newToolId}`);
    playTone('equip_tool');
    finishToolReward();
  }

  function pickDailyRumorNote(settledDay) {
    const m = state.customers.find(c => c.kind === 'milestone');
    if (m) {
      const text = m.fulfilled ? m.journalDone : m.breached ? m.journalSkipped : m.journalFailed;
      recordChronicle(`第 ${settledDay} 日 · ${m.name}`, text);
      return { title: m.name, text };
    }
    const notes = Object.values(Catalog?.specialNotes || {});
    if (notes.length > 0) {
      const n = notes[settledDay % notes.length];
      const entry = { day: settledDay, title: `${n.author}`, text: n.journalDone || n.completed || n.letter };
      recordChronicle(entry.title, entry.text);
      return entry;
    }
    if (explodedToday) {
      const explodeNotes = [
        `第 ${settledDay} 日火失分寸，炉灰扫尽后重整火候。`,
        `第 ${settledDay} 日丹散作灰，掌柜添炭重新温炉。`
      ];
      return { title: '坊间杂记', text: explodeNotes[settledDay % explodeNotes.length] };
    }
    const calmNotes = [
      `第 ${settledDay} 日巷陌安稳，打烊封炉时药香尚温。`,
      `第 ${settledDay} 日来客散尽，铜秤收匣，炉火余温犹存。`,
      `第 ${settledDay} 日细雨微凉，街坊药铺次第落栓歇业。`
    ];
    return { title: '坊间杂记', text: calmNotes[settledDay % calmNotes.length] };
  }

  function dismissBanner(bannerId) {
    const idx = (state.banners || []).findIndex(b => b.id === bannerId);
    if (idx < 0) return;
    const b = state.banners[idx];
    if (!b.recorded) {
      recordChronicle(b.title || b.speaker || '坊间告示', b.text);
      b.recorded = true;
    }
    if (b.gift > 0) {
      receiveOtherIncome(b.gift);
      showToast('收到回礼 +' + b.gift + ' 文');
    }
    state.banners.splice(idx, 1);
    saveState();
    render();
  }

  function endDay(forceSettle = false) {
    if (state.finished) return;
    if (state.furnace && !state.furnace.ended) {
      playTone('ui_deny');
      showToast('炉中尚有未收丹药，请先收丹');
      return;
    }
    const rent = nextRentInfo(state.day);
    if (!forceSettle && state.day !== 21 && state.day === rent.targetDay && state.coins < rent.amount) {
      clearToast();
      modal = { type: 'rent-emergency', rent, gap: rent.amount - state.coins };
      renderModal();
      return;
    }

    if (!forceSettle) {
      const missingDay1Gift = state.day === 1 && !state.day1AdToolClaimed;
      const activeSpecial = state.customers.find(c => !c.fulfilled && !c.breached && (c.kind === 'milestone' || c.kind === 'treasure'));
      const deliverableOnRack = state.rack.some(item => state.customers.some(c => matchCustomerForPill(c, item)));
      const hints = [];
      const gift = state.banners.find(b => b.gift > 0);
      if (gift) hints.push(gift.speaker + '还有回礼未收，打烊后将错过');
      if (activeSpecial) hints.push(`前堂尚有 ${activeSpecial.name}（${activeSpecial.kind === 'milestone' ? '贵客' : '换宝客'}）未接待`);
      if (deliverableOnRack) hints.push('展架上有可直交来客的成品');
      if (state.day === 21 && !state.finished) hints.push('第 21 天尚未向京使交付长生仙丹，打烊将判误期落败');
      if (state.day === rent.targetDay && state.day < 21 && !state.rack.length) hints.push(`打烊将缴铺租 ${rent.amount} 文`);
      if (isExtremeBrokeState() && state.day !== rent.targetDay && !gift && !missingDay1Gift) hints.length = 0;
      if (missingDay1Gift || hints.length > 0) {
        clearToast();
        modal = { type: 'confirm-end-day', hints, missingDay1Gift };
        renderModal();
        return;
      }
    }

    const settledDay = state.day;
    if (settledDay === 18 && state.runMetrics && state.runMetrics.day18Coins === null) {
      state.runMetrics.day18Coins = state.coins;
    }
    for (const b of (state.banners || [])) {
      if (b && !b.recorded) {
        recordChronicle(b.title || b.speaker || '坊间告示', b.text);
        b.recorded = true;
      }
    }
    state.banners = [];

    const settledMilestone = state.customers.find(c => c.kind === 'milestone');
    if (settledMilestone && settledMilestone.arcId) {
      state.milestoneArcs = state.milestoneArcs || {};
      state.milestoneArcs[settledMilestone.arcId] = state.milestoneArcs[settledMilestone.arcId] || { stage1Result: 'none', stage2Result: 'none' };
      const stgKey = settledMilestone.arcStage === 2 ? 'stage2Result' : 'stage1Result';
      state.milestoneArcs[settledMilestone.arcId][stgKey] = settledMilestone.fulfilled ? 'done' : 'fail';
    }

    let rentNotice = '';
    let rentTone = 'good';
    let rentPaidStamp = false;
    if (state.day === 21) {
      state.finished = true;
      state.finishOutcome = 'lose';
      state.finishReason = '未交付长生仙丹';
      if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
      playTone('ending_lose');
      saveState();
      requestCloudSaveSync(false);
      render();
      return;
    }
    if (state.day === rent.targetDay) {
      if (state.coins >= rent.amount) {
        payCoins(rent.amount);
        rentNotice = `第 ${state.day} 天铺租已缴清（-${rent.amount} 文）`;
        rentPaidStamp = true;
        if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.onRentPaid === 'function') {
          window.SpotJuice.onRentPaid(rent.amount);
        }
      } else {
        state.misses++;
        rentTone = 'bad';
        if (state.misses >= 2) {
          state.finished = true;
          state.finishOutcome = 'lose';
          state.finishReason = '再欠铺租 · 丹坊封灶';
          if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
          playTone('ending_lose');
          saveState();
          requestCloudSaveSync(false);
          render();
          return;
        }
        const paid = Math.max(0, state.coins);
        const gap = Math.max(0, rent.amount - paid);
        payCoins(paid);
        state.debtCoins = (state.debtCoins || 0) + gap;
        state.rep = Math.max(0, state.rep - 2);
        if (state.rep === 0) {
          state.finished = true;
          state.finishOutcome = 'lose';
          state.finishReason = '声望归零 · 丹坊结业';
          if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
          playTone('ending_lose');
          saveState();
          requestCloudSaveSync(false);
          render();
          return;
        }
        rentNotice = `第 ${state.day} 天欠租：差额 ${gap} 文记入欠款，声望 -2（再欠一次则封灶关张）`;
      }
    }

    const rumor = pickDailyRumorNote(settledDay);
    const ledger = state.todaySummary;
    const daySold = ledger.sold || 0;
    const dayEarned = ledger.earned || 0;

    state.day++;
    counterPage = 0;
    state.heavyStartsToday = 0;
    explodedToday = false;
    lastCollectedFinalBanner = null;
    selectedCounterPillIdx = -1;
    setTransientFeedback('');
    state.todaySummary = { earned: 0, sold: 0, spent: 0, otherIncome: 0, openingRep: state.rep };
    selectedGuestId = null;

    state.market = createDailyMarket(state.day, false);
    state.customers = createDailyCustomers(state.day, state.rep, state.market, state.upgrades.plaque, false, {
      milestoneArcs: state.milestoneArcs,
      treasureSeenDay: state.treasureSeenDay,
      lastTreasureDay: state.lastTreasureDay,
      treasureMet: state.treasureMet
    });
    const spawnedTreasure = state.customers.find(c => c.kind === 'treasure');
    if (spawnedTreasure) {
      const tid = spawnedTreasure.treasureId || TREASURE_GUESTS.find(g => g.name === spawnedTreasure.name)?.id;
      state.lastTreasureDay = state.day;
      if (tid) {
        state.treasureSeenDay = state.treasureSeenDay || {};
        state.treasureSeenDay[tid] = state.day;
      }
    }

    // 来信不占客位。白小七的回礼沿用人物剧本里的散钱数额。
    if (settledMilestone?.fulfilled) {
      const guest = settledMilestone;
      const gift = guest.arcId === 'special-bai' && guest.arcStage === 2
        ? Catalog?.specialArcs?.[guest.arcId]?.stages?.[4]?.bonusCoins || 0 : 0;
      const replies = {
        3: '柱子服了丹，今晚那串跟头一个也没落下。多谢掌柜！',
        6: '旧炉号我收好了。明儿进衙门试药，心里总算有底了。',
        9: '御前已验过这一炉。炉号留好，日后还要复验。',
        12: '补气丹送到后台了。今夜唱罢，我替全班谢过掌柜。',
        15: '护舌丹收到了。随信捎来几文茶钱，请掌柜收下。',
        18: '复验的抄件已经合档。等京使来时，记得备好长生仙丹。'
      };
      state.banners.push({ id: 'letter-' + settledDay, speaker: guest.name + '来信',
        title: guest.name + '来信', portrait: guest.portrait, gift,
        text: replies[settledDay] || guest.journalDone, recorded: false });
    }

    let imperialNotice = '';
    if (state.day === 12) {
      state.imperialPrepSeen = true;
      imperialNotice = NOTICE_TEXT_EMPEROR;
      const detailNote = `${NOTICE_TEXT_EMPEROR}（终考门槛：第 21 天单枚 ${FINAL_TURN_REQ} 转且药力 ≥ ${FINAL_POTENCY_REQ}）`;
      state.banners.push({
        id: 'imperial-prep-12',
        speaker: '丹会执事',
        title: '丹会风声',
        portrait: 'assets/warm-cinnabar/gao-quan.webp',
        text: detailNote,
        recorded: false
      });
      playTone('inspector_warn');
    } else if (state.day === 18) {
      imperialNotice = `宫使传下明话：第21天末位御使亲收长生仙丹，须单枚达 ${FINAL_TURN_REQ} 转且药力 ≥ ${FINAL_POTENCY_REQ}，差一分皆不收匣。`;
      state.banners.push({
        id: 'imperial-notice-18',
        speaker: '宫廷传讯',
        title: '宫廷传讯',
        portrait: 'assets/warm-cinnabar/scholar.webp',
        text: imperialNotice,
        recorded: false
      });
      playTone('inspector_warn');
    } else if (!state.banners.length && state.day >= 3 && state.day < 18 && !state.imperialRumorSeen && Math.random() < (state.day - 2) * 0.025) {
      state.imperialRumorSeen = true;
      imperialNotice = '驿道上催丹的京使越发勤了。听闻御前只要高转重药的仙丹，寻常丸散早已递不进宫门。';
      state.banners.push({
        id: `imperial-notice-${state.day}`,
        speaker: '过路客传闻',
        title: '坊间传闻',
        portrait: 'assets/warm-cinnabar/scholar.webp',
        text: imperialNotice,
        recorded: false
      });
    }
    if (!rentPaidStamp && state.day !== 12 && state.day !== 18) {
      playTone('day_turn');
    }

    let day2TreasureTip = '';
    if (settledDay === 2 && !Object.values(state.treasureMet || {}).some(Boolean)) {
      day2TreasureTip = '换宝客日后还会登门，留一枚高转好丹最划算';
    }

    let nextMilestoneNotice = '';
    if (MILESTONE_DAY_MAP[state.day]) {
      const nextM = MILESTONE_DAY_MAP[state.day];
      const nextArc = Catalog?.specialArcs?.[nextM.arcId];
      const nextStg = nextArc?.stages?.[nextM.stage];
      const natTxt = natureName(nextStg?.preferredNature) + ' · ';
      nextMilestoneNotice = `${nextArc?.role || '贵客'}${nextArc?.name || ''}将登门求「${nextStg?.orderName || '急单'}」（${natTxt}${nextM.minTurn}转+ · ${Math.round(nextM.mult * 100)}%高价），请提前筹料备丹。`;
    }

    let imperialCountdownNotice = '';
    if (settledDay === 18) {
      imperialCountdownNotice = `剩余 3 日全力冲刺长生仙丹（需单枚 ${FINAL_TURN_REQ} 转且药力 ≥ ${FINAL_POTENCY_REQ}），第 21 天由京使验丹。`;
    }

    if (settledDay === 1) {
      ensureTutorialTreasureGuest();
    }
    if (state.tutorial.active) {
      state.tutorial.active = false;
      state.tutorial.step = 'done';
      state.tutorialDone = true;
    }

    checkFeatureUnlockHints();

    state.lastDaySummary = {
      day: settledDay,
      sold: daySold,
      earned: dayEarned,
      spent: ledger.spent || 0,
      otherIncome: ledger.otherIncome || 0,
      balance: state.coins,
      rep: state.rep,
      openingRep: ledger.openingRep ?? state.rep,
      partial: !!ledger.partial,
      rentNotice,
      rentTone,
      rumor,
      imperialNotice,
      nextMilestoneNotice,
      day2TreasureTip,
      imperialCountdownNotice
    };
    state.lastFeedback = { text: '', tone: '', until: 0 };
    saveState();
    requestCloudSaveSync(false);
    clearToast();
    modal = { type: 'settlement', summary: state.lastDaySummary };
    render();
    renderModal();
  }

  function buyUpgrade(kind) {
    if (kind === 'slot') {
      if (state.slots >= 6) return;
      const cost = SLOT_EXPANSION_COSTS[state.slots];
      if (state.coins < cost) {
        playTone('ui_deny');
        return;
      }
      payCoins(cost);
      state.slots++;
      showToast(`法器槽位扩至 ${state.slots} 格`);
    } else if (kind === 'speed') {
      if (state.upgrades.furnaceSpeed >= 1) return;
      if (state.coins < 260) {
        playTone('ui_deny');
        return;
      }
      payCoins(260);
      state.upgrades.furnaceSpeed = 1;
      showToast('已升阶「极速丹炉」：加快催炼速度，开启免炸冲刺时安全步数增至 7 步');
    } else if (kind === 'plaque') {
      if (state.upgrades.plaque >= 2) return;
      const cost = state.upgrades.plaque === 0 ? 220 : 520;
      if (state.coins < cost) {
        playTone('ui_deny');
        return;
      }
      payCoins(cost);
      state.upgrades.plaque++;
      showToast(state.upgrades.plaque === 1 ? '门面升阶：每日客流增至 4 客' : '金字招牌：豪客更常到访');
    } else if (kind === 'channel') {
      if (state.upgrades.channel >= 3) return;
      const cost = [160, 320, 480][state.upgrades.channel];
      if (state.coins < cost) {
        playTone('ui_deny');
        return;
      }
      payCoins(cost);
      state.upgrades.channel++;
      const msg = [
        '',
        '药引货源 1 阶：解锁全部 8 类丹药主引！',
        '药引货源 2 阶：解锁 6 类丹器坯料！',
        '药引货源 3 阶：全品类进料永久 8 折！'
      ][state.upgrades.channel];
      showToast(msg);
    }
    playTone('upgrade');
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
    if (state?.tutorial) state.tutorial.step5Dismissed = true;
    modal = { type: 'upgrades' };
    renderModal();
  }

  function openCompendiumModal(tab = 'demands') {
    clearToast();
    compendiumTab = tab;
    modal = { type: 'compendium' };
    renderModal();
  }

  function openDemandsModal() {
    openCompendiumModal('demands');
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
      const p = idx === 'furnace' ? state.furnace : state.rack[Number(idx)];
      if (p) drawPillSprite(cv, p);
    });
    document.querySelectorAll('canvas[data-primer-canvas]').forEach(cv => {
      const def = getPrimerDef(cv.dataset.primerCanvas);
      if (!def) return;
      const isHeavy = cv.dataset.primerTier === 'heavy';
      drawPillSprite(cv, {
        appearance: def.appearance || 'plain',
        nature: def.nature || 'neutral',
        turn: def.isCraft ? 5 : (isHeavy ? 10 : 3),
        craftKind: def.isCraft ? def.id : null,
        scars: 0
      });
    });
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // 使用 V220 投影坐标精确锚定炉前近景中的火门、丹体、9 护炉符弧与判断笺
  function positionSceneAnchors() {
    const stage = document.getElementById('fsSceneStage');
    if (!stage || state.view === 'counter') return;
    const mobile = window.innerWidth <= 650;
    const proj = FURNACE_PROJ;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (W < 10 || H < 10) return;

    // 同一张方形原画。竖屏以炉口为中心取景，底图、前景和交互共用变换。
    const drawW = mobile ? Math.max(W, H, Math.min(W * 1.8, H * 1.65)) : Math.max(W, H);
    const drawH = drawW;
    const offX = mobile ? clamp(W / 2 - proj.pill.x * drawW, W - drawW, 0) : (W - drawW) * proj.ox;
    const offY = (H - drawH) * proj.oy;

    stage.querySelectorAll('.fs-stage-bg, .fs-stage-front').forEach(el => {
      Object.assign(el.style, {
        width: drawW + 'px', height: drawH + 'px', left: offX + 'px', top: offY + 'px'
      });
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
      const fanEl = document.getElementById('fsFanProp');
      if (fanEl) {
        const fanSize = Math.round(clamp(gw * 0.78, mobile ? 56 : 74, mobile ? 84 : 114));
        fanEl.style.left = `${clamp(Math.round(fx + gw * 0.44), 30, W - 26)}px`;
        fanEl.style.top = `${clamp(Math.round(fy - 4), 36, H - 24)}px`;
        fanEl.style.width = `${fanSize}px`;
        fanEl.style.height = `${fanSize}px`;
      }
    }

    // 炉内丹体与前景遮挡圆窗（pill 处于开盖状态时显示）
    const pillEl = document.getElementById('fsPillAnchor');
    const frontEl = stage.querySelector('.fs-stage-front');
    const turn = state.furnace?.turn || 1;
    const turnScale = 1 + Math.min(1, Math.max(0, turn - 1) / 99) * 0.28;
    const baseDia = proj.pillDia * drawW;
    const diameter = Math.round(clamp(baseDia * (state.furnace?.craftKind ? 2.2 : turnScale), mobile ? 26 : 36, mobile ? 72 : 112));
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
      frontEl.style.clipPath = `circle(${Math.round(diameter * 0.58 + 6)}px at ${px - offX}px ${py - offY}px)`;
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

    const oldTalisman = document.getElementById('fsOldTalisman');
    if (oldTalisman && proj.shoulder) {
      const sh = ptPx(proj.shoulder);
      oldTalisman.style.left = `${clamp(Math.round(sh.x), 26, W - 26)}px`;
      oldTalisman.style.top = `${clamp(Math.round(sh.y), 40, H - 40)}px`;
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

  function isStep5HintActive() {
    const minCoins = state && state.day === 3 ? 310 : 160;
    return !!(
      state &&
      state.tutorial?.active &&
      (state.day === 2 || state.day === 3) &&
      state.coins >= minCoins &&
      !state.tutorial.step5Dismissed &&
      state.slots === 3 &&
      state.upgrades.furnaceSpeed === 0 &&
      state.upgrades.plaque === 0 &&
      state.upgrades.channel === 0
    );
  }

  function isExtremeBrokeState() {
    if (!state || state.finished) return false;
    const isBrewing = !!(state.furnace && !state.furnace.ended);
    if (isBrewing || heldPrimer) return false;
    const availablePrimers = PRIMERS.filter(p => !state.tutorial.active || !['0', '1A', '1B', '1C', '1D'].includes(state.tutorial.step)
      ? (p.tier === 0 || state.upgrades.channel >= 1)
      : p.id === 'warm_wood');
    const minCost = availablePrimers.length
      ? Math.min(...availablePrimers.map(p => effectivePrimerPrice(p, 'regular')))
      : 26;
    return state.coins < minCost && state.freeGrassUsedDay === state.day && state.rack.length === 0 && state.rep <= 1;
  }

  function isTutorialStageAtLeast2() {
    return !state.tutorial?.active || !['0', '1A', '1B', '1C', '1D'].includes(state.tutorial.step);
  }

  // 首炉照常蓄符，完成首单后才开放冲刺，避免打断收丹教学。
  function canUseRitual() {
    return state.ritualCharge >= 9 && isTutorialStageAtLeast2();
  }

  function currentTutorialBadge(key) {
    if (!state.tutorial?.active) return '';
    const t = state.tutorial;
    const step = String(t.step || '');
    const isBrewing = !!(state.furnace && !state.furnace.ended);
    const activeCusts = state.customers.filter(c => !c.fulfilled && !c.breached && c.kind !== 'notice');

    // 阶段三：首炉及日常引导默认 0 秒静默，不再常驻操作说明书气泡（.fs-tut-pill）
    // 仅在冲刺满格且非首炉教学时保留极简功能提醒，其余交由 0s->3s纯视觉->6s轻心声 分级系统处理
    if (key === 'fire') {
      if (!isBrewing || state.furnace.quenched || state.furnace.turn >= 100) return '';
      if (canUseRitual() && !state.furnace.ritualSafe) return '<div class="fs-tut-pill fs-fire-tut">护炉符已满 9/9，点火门开启免炸冲刺</div>';
      return '';
    }
    if (key === 'demands') {
      if (step === '4') return '<div class="fs-tut-pill">前堂来了换宝客，炼一枚 4 转好丹可换法器</div>';
      if (step === '6' && activeCusts.some(c => c.kind === 'milestone')) return '<div class="fs-tut-pill">今日贵客花满堂登门（高价加声望），且打烊需交首笔铺租 150 文</div>';
      if (isStep5HintActive()) return '<div class="fs-tut-pill">手头宽裕了，可在前堂扩建丹坊，多迎客、稳炉火</div>';
      return '';
    }
    return '';
  }

  function clearTutAdaptiveTimers() {
    if (tutTimer3s) { clearTimeout(tutTimer3s); tutTimer3s = 0; }
    if (tutTimer6s) { clearTimeout(tutTimer6s); tutTimer6s = 0; }
    if (typeof document !== 'undefined') {
      document.querySelectorAll('.is-tut-nudge-glow').forEach(el => el.classList.remove('is-tut-nudge-glow'));
    }
    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.clearInnerVoice === 'function') {
      window.SpotJuice.clearInnerVoice();
    }
  }

  function computeCurrentTutKey() {
    if (!state || !state.tutorial?.active || state.finished || modal) return '';
    const step = String(state.tutorial.step || '');
    if (step === '0') return '';
    const isBrewing = !!(state.furnace && !state.furnace.ended);
    if (isBrewing && state.furnace.quenched) return '';
    if (step === '1A' && !isBrewing) return heldPrimer ? '1A_feed' : '1A_pick';
    if (step === '1B' && isBrewing) return '1B';
    if (step === '1C' && isBrewing) return '1C';
    if (step === '1D' && !isBrewing) return '1D';
    if (step === '2A' && !isBrewing) return '2A';
    if (step === '2B' && !isBrewing) return '2B';
    if (step === '3' && !isBrewing && state.customers.every(c => c.fulfilled || c.breached || c.kind === 'notice')) return '3_end';
    return '';
  }

  function syncTutAdaptiveTimers() {
    if (typeof document === 'undefined' || document.getElementById('spotEntry')?.hidden === false) {
      clearTutAdaptiveTimers();
      tutStageKey = '';
      return;
    }
    const key = computeCurrentTutKey();
    if (!key) {
      clearTutAdaptiveTimers();
      tutStageKey = '';
      return;
    }
    if (key === tutStageKey) return;
    clearTutAdaptiveTimers();
    tutStageKey = key;

    const targetMap = {
      '1A_pick': '[data-herb-primer="warm_wood"]',
      '1A_feed': '#btnFurnaceMouth',
      '1B': '#btnRefine',
      '1C': '#btnCollect',
      '1D': '#btnNavCounter',
      '2A': '#btnDay1AdTool',
      '2B': '[data-herb-primer="frost_ice"]',
      '3_end': '#btnEndDayTop'
    };
    const voiceMap = {
      '1A_pick': '炉膛还冷着，先拣一味热木试火。',
      '1A_feed': '药引在手，点炉口就能下料开火。',
      '1B': '连扇炉火，先把药力催过六十再说。',
      '1C': '火候够了，再催容易炸，趁稳收丹。',
      '1D': '首丹出炉了，交给前堂客官换钱。',
      '2A': '手头添件法器，第二炉才稳当些。',
      '2B': '外头寒丹正俏，拣味寒霜开炉试试。',
      '3_end': '今日客求都应完了，可以敲铃打烊。'
    };

    const is1AKey = key === '1A_pick' || key === '1A_feed';
    if (is1AKey) {
      const sel = targetMap[key];
      const el = sel ? document.querySelector(sel) : null;
      if (el) el.classList.add('is-tut-nudge-glow');
      if (key === '1A_feed' && window.SpotJuice && typeof window.SpotJuice.showMouthRippleDemo === 'function') {
        window.SpotJuice.showMouthRippleDemo(el);
      }
    } else {
      tutTimer3s = setTimeout(() => {
        tutTimer3s = 0;
        if (computeCurrentTutKey() !== key) return;
        const sel = targetMap[key];
        const el = sel ? document.querySelector(sel) : null;
        if (el) el.classList.add('is-tut-nudge-glow');
        if (key === '1B' && window.SpotJuice && typeof window.SpotJuice.showMouthRippleDemo === 'function') {
          window.SpotJuice.showMouthRippleDemo(el);
        }
      }, 3000);
    }

    tutTimer6s = setTimeout(() => {
      tutTimer6s = 0;
      if (computeCurrentTutKey() !== key) return;
      const line = voiceMap[key];
      if (line && window.SpotJuice && typeof window.SpotJuice.showInnerVoice === 'function') {
        window.SpotJuice.showInnerVoice(line, 4000);
      }
    }, is1AKey ? 5000 : 6000);
  }

  function renderTopbar() {
    const topbar = document.getElementById('fsTopbar');
    const rent = nextRentInfo(state.day);
    const rentUrgent = rent.daysLeft === 0 && state.day < 19;
    const activeCustomers = state.customers.filter(c => !c.fulfilled && !c.breached && c.kind !== 'notice');
    const isBrewing = !!(state.furnace && !state.furnace.ended);
    const matchedCustomers = isBrewing
      ? activeCustomers.filter(c => matchCustomerForPill(c, state.furnace))
      : activeCustomers.filter(c => state.rack.some(p => matchCustomerForPill(c, p)));
    const hasSpecialUnserved = activeCustomers.some(c => c.kind === 'milestone' || c.kind === 'treasure');
    const hasCounterRedDot = hasSpecialUnserved || isStep5HintActive();
    const bellReady = !state.finished && (activeCustomers.length === 0 || isExtremeBrokeState() || (state.tutorial?.active && state.tutorial.step === '3' && activeCustomers.length === 0));

    const stageChipText = state.day >= 19
      ? (state.day === 21
        ? `第<strong>${state.day}/21</strong>天 · <strong class="fs-urgent-text">今日京使验丹</strong>`
        : `第<strong>${state.day}/21</strong>天 · 距京使验丹还剩<strong>${21 - state.day}</strong>天`)
      : `第<strong>${state.day}/21</strong>天 · ${rent.daysLeft === 0 ? `<strong class="fs-urgent-text">今日交租 ${rent.amount}文</strong>` : `${rent.daysLeft}日交租 ${rent.amount}文`}`;

    const tutNeedCounter = state.tutorial?.active && !isBrewing && (
      (state.tutorial.step === '1D' && (stockTab !== 'products' || !matchedCustomers.length)) ||
      (state.tutorial.step === '3' && activeCustomers.length > 0) ||
      (state.tutorial.step === '4' && activeCustomers.some(c => c.kind === 'treasure')) ||
      (state.tutorial.step === '6' && activeCustomers.some(c => c.kind === 'milestone'))
    );
    const hideTopbarDistractions = !!(state.tutorial?.active && ['0', '1A', '1B', '1C', '1D'].includes(state.tutorial.step));

    topbar.innerHTML = `
      <div class="fs-nav-group fs-nav-tabs" role="tablist" aria-label="主界面切换">
        <button type="button" role="tab" id="btnNavFurnace" aria-selected="${state.view === 'furnace'}" class="fs-nav-tab ${state.view === 'furnace' ? 'is-current' : ''}">炉前</button>
        <button type="button" role="tab" id="btnNavCounter" aria-selected="${state.view === 'counter'}" class="fs-nav-tab ${state.view === 'counter' ? 'is-current' : ''} ${tutNeedCounter && state.view !== 'counter' ? 'is-tut-focus' : ''}">
          <span>前堂</span>
          ${activeCustomers.length > 0 ? `<em class="fs-tab-count fs-num">${activeCustomers.length}</em>` : ''}
          ${hasCounterRedDot ? '<i class="fs-nav-dot" aria-label="有贵客、换宝客或扩建提示"></i>' : matchedCustomers.length > 0 ? '<i class="fs-nav-dot is-jade" aria-label="有可交来客"></i>' : ''}
        </button>
      </div>
      <div class="fs-top-stats">
        <span class="fs-stat-chip is-day-rent ${rentUrgent ? 'is-rent-today' : ''}" title="当前天数与交租/验丹倒计时">${stageChipText}</span>
        <span class="fs-stat-chip is-coin" title="现有铜钱"><i class="fs-stat-ico ico-coin" aria-hidden="true"></i><strong data-coin-value>${state.coins}</strong>文${state.debtCoins ? `<em class="fs-debt-tag">欠${state.debtCoins}</em>` : ''}</span>
        <span class="fs-stat-chip is-rep" title="丹坊声望（不可归零）"><i class="fs-stat-ico ico-rep" aria-hidden="true"></i>声望<strong>${state.rep}/10</strong></span>
      </div>
      <div class="fs-nav-right">
        ${hideTopbarDistractions ? '' : `
          <button type="button" class="fs-hide-narrow" id="btnOpenCompendiumTop" title="查看今日客求、法器图鉴与旧闻">图鉴与记录</button>
          <button type="button" class="fs-bell-btn fs-top-bell ${bellReady ? 'is-bell-ready' : ''}" id="btnEndDayTop" title="结束今日并结算">
            <span class="fs-bell-icon" aria-hidden="true"></span>
            <span>敲铃打烊</span>
          </button>
        `}
        <div class="fs-menu-wrap">
          <button type="button" id="btnMoreMenu" aria-expanded="${openMenu === 'more'}">更多 ▾</button>
          ${renderMorePopover(activeCustomers.length, hideTopbarDistractions)}
        </div>
      </div>
    `;

    document.getElementById('btnNavFurnace')?.addEventListener('click', () => {
      clearToast();
      openMenu = null;
      selectedGuestId = null;
      selectedCounterPillIdx = -1;
      if (state.view !== 'furnace') playTone('ui_click');
      state.view = 'furnace';
      render();
    });
    document.getElementById('btnNavCounter')?.addEventListener('click', () => {
      clearToast();
      openMenu = null;
      heldPrimer = null;
      selectedToolId = null;
      const needFirstPillFirst = !!(state.tutorial?.active && ['1A', '1B', '1C'].includes(state.tutorial.step) && state.rack.length === 0);
      if (state.view !== 'counter') playTone('ui_click');
      state.view = 'counter';
      render();
      if (needFirstPillFirst && typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.showInnerVoice === 'function') {
        window.SpotJuice.showInnerVoice('空手见客可换不来铜钱，先回炉前炼丹吧。', 3400);
      }
    });
    document.getElementById('btnOpenCompendiumTop')?.addEventListener('click', () => {
      openMenu = null;
      playTone('paper');
      openCompendiumModal('demands');
    });
    document.getElementById('btnEndDayTop')?.addEventListener('click', () => {
      openMenu = null;
      endDay(false);
    });
    document.getElementById('btnMoreMenu')?.addEventListener('click', e => {
      e.stopPropagation();
      openMenu = openMenu === 'more' ? null : 'more';
      playTone('ui_click');
      renderTopbar();
    });
    document.getElementById('btnMenuCompendium')?.addEventListener('click', () => {
      openMenu = null;
      playTone('paper');
      renderTopbar();
      openCompendiumModal('demands');
    });
    document.getElementById('btnToggleSound')?.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      syncJuiceAudioPrefs();
      if (state.soundEnabled) playTone('ui_click');
      saveState();
      renderTopbar();
    });
    document.getElementById('btnToggleAmbience')?.addEventListener('click', () => {
      state.ambienceEnabled = state.ambienceEnabled === false;
      syncJuiceAudioPrefs();
      playTone('ui_click');
      saveState();
      render();
    });
    document.getElementById('btnToggleBgm')?.addEventListener('click', () => {
      state.bgmEnabled = state.bgmEnabled === false;
      syncJuiceAudioPrefs();
      playTone('ui_click');
      if (state.bgmEnabled && typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.playBgm === 'function') {
        window.SpotJuice.playBgm();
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

  function renderMorePopover(activeCustomerCount = 0, hideDistractions = false) {
    return `
      <div class="fs-dropdown fs-dropdown-right" ${openMenu === 'more' ? '' : 'hidden'}>
        ${hideDistractions ? '' : `<button type="button" id="btnMenuCompendium">图鉴与记录（${activeCustomerCount}客 · ${state.chronicles.length}记）</button>`}
        <button type="button" id="btnToggleSound">音效：${state.soundEnabled ? '开' : '关'}</button>
        <button type="button" id="btnToggleAmbience">炉火环境音：${state.ambienceEnabled !== false ? '开' : '关'}</button>
        <button type="button" id="btnToggleBgm">背景音乐：${state.bgmEnabled !== false ? '开' : '关'}</button>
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
      <svg class="fs-rite-arc ${isRush ? 'is-rush' : canUseRitual() ? 'is-primed' : ''}" id="fsRiteArc" viewBox="0 0 200 44" aria-label="炉腹九枚护炉符（${charge}/9）">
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

  function toolLiveStatus(tid, pill = state.furnace) {
    if (tid === 'material_pouch' && state.pouchRiskStacks) {
      return `已叠 ${state.pouchRiskStacks}/5 层（整局炸炉率降低，装备期间生效）`;
    }
    if (tid === 'stock_talisman' && state.talismanPotencyStacks) {
      return `已叠 ${state.talismanPotencyStacks}/5 层（整局药力提升，装备期间生效）`;
    }
    if (tid === 'client_contract' && state.clientContractStacks) {
      return `已叠 ${state.clientContractStacks}/4 层（整局炸炉率降低，装备期间生效）`;
    }
    if (tid === 'market_tag' && (state.marketTagSales || 0) > 0) {
      return `已累计售丹 ${state.marketTagSales}/6 笔${state.marketTagSales >= 6 ? '（加成已生效）' : ''}`;
    }
    if (pill && !pill.ended) {
      const used = pill.toolUses || {};
      if (tid === 'seal' || tid === 'phoenix' || tid === 'guard_casket') {
        return `本炉剩余 ${Math.max(0, 2 - (used[tid] || 0))}/2 次`;
      }
      if (tid === 'hearth_pin') return `本炉剩余 ${Math.max(0, 5 - (pill.refineCount || 0))} 步`;
      if (tid === 'repair' && (pill.repairSteps || 0) > 0) return `护炉生效中 · 剩 ${pill.repairSteps} 步`;
    }
    return '';
  }

  function toolBadgeCount(tid, pill = state.furnace) {
    if (pill && !pill.ended) {
      const used = pill.toolUses || {};
      if (tid === 'seal' || tid === 'phoenix' || tid === 'guard_casket') return Math.max(0, 2 - (used[tid] || 0));
      if (tid === 'hearth_pin') return Math.max(0, 5 - (pill.refineCount || 0));
      if (tid === 'repair') return Math.max(0, pill.repairSteps || 0);
    }
    if (tid === 'material_pouch' && (state.pouchRiskStacks || 0) > 0) return `${state.pouchRiskStacks}/5`;
    if (tid === 'stock_talisman' && (state.talismanPotencyStacks || 0) > 0) return `${state.talismanPotencyStacks}/5`;
    if (tid === 'client_contract' && (state.clientContractStacks || 0) > 0) return `${state.clientContractStacks}/4`;
    if (tid === 'market_tag' && (state.marketTagSales || 0) >= 6) return '+6';
    return null;
  }

  function renderFurnaceToolRailHtml() {
    if (!state.equipped || state.equipped.length === 0) return '';
    const slotCount = Math.max(3, Math.min(6, state.slots || 3));
    const triggeredSet = new Set(state.lastTriggeredTools || []);
    const activeDef = selectedToolId ? TOOL_DEFS.find(t => t.id === selectedToolId) : null;
    const activeLive = selectedToolId ? toolLiveStatus(selectedToolId) : '';
    const schoolName = activeDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[activeDef.id]] || '通用') : '';

    return `
      <div class="fs-tool-rail-wrap" id="fsFurnaceToolRailWrap">
        <div class="fs-furnace-tool-rail" id="fsFurnaceToolRail" aria-label="炉前法器栏（${state.equipped.length}/${slotCount}）">
          ${Array.from({ length: slotCount }, (_, idx) => {
            const tid = state.equipped[idx];
            if (!tid) {
              return `<div class="fs-rail-slot is-empty" title="空法器槽（前堂扩建可增加槽位）"><span>空</span></div>`;
            }
            const def = TOOL_DEFS.find(t => t.id === tid);
            const left = toolBadgeCount(tid);
            const selected = selectedToolId === tid;
            const live = toolLiveStatus(tid);
            const fullTitle = `${def?.name || tid}${live ? `（${live}）` : ''}：${def?.description || ''}`;
            return `
              <button type="button" class="fs-rail-slot fs-mini-tool ${triggeredSet.has(tid) ? 'is-triggered' : ''} ${selected ? 'is-selected' : ''}" data-tool-id="${tid}" title="${esc(fullTitle)}" aria-label="${esc(fullTitle)}" aria-expanded="${selected}">
                <img src="${toolImagePath(tid)}" alt="" />
                ${left === null ? '' : `<em class="fs-mini-tool-count fs-num">${left}</em>`}
              </button>
            `;
          }).join('')}
        </div>
        ${activeDef ? `
          <div class="fs-tool-popover" id="fsToolPopover" role="dialog" aria-label="法器说明">
            <header class="fs-tool-pop-head">
              <img src="${toolImagePath(activeDef.id)}" alt="" />
              <div>
                <strong>${esc(activeDef.name)}</strong>
                <em class="fs-note-seal">${esc(schoolName)}</em>
              </div>
              <button type="button" class="fs-btn-xs" id="btnCloseToolPopover" aria-label="关闭法器说明">×</button>
            </header>
            <p>${esc(activeDef.description)}</p>
            ${activeLive ? `<div class="fs-tool-pop-live">当前状态：${esc(activeLive)}</div>` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderFurnaceJudgmentHtml(pill, probs, matchedCustomers, bestCust, bestQuote) {
    const potency = pillPotency(pill);
    const isMaxTurn = !probs?.available || !probs?.out || (pill.turn || 1) >= 100;
    const sealProtection = !!(probs && probs.protection && probs.protection.source === 'seal');
    const sealLeft = Math.max(0, 2 - (pill.toolUses?.seal || 0));
    const shownExplode = isMaxTurn ? 0 : (sealProtection ? (probs.risk?.rawExplode || 0) : (probs.out?.explode || 0));
    const outcomeEntries = !isMaxTurn ? [
      { key: 'explode', label: sealProtection ? `炸炉 · 镇炉印${sealLeft}/2` : '炸炉', val: shownExplode, cls: 'is-explode' },
      { key: 'damage', label: '受损', val: sealProtection ? probs.risk.damage : probs.out.damage, cls: 'is-damage' },
      { key: 'hold', label: '维持', val: probs.out.hold, cls: 'is-hold' },
      { key: 'success', label: '成功', val: probs.out.success, cls: 'is-success' },
      { key: 'big', label: '大成', val: probs.out.big, cls: 'is-big' }
    ] : [];
    const maxOddVal = outcomeEntries.reduce((m, e) => Math.max(m, e.val), 0);
    const heavyCollectBlocked = pill.tier === 'heavy' && (pill.refineCount || 0) === 0;
    const nextNode = (Math.floor(pill.turn / 9) + 1) * 9;
    const yuanPct = Math.min(100, Math.round(((pill.turn % 9) / 9) * 100));
    const collectTutFocus = state.tutorial?.active && state.tutorial.step === '1C';
    const isTut1B = !!(state.tutorial?.active && state.tutorial.step === '1B');
    const isTutFirstFurnace = !!(state.tutorial?.active && ['1B', '1C'].includes(state.tutorial.step));
    const pillIsFinal = isFinalQualified(pill);
    const isQuenched = !!pill.quenched;

    return `
      <aside class="fs-furnace-judgment ${isQuenched ? 'is-quenched' : ''}" id="fsFurnaceJudgment" aria-label="本炉判断">
        <div class="fs-judge-head">
          <div>
            <span class="fs-judge-caption">${pill.craftKind ? esc(pill.name) : '当前药力'}</span>
            <div class="fs-judge-power-row">
              <strong class="fs-power-num fs-num" data-judge-power>${potency}</strong>
              <span class="fs-num" data-judge-turn>${pill.turn}转</span>
              <button type="button" class="fs-proto-seal is-tap ${PROTOTYPES[pill.proto].cls}" data-proto-help="${pill.proto}" title="${esc(PROTOTYPES[pill.proto].desc)}">${PROTOTYPES[pill.proto].label}</button>
              ${pill.scars ? `<button type="button" class="fs-proto-seal is-tap proto-fierce" data-scar-help="${pill.scars}" data-scar-proto="${pill.proto}" title="当前丹体带有 ${pill.scars} 道伤痕">裂${pill.scars}</button>` : ''}
              ${pill.scorchedEdge ? '<span class="fs-proto-seal fs-scorched-tag" title="暴火被旧镇符压住，丹边微焦">焦边</span>' : ''}
            </div>
          </div>
          ${(!isTut1B || isQuenched) ? `
          <button type="button" class="${(isMaxTurn || isQuenched) ? 'fs-btn-primary' : 'fs-btn-wood'} fs-collect-btn ${isQuenched ? 'is-quenched-collect' : ''} ${collectTutFocus || isQuenched ? 'is-tut-focus' : ''}" id="btnCollect" ${heavyCollectBlocked ? 'disabled aria-disabled="true" title="灵材至少催炼 1 次方可收丹"' : ''}>
            <span>${isQuenched ? '趁余温抢收' : (pill.craftKind ? '收取' : '收 丹')}</span>
          </button>
          ` : ''}
        </div>

        ${heavyCollectBlocked ? '<div class="fs-match-line fs-num" id="heavyCollectHint">灵材至少催炼 1 次方可收丹</div>' : ''}
        ${!isQuenched && state.tutorial?.active && ['1B', '1C'].includes(state.tutorial.step) ? (() => {
          const pct = Math.min(100, Math.round((potency / 75) * 100));
          const flagLeft = Math.round((60 / 75) * 100);
          return `
            <div class="fs-tut-potency-bar ${potency >= 60 ? 'is-reached' : ''}" aria-label="首炉药力刻度">
              <div class="fs-tut-potency-track">
                <i class="fs-tut-potency-fill" style="width:${pct}%"></i>
                <span class="fs-tut-potency-flag" style="left:${flagLeft}%">${potency >= 60 ? '60 · 成丹' : '60'}</span>
              </div>
            </div>
            ${state.tutorial.step === '1C' && potency >= 60 ? '<div class="fs-tut-overheat-note" id="fsTutOverheatNote">现下可收；再催价更高，但怕过火</div>' : ''}
          `;
        })() : ''}
        ${pillIsFinal ? '<div class="fs-final-ready-line">长生仙丹已达标！收丹后即可献丹通关</div>' : ''}

        ${matchedCustomers.length > 0 && bestCust ? `
          <div class="fs-match-chip fs-num" title="当前炉内丹药已满足来客要求">
            <span class="fs-match-avatars">
              ${matchedCustomers.slice(0, 3).map(c => c.portrait ? `<img src="${esc(c.portrait)}" alt="" />` : '').join('')}
            </span>
            <span class="fs-match-copy">
              ${bestCust.kind === 'treasure' ? `${esc(bestCust.name)} 可换法器` : `${esc(bestCust.name)} 可收 +${bestQuote}钱`}${matchedCustomers.length > 1 ? ` · 共${matchedCustomers.length}客` : ''}
            </span>
          </div>
        ` : (() => {
          if (pillIsFinal) return '';
          let targetGapLine = '';
          if (state.day >= 19) {
            const turnDiff = Math.max(0, FINAL_TURN_REQ - (pill.turn || 1));
            const potDiff = Math.max(0, FINAL_POTENCY_REQ - pillPotency(pill));
            const parts = [];
            if (turnDiff > 0) parts.push(`差 ${turnDiff} 转`);
            if (potDiff > 0) parts.push(`药力差 ${potDiff}`);
            if (parts.length) targetGapLine = `距长生仙丹${parts.join(' · ')}`;
          }
          if (!targetGapLine) {
            const ms = state.customers.find(c => !c.fulfilled && !c.breached && c.kind === 'milestone' && (!c.nature || c.nature === pill.nature) && (pill.turn || 1) < (c.minTurn || 1));
            if (ms) targetGapLine = `距贵客${esc(ms.name)}还差 ${(ms.minTurn || 1) - (pill.turn || 1)} 转`;
          }
          if (!targetGapLine) {
            const tr = state.customers.find(c => !c.fulfilled && !c.breached && c.kind === 'treasure' && (!c.nature || c.nature === pill.nature) && (pill.turn || 1) < (c.minTurn || 1));
            if (tr) targetGapLine = `距换宝客${esc(tr.name)}还差 ${(tr.minTurn || 1) - (pill.turn || 1)} 转`;
          }
          return targetGapLine ? `<div class="fs-target-gap-line fs-num" id="fsTargetGapLine">${targetGapLine}</div>` : '';
        })()}

        ${isQuenched ? `
          <div class="fs-quenched-banner">旧镇符化灰压住暴火 · 炉火已熄，请趁余温收丹</div>
        ` : isMaxTurn ? `
          <div class="fs-hundred-banner">百转已成 · 请即刻收丹</div>
        ` : isTutFirstFurnace ? '' : (() => {
          const goodPct = Math.round(((probs.out.success || 0) + (probs.out.big || 0)) * 100);
          const boomPct = shownExplode >= 0.1 ? Math.round(shownExplode * 100) : Number((shownExplode * 100).toFixed(1));
          return `
            <button type="button" class="fs-odds-toggle" id="btnToggleOdds" aria-expanded="${oddsDetailOpen ? 'true' : 'false'}" title="点击展开或收起五项详细概率">
              <div class="fs-odds-band ${shownExplode > 0.2 ? 'is-warn-risk' : ''}">
                <div class="seg-explode" style="width:${(shownExplode * 100).toFixed(1)}%"></div>
                <div class="seg-damage" style="width:${((sealProtection ? probs.risk.damage : probs.out.damage) * 100).toFixed(1)}%"></div>
                <div class="seg-hold" style="width:${(probs.out.hold * 100).toFixed(1)}%"></div>
                <div class="seg-success" style="width:${(probs.out.success * 100).toFixed(1)}%"></div>
                <div class="seg-big" style="width:${(probs.out.big * 100).toFixed(1)}%"></div>
              </div>
              <div class="fs-odds-summary fs-num">
                <span class="is-good"><i class="fs-odd-dot dot-good"></i>成功 ${goodPct}%</span>
                <span class="${shownExplode > 0.2 ? 'is-warn' : ''}"><i class="fs-odd-dot ${sealProtection ? 'dot-shield' : 'dot-boom'}"></i>${sealProtection ? `镇炉印 ${sealLeft}/2` : `炸炉 ${boomPct}%`}</span>
                <span class="fs-odds-caret">${oddsDetailOpen ? '收起 ▴' : '详情 ▾'}</span>
              </div>
            </button>

            ${oddsDetailOpen ? `
              <div class="fs-odds-cols">
                ${outcomeEntries.map(o => `
                  <div class="fs-odd-cell ${o.cls} ${Math.abs(o.val - maxOddVal) < 1e-4 ? 'is-top' : ''} ${o.key === 'explode' && o.val > 0.2 ? 'is-warn' : ''}">
                    <span class="fs-odd-label">${o.label}</span>
                    <span class="fs-odd-val fs-num">${(o.val * 100).toFixed(o.val >= 0.1 ? 0 : 1)}%</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          `;
        })()}

        ${(pill.yuanPool > 0 || pill.yuanBonus > 0 || pill.ritualSafe > 0) ? `
          <div class="fs-yuan-strip fs-num" data-yuan-help="1" role="button" tabindex="0" title="跨过 9 / 18 / 27 转时，余火将并入药力">
            <div class="fs-yuan-row">
              <span>${pill.ritualSafe > 0 ? `免炸冲刺 · 剩 ${pill.ritualSafe} 步` : `余火 +${Math.round(pill.yuanPool)} · ${nextNode}转入药`}</span>
              ${pill.yuanBonus > 0 ? `<strong>已入药 +${pill.yuanBonus}</strong>` : ''}
            </div>
            ${pill.yuanBonus > 0 ? '' : `<div class="fs-yuan-track"><i style="width:${yuanPct}%"></i></div>`}
          </div>
        ` : ''}
        ${currentTutorialBadge('collect')}
      </aside>
    `;
  }

  function renderStockPanelHtml() {
    const pill = state.furnace;
    const isBrewing = !!(pill && !pill.ended);
    const stage2Plus = isTutorialStageAtLeast2();
    const availablePrimers = PRIMERS.filter(p => stage2Plus ? (p.tier === 0 || state.upgrades.channel >= 1) : p.id === 'warm_wood');
    const availableCrafts = (state.upgrades.channel >= 2 || state.day >= 5) ? (Crafts?.defs || []) : [];
    const selected = getPrimerDef(state.selectedPrimer);
    const heavyLocked = state.day < 4 || state.rep <= 2;
    const showMarket = stage2Plus;
    const activeTab = availableCrafts.length > 0 && state.primerTab === 'craft' ? 'craft' : 'pill';
    const regCost = effectivePrimerPrice(selected, 'regular');
    const grassUsed = state.freeGrassUsedDay === state.day;
    const isBroke = state.coins < regCost;
    const heavyFlatLeft = Math.max(0, 2 - (state.heavyStartsToday || 0));
    const heavySurchargePct = 30 * Math.max(0, (state.heavyStartsToday || 0) - 1);
    const showDay1Gift = state.day === 2 && !state.day1AdToolClaimed && !state.finished;
    const activeDemands = state.customers.filter(c => !c.fulfilled && !c.breached && c.kind !== 'notice');
    const demandSummaryText = (() => {
      if (!showMarket || activeDemands.length === 0) return '';
      const tags = [];
      for (const c of activeDemands) {
        let tag = '';
        if (c.kind === 'final') tag = '终考仙丹';
        else if (c.kind === 'treasure') tag = (c.minTurn || 1) > 1 ? `换宝 ${c.minTurn}转+` : '换宝';
        else if (c.kind === 'milestone') tag = `贵客${natureName(c.nature)}${c.minTurn || 1}转+`;
        else if (c.isCraftBuyer) tag = '收丹器';
        else if (c.nature === 'warm') tag = (c.minTurn || 1) > 1 ? `热丹 ${c.minTurn}转+` : '热丹';
        else if (c.nature === 'cool') tag = (c.minTurn || 1) > 1 ? `寒丹 ${c.minTurn}转+` : '寒丹';
        else if ((c.minTurn || 1) > 1) tag = `${c.minTurn}转+`;
        else tag = '任意丹';
        if (tag && !tags.includes(tag)) tags.push(tag);
      }
      const shown = tags.slice(0, 3).join(' · ');
      return activeDemands.length > 3 || tags.length > 3 ? `${shown} 等${activeDemands.length}客` : shown;
    })();

    const productItems = state.rack.map((item, idx) => ({ item, idx }));
    let activeEntry = productItems.find(x => x.idx === selectedRackIndex) || null;
    if (!activeEntry && productItems.length > 0 && stockTab === 'products') {
      activeEntry = productItems[0];
      selectedRackIndex = activeEntry.idx;
    }

    let bodyHtml = '';
    if (stockTab === 'materials') {
      const tierForPrimer = (activeTab === 'pill' && state.selectedTier === 'heavy' && !heavyLocked && stage2Plus) ? 'heavy' : 'regular';
      const currentEntries = activeTab === 'pill' ? availablePrimers : availableCrafts;
      const marketStamp = state.market.badge.startsWith('↑')
        ? `涨${state.market.badge.slice(1)}`
        : (state.market.id === 'm_scar' ? '裂丹涨价' : state.market.id === 'm_high' ? '高转涨价' : state.market.badge);
      const tutPrimerFocus = state.tutorial?.active && !isBrewing && !heldPrimer
        ? (state.tutorial.step === '1A' ? 'warm_wood' : state.tutorial.step === '2B' ? 'frost_ice' : '')
        : '';

      bodyHtml = `
        ${availableCrafts.length > 0 ? `
          <div class="fs-primer-tabs">
            <button type="button" class="fs-primer-tab-btn ${activeTab === 'pill' ? 'is-active' : ''}" data-primer-tab="pill">丹引 (${availablePrimers.length})</button>
            <button type="button" class="fs-primer-tab-btn ${activeTab === 'craft' ? 'is-active' : ''}" data-primer-tab="craft">丹器 (${availableCrafts.length})</button>
          </div>
        ` : ''}
        ${activeTab === 'pill' && state.day >= 4 && stage2Plus ? `
          <div class="fs-tier-block">
            <div class="fs-tier-toggle" role="group" aria-label="投料档位">
              <button type="button" class="${tierForPrimer === 'regular' ? 'is-active' : ''}" data-tier-pick="regular">常规主引</button>
              <button type="button" class="${tierForPrimer === 'heavy' ? 'is-active' : ''}" data-tier-pick="heavy" ${heavyLocked ? 'disabled' : ''}>${heavyLocked ? '灵材（声望≤2停供）' : `灵材 · 10转起${heavySurchargePct > 0 ? ` (+${heavySurchargePct}%)` : ''}`}</button>
            </div>
            <div class="fs-tier-note fs-num">${heavyLocked ? '声望达 3 点后恢复供应灵材' : `提药力上限 · 今日余 ${heavyFlatLeft} 次平价`}</div>
          </div>
        ` : ''}
        ${activeTab === 'craft' ? '<div class="fs-stock-market-note">丹器可交 [收丹器] 掌柜、任意丹或高转客求</div>' : ''}
        <div class="fs-herb-grid">
          ${currentEntries.map(entry => {
            const isCraft = activeTab === 'craft';
            const def = isCraft ? getPrimerDef(entry.id) : entry;
            const tier = isCraft ? 'regular' : tierForPrimer;
            const cost = effectivePrimerPrice(def, tier);
            const disc = isCraft ? 0 : (tier === 'heavy' ? (state.heavyDiscount || 0) : (state.regularDiscount || 0));
            const hit = showMarket && primerMatchesMarket(def);
            const demandHit = showMarket && activeDemands.length > 0 && (isCraft ? activeDemands.some(c => c.isCraftBuyer) : activeDemands.some(c => c.nature && c.nature === def.nature));
            const isHeld = !!(heldPrimer && heldPrimer.primerId === def.id && !heldPrimer.useCredit);
            const shortName = def.name.replace('主引', '');
            const natureKey = isCraft ? 'neutral' : (def.nature || 'neutral');
            const isTutFocus = tutPrimerFocus === def.id;
            return `
              <button type="button" class="fs-herb-slot ${isHeld ? 'is-held' : ''} ${state.selectedPrimer === def.id ? 'is-selected' : ''} ${hit ? 'is-market-hot' : ''} ${isTutFocus ? 'is-tut-focus' : ''}" data-nature="${natureKey}" data-herb-primer="${def.id}" data-herb-tier="${tier}" title="${esc(def.name)} · ${esc(PROTOTYPES[def.proto].desc)}${demandHit ? ' · 匹配今日客求' : ''}${hit ? ` · ${esc(state.market.text)}` : ''}" ${isBrewing ? 'aria-disabled="true"' : ''}>
                <canvas class="fs-herb-canvas" data-primer-canvas="${def.id}" data-primer-tier="${tier}" width="56" height="56" aria-hidden="true"></canvas>
                <span class="fs-herb-meta">
                  <strong>
                    <span class="fs-herb-title">${esc(shortName)}</span>
                    <span class="fs-herb-badges">
                      ${demandHit ? '<em class="fs-demand-stamp">客求</em>' : ''}
                      ${hit ? `<em class="fs-market-stamp">${esc(marketStamp)}</em>` : ''}
                      <em class="fs-proto-seal ${PROTOTYPES[def.proto].cls}">${PROTOTYPES[def.proto].label}</em>
                    </span>
                  </strong>
                  <small class="fs-num">${cost === 0 ? '赠引 0钱' : `${cost}钱${disc ? `（减${disc}）` : ''}`}${!isCraft && def.potencyMult > 1 ? ` · 药力+${Math.round((def.potencyMult - 1) * 100)}%` : ''}</small>
                </span>
              </button>
            `;
          }).join('')}
        </div>
        ${heldPrimer ? (() => {
          if (heldPrimer.tier === 'free_grass') {
            return stage2Plus
              ? '<div class="fs-proto-tip"><span>免费粗草：零本开炉，但催炼不会积攒护炉符。</span></div>'
              : '<div class="fs-proto-tip"><span>免费粗草：每日免费应急草料，药力较低。</span></div>';
          }
          const hp = getPrimerDef(heldPrimer.primerId);
          const pr = hp && PROTOTYPES[hp.proto];
          return pr ? `<div class="fs-proto-tip"><em class="fs-proto-seal ${pr.cls}">${pr.label}</em><span>${esc(pr.desc)}</span></div>` : '';
        })() : ''}
        ${currentTutorialBadge('primer')}
        ${(state.tutorial?.active && (state.tutorial.step === '0' || state.tutorial.step === '1A')) ? '' : `
        <div class="fs-stock-foot">
          <button type="button" class="fs-btn-sm ${heldPrimer?.tier === 'free_grass' ? 'is-held' : ''}" id="btnHoldFreeGrass" title="${stage2Plus ? '免费粗草，催炼不攒护炉符' : '每日免费应急草料，药力较低'}" ${grassUsed || isBrewing ? 'disabled' : ''}>
            ${grassUsed ? '今日粗草已用' : '免费粗草 · 0钱'}
          </button>
          ${isBroke ? `
            <button type="button" class="fs-btn-sm ${heldPrimer?.useCredit ? 'is-held' : ''}" id="btnHoldCredit" ${state.rep <= 1 || isBrewing ? 'disabled' : ''}>
              ${state.rep <= 1 ? '声望仅剩 1，不可再赊' : '扣 1 声望赊药材'}
            </button>
          ` : ''}
        </div>
        `}
      `;
    } else {
      const selItem = activeEntry?.item || null;
      const selIdx = activeEntry ? activeEntry.idx : -1;
      const directMatches = selItem ? state.customers.filter(c => matchCustomerForPill(c, selItem)) : [];
      const primaryDeliverCust = directMatches.find(c => c.kind === 'treasure')
        || directMatches.reduce((best, cur) => (!best || pillMarketQuote(selItem, cur) > pillMarketQuote(selItem, best) ? cur : best), null);
      const primaryDeliverCid = primaryDeliverCust?.cid || null;
      // 让主推荐在短屏也先出现，保留其他报价的相对顺序。
      if (primaryDeliverCust) directMatches.unshift(...directMatches.splice(directMatches.indexOf(primaryDeliverCust), 1));
      const anyFinalIdx = state.rack.findIndex(isFinalQualified);

      bodyHtml = `
        <div class="fs-rack-cap-row fs-subtext">
          <span>展架成丹 · ${state.rack.length} 件</span>
        </div>
        ${lastCollectedFinalBanner ? `
          <div class="fs-final-result-card">
            <div>
              <strong>长生仙丹出炉 · ${lastCollectedFinalBanner.turn}转</strong>
              <small>药力 ${lastCollectedFinalBanner.potency}，已满足终考门槛</small>
            </div>
            ${anyFinalIdx >= 0 ? `<button type="button" class="fs-btn-gold fs-btn-sm" id="btnEarlyFinalSubmit">${state.day < 21 ? '提前献丹通关' : '献丹通关'}</button>` : ''}
          </div>
        ` : ''}
        ${productItems.length === 0 ? `
          <div class="fs-stock-empty">尚无成丹</div>
        ` : `
          <div class="fs-pill-grid">
            ${productItems.map(({ item, idx }) => {
              const hasMatch = state.customers.some(c => matchCustomerForPill(c, item));
              const isFinal = isFinalQualified(item);
              return `
                <button type="button" class="fs-pill-slot ${idx === selIdx ? 'is-selected' : ''} ${isFinal ? 'is-final-pill' : ''}" data-select-rack="${idx}" ${isFinal ? 'title="长生仙丹 · 已护持（防误卖）"' : ''}>
                  <canvas class="fs-rack-thumb" data-pill-canvas="${idx}" width="64" height="64"></canvas>
                  <strong class="fs-num">${item.turn}转</strong>
                  <small class="fs-num">${pillPotency(item)}</small>
                  ${isFinal ? '<small class="fs-final-tag">仙丹</small>' : ''}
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
              ${isFinalQualified(selItem) ? `
                <div class="fs-match-line">长生仙丹 · 已护持（防误卖）</div>
                <button type="button" class="fs-btn-gold fs-btn-sm" id="btnEarlyFinalSubmitCard" style="width:100%;">${state.day < 21 ? '提前献丹通关' : '献丹通关'}</button>
              ` : ''}
              <div class="fs-sel-actions">
                ${(state.tutorial?.active && state.tutorial.step === '1D' && directMatches.length > 0) ? `
                  <button type="button" class="fs-choice-btn fs-btn-primary is-tut-focus" id="btnGoCounterTut">
                    <span class="fs-choice-left"><img class="fs-choice-icon" src="assets/warm-cinnabar/ui/submit-mark.svg" alt="" /><span>去前堂交付${esc(primaryDeliverCust?.name || '来客')}</span></span>
                    <strong>前往前堂 ›</strong>
                  </button>
                ` : directMatches.map(c => {
                  const isPrimary = c.cid === primaryDeliverCid;
                  if (c.kind === 'treasure') {
                    return `<button type="button" class="fs-choice-btn ${isPrimary ? 'fs-btn-gold' : ''}" data-stock-deliver="${c.cid}">
                      <span class="fs-choice-left"><img class="fs-choice-icon" src="assets/warm-cinnabar/ui/submit-mark.svg" alt="" /><span>交付${esc(c.name)}</span></span>
                      <strong>三选一法器</strong>
                    </button>`;
                  }
                  if (c.kind === 'final') {
                    return `<button type="button" class="fs-choice-btn fs-btn-gold" data-stock-deliver="${c.cid}"><span>交付长生仙丹</span><strong>献丹通关</strong></button>`;
                  }
                  return `<button type="button" class="fs-choice-btn ${isPrimary ? 'fs-btn-primary' : ''}" data-stock-deliver="${c.cid}">
                    <span class="fs-choice-left"><img class="fs-choice-icon" src="assets/warm-cinnabar/ui/submit-mark.svg" alt="" /><span>交付${esc(c.name)}</span></span>
                    <strong>+${pillMarketQuote(selItem, c)} 钱</strong>
                  </button>`;
                }).join('')}
              </div>
              ${directMatches.length === 0 ? '<div class="fs-stock-empty">暂无对口来客，可留待次日</div>' : ''}
            </div>
          ` : ''}
        `}
      `;
    }

    return `
      <aside class="fs-stock-panel" id="fsStockPanel" aria-label="药匣">
        <div class="fs-stock-head">
          <strong class="fs-serif">药匣</strong>
        </div>
        ${(state.tutorial?.active && (state.tutorial.step === '0' || state.tutorial.step === '1A')) ? '' : `
        <div class="fs-stock-tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${stockTab === 'materials'}" data-stock-tab="materials">${heavyLocked ? '药引' : '药引 / 灵材'}</button>
          <button type="button" role="tab" aria-selected="${stockTab === 'products'}" data-stock-tab="products">展架成丹${productItems.length ? ` (${productItems.length})` : ''}</button>
        </div>
        `}
        <div class="fs-stock-body">
          ${showMarket ? `<div class="fs-stock-market" id="fsStockMarketBar" title="${esc(state.market.detail || state.market.text)}">今日行情：${esc(state.market.text)}</div>` : ''}
          ${demandSummaryText ? `<button type="button" class="fs-stock-demands-btn" id="btnStockDemandsSummary" title="点击查看今日来客详情"><span class="fs-stock-demands-copy">今日客求：${esc(demandSummaryText)}</span><span class="fs-stock-demands-more">详情 ▸</span></button>` : ''}
          ${state.heavyUnlockBanner ? `
            <div class="fs-unlock-note" id="fsHeavyUnlockBanner">
              <span><strong>灵材已开放</strong>：10 转起手提药力上限，每日余 2 次平价，超额加价 30%。</span>
              <button type="button" class="fs-btn-xs" data-dismiss-unlock="heavy">知道了</button>
            </div>
          ` : ''}
          ${state.craftUnlockBanner ? `
            <div class="fs-unlock-note" id="fsCraftUnlockBanner">
              <span><strong>丹器试炼已开放</strong>：器铺掌柜开始收购丹器，可在药匣切到丹器坯料试炼。</span>
              <button type="button" class="fs-btn-xs" data-dismiss-unlock="craft">知道了</button>
            </div>
          ` : ''}
          ${showDay1Gift ? `
            <button type="button" class="fs-btn-gold fs-btn-sm" id="btnDay1AdTool" style="width:100%;">
              稳过铺租 · 免费赠法器（三选一）
            </button>
          ` : ''}
          ${bodyHtml}
        </div>
      </aside>
    `;
  }

  function bindStockPanelEvents() {
    document.getElementById('btnStockDemandsSummary')?.addEventListener('click', () => {
      openCompendiumModal('demands');
    });

    document.getElementById('btnDay1AdTool')?.addEventListener('click', () => {
      claimDay1AdTool();
    });

    document.querySelectorAll('[data-dismiss-unlock]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.dismissUnlock === 'heavy') state.heavyUnlockBanner = false;
        if (btn.dataset.dismissUnlock === 'craft') state.craftUnlockBanner = false;
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-stock-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        stockTab = btn.dataset.stockTab;
        if (stockTab === 'products' && selectedRackIndex < 0) {
          selectedRackIndex = state.rack.length ? 0 : -1;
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
        playTone('ui_click');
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
        if (e.button !== 0 || (state.furnace && !state.furnace.ended)) return;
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
        const primerId = btn.dataset.herbPrimer;
        const tier = btn.dataset.herbTier || 'regular';
        if (heldPrimer && heldPrimer.primerId === primerId && heldPrimer.tier === tier && !heldPrimer.useCredit) {
          heldPrimer = null;
          playTone('ui_click');
          render();
          return;
        }
        playTone('ui_click');
        state.selectedPrimer = primerId;
        state.selectedTier = tier;
        heldPrimer = { primerId, tier, useCredit: false };
        lastSelectedHerbRect = typeof btn.getBoundingClientRect === 'function' ? btn.getBoundingClientRect() : null;
        saveState();
        render();
      });
    });

    document.getElementById('btnHoldFreeGrass')?.addEventListener('click', () => {
      if (state.furnace && !state.furnace.ended) return;
      playTone('ui_click');
      heldPrimer = { primerId: state.selectedPrimer, tier: 'free_grass', useCredit: false };
      render();
    });

    document.getElementById('btnHoldCredit')?.addEventListener('click', () => {
      if ((state.furnace && !state.furnace.ended) || state.rep <= 1) return;
      playTone('ui_click');
      heldPrimer = { primerId: state.selectedPrimer, tier: 'regular', useCredit: true };
      render();
    });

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

    const activeSelItem = state.rack[selectedRackIndex];
    if (activeSelItem) {
      document.querySelectorAll('[data-stock-deliver]').forEach(btn => {
        btn.addEventListener('click', () => sellPillToCustomer(activeSelItem, btn.dataset.stockDeliver, selectedRackIndex));
      });
    }

    document.getElementById('btnEarlyFinalSubmit')?.addEventListener('click', () => openEarlyFinalConfirm());
    document.getElementById('btnEarlyFinalSubmitCard')?.addEventListener('click', () => openEarlyFinalConfirm(selectedRackIndex));
  }

  function renderFurnaceView(hitstop = '') {
    checkFeatureUnlockHints();
    const main = document.getElementById('fsMain');
    const pill = state.furnace;
    const isBrewing = !!(pill && !pill.ended);
    const probs = isBrewing ? computeProbs(pill) : { available: false };
    const riskExplode = isBrewing && probs.risk ? probs.risk.explode : 0;
    const riskCls = riskExplode >= 0.45 ? 'is-risk-critical' : riskExplode >= 0.25 ? 'is-risk-high' : '';
    const highPressure = isBrewing && probs.available && !probs.safeRun && riskExplode >= 0.30;
    const auraTier = isBrewing ? qualityAtTurn(pill.turn || 1) : 0;
    const activeCustomers = state.customers.filter(c => !c.fulfilled && !c.breached && c.kind !== 'notice');
    const matchedCustomers = isBrewing ? activeCustomers.filter(c => matchCustomerForPill(c, pill)) : [];
    const bestCust = matchedCustomers.find(c => c.kind === 'treasure') || matchedCustomers.reduce((best, cur) => (!best || pillMarketQuote(pill, cur) > pillMarketQuote(pill, best) ? cur : best), null);
    const bestQuote = bestCust && bestCust.kind !== 'treasure' ? pillMarketQuote(pill, bestCust) : 0;
    const bubbleValid = state.guestBubble && state.guestBubble.until > Date.now();
    const feedbackValid = state.lastFeedback?.text && state.lastFeedback.until > Date.now();
    const heldDef = heldPrimer ? getPrimerDef(heldPrimer.primerId) : null;
    const heldLabel = heldPrimer ? (heldPrimer.tier === 'free_grass' ? '免费粗草' : heldPrimer.useCredit ? `赊药材·${heldDef.name.replace('主引', '')}` : heldDef.name.replace('主引', '')) : '';
    const extremeBroke = isExtremeBrokeState();
    const showStep0 = !!(state.tutorial?.active && state.tutorial.step === '0' && !isBrewing);
    const isQuenched = isBrewing && !!pill.quenched;
    const showOldTalisman = state.day === 1 && !state.oldTalismanUsed;
    const talismanHeatCls = isBrewing && ((pill.tutGreedPushes || 0) >= 1 || (!probs.safeRun && riskExplode >= 0.40))
      ? 'is-critical'
      : (isBrewing && !probs.safeRun && riskExplode >= 0.22 ? 'is-heating' : '');

    const fireInnerHtml = `
      ${currentTutorialBadge('fire')}
      ${isBrewing ? (isQuenched ? `
        <div class="fs-empty-hearth-note fs-quenched-hearth-note">炉火已熄 · 趁余温收丹</div>
      ` : `
        <button type="button" class="${(pill.safeBuffer > 0 || (canUseRitual() && pill.ritualSafe === 0)) && pill.turn < 100 ? 'fs-btn-gold' : 'fs-btn-primary'} fs-fire-btn ${holdRefineActive ? 'is-holding' : ''} ${state.tutorial?.active && state.tutorial.step === '1B' ? 'is-tut-focus' : ''}" id="btnRefine" ${pill.turn >= 100 ? 'disabled' : ''}>
          ${pill.turn >= 100 ? '百转已成' : pill.safeBuffer > 0 ? `安全连催 · 剩${pill.safeBuffer}` : pill.ritualSafe > 0 ? `免炸冲刺 · 剩${pill.ritualSafe}` : canUseRitual() ? '开启免炸冲刺' : '催 炼'}
        </button>
        <div class="fs-empty-hearth-note" id="holdRefineHint" ${!holdRefineActive && (state.uiHints?.holdUses || 0) >= 3 ? 'hidden' : ''}>${holdRefineActive ? '连催中 · 遇变即停' : '按住可连催'}</div>
        ${hasTool('ignite_pearl') && canUseRitual() && !pill.ritualSafe && (pill.toolUses.ignite || 0) < 2 && pill.turn >= 9 && probs.available && riskExplode >= 0.3 ? '<button type="button" class="fs-btn-sm" id="btnWagerRefine">引爆珠 · 留符催炼</button>' : ''}
      `) : (() => {
        if (extremeBroke) {
          return `<button type="button" class="fs-broke-end-btn" id="btnBrokeEndDay">今日已无本钱起炉，请点「敲铃打烊」明日领免费草再战</button>`;
        }
        const ls = state.lastStart;
        const lsDef = ls && ls.tier !== 'free_grass' ? getPrimerDef(ls.primerId) : null;
        const canRepeat = !heldPrimer && ls && lsDef && isTutorialStageAtLeast2() &&
          (ls.tier !== 'heavy' || (!lsDef.isCraft && state.day >= 4 && state.rep > 2));
        const repeatCost = canRepeat ? effectivePrimerPrice(lsDef, ls.tier) : 0;
        const repeatBtn = canRepeat && state.coins >= repeatCost
          ? `<button type="button" class="fs-btn-sm fs-repeat-btn" id="btnRepeatLastPrimer">续用：${esc(lsDef.name.replace('主引', ''))}（${ls.tier === 'heavy' ? '灵材' : '常规'} · ${repeatCost}钱）</button>`
          : '';
        const hearthChips = [];
        if (pill?.endReason === 'explode') hearthChips.push({ text: '丹散炉息 · 取药引再炼', cls: 'is-warn' });
        if ((state.ashCarry || 0) > 0) hearthChips.push({ text: `灰烬匣余火 ${state.ashCarry}`, cls: 'is-gold' });
        if (state.ashTurnCarry) hearthChips.push({ text: `继承 ${state.ashTurnCarry} 转`, cls: 'is-gold' });
        return `${repeatBtn}${hearthChips.length > 0 ? `<div class="fs-empty-hearth-note fs-hearth-chips">${hearthChips.map(c => `<span class="fs-hearth-chip ${c.cls}">${esc(c.text)}</span>`).join('')}</div>` : ''}`;
      })()}
    `;

    const showRiteArc = isTutorialStageAtLeast2();
    const hasToolRail = !!(state.equipped && state.equipped.length > 0);
    const existingStage = document.getElementById('fsSceneStage');
    const canReuseBrewingStage = isBrewing &&
      existingStage &&
      existingStage.classList.contains('is-furnace') &&
      existingStage.dataset.brewing === '1' &&
      existingStage.dataset.quenched === (isQuenched ? '1' : '0') &&
      document.getElementById('fsPillAnchor') &&
      document.getElementById('fsFireAnchor');

    if (canReuseBrewingStage) {
      existingStage.className = `fs-scene-stage is-furnace ${pill.ritualSafe > 0 ? 'is-rushing' : ''} ${isQuenched ? 'is-quenched' : ''} ${riskCls} ${hitstop || ''}`.trim();
      const oldTalEl = document.getElementById('fsOldTalisman');
      if (showOldTalisman) {
        if (oldTalEl) {
          oldTalEl.className = `fs-old-talisman ${talismanHeatCls}`.trim();
        }
      } else if (oldTalEl) {
        oldTalEl.remove();
      }
      const oldArc = document.getElementById('fsRiteArc');
      if (showRiteArc) {
        if (oldArc) oldArc.outerHTML = renderRiteArcSvg();
        else {
          const anchorAfter = document.getElementById('fsFanProp') || document.getElementById('fsLivingFire');
          if (anchorAfter) anchorAfter.insertAdjacentHTML('afterend', renderRiteArcSvg());
        }
      } else if (oldArc) {
        oldArc.remove();
      }
      const pillAnchor = document.getElementById('fsPillAnchor');
      if (pillAnchor) {
        pillAnchor.className = `fs-pill-anchor ${pill.ritualSafe > 0 ? 'is-rush' : ''} ${riskCls} ${highPressure ? 'is-risk-pressure' : ''}`.trim();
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

      const oldRail = document.getElementById('fsFurnaceToolRailWrap');
      if (oldRail) oldRail.outerHTML = renderFurnaceToolRailHtml();
      const oldJudge = document.getElementById('fsFurnaceJudgment');
      if (oldJudge) oldJudge.outerHTML = renderFurnaceJudgmentHtml(pill, probs, matchedCustomers, bestCust, bestQuote);
      const oldStock = main.querySelector('.fs-stock-panel');
      if (oldStock) oldStock.outerHTML = renderStockPanelHtml();
    } else {
      const topStageTut = !isBrewing ? currentTutorialBadge('demands') : '';
      main.innerHTML = `
        <div class="fs-work-shell ${isBrewing ? 'is-mobile-brewing' : ''} ${hasToolRail ? 'has-tool-rail' : ''}">
          <section class="fs-scene-stage is-furnace ${isBrewing && pill.ritualSafe > 0 ? 'is-rushing' : ''} ${isQuenched ? 'is-quenched' : ''} ${riskCls} ${hitstop || ''}" id="fsSceneStage" data-brewing="${isBrewing ? '1' : '0'}" data-quenched="${isQuenched ? '1' : '0'}">
            <img class="fs-stage-bg" src="assets/scene-entry/warm-cinnabar/furnace-desktop-${isBrewing ? 'open' : 'closed'}.webp" alt="" draggable="false" />
            ${isBrewing ? `
              <img class="fs-stage-front" src="assets/scene-entry/warm-cinnabar/furnace-desktop-front.webp" alt="" draggable="false" />
            ` : ''}
            <div class="fs-living-fire" id="fsLivingFire" aria-hidden="true"></div>
            ${isBrewing && !isQuenched ? '<img class="fs-fan-prop" id="fsFanProp" src="assets/warm-cinnabar/props/fan.webp" alt="" draggable="false" aria-hidden="true" />' : ''}
            ${showRiteArc ? renderRiteArcSvg() : ''}
            ${showOldTalisman ? `
              <div class="fs-old-talisman ${talismanHeatCls}" id="fsOldTalisman" ${showStep0 ? 'style="pointer-events:none;"' : ''} title="炉肩旧镇符：祖父留下的老镇火符，只经得住一次暴火" aria-label="炉肩旧镇符">
                <span class="fs-old-talisman-glyph">旧镇符</span>
              </div>
            ` : ''}

            ${!isBrewing ? `
              <button type="button" class="fs-mouth-hotspot ${heldPrimer ? 'is-target-lit' : ''}" id="btnFurnaceMouth" aria-label="${heldPrimer ? `投入${heldLabel}` : '丹炉炉口'}">
                ${heldPrimer ? `<span class="fs-mouth-tag">点击炉口 · 投入${esc(heldLabel)}</span>` : ''}
              </button>
              ${heldPrimer ? `<button type="button" class="fs-btn-sm fs-put-back-btn" id="btnCancelHold">放回</button>` : ''}
            ` : `
              <div class="fs-pill-anchor ${pill.ritualSafe > 0 ? 'is-rush' : ''} ${isQuenched ? 'is-quenched' : ''} ${riskCls} ${highPressure ? 'is-risk-pressure' : ''}" id="fsPillAnchor" data-aura-tier="${auraTier}" role="button" tabindex="0" style="cursor:pointer;pointer-events:auto;" aria-label="${isQuenched ? '趁余温抢收' : '点击丹炉催炼'}">
                <div class="fs-pill-bed">
                  <div class="fs-pill-aura" aria-hidden="true"></div>
                  <div class="fs-pill-pressure-ring" aria-hidden="true"></div>
                  <canvas class="fs-pill-canvas" data-pill-canvas="furnace" width="160" height="160"></canvas>
                  <div class="fs-pill-surface-fx" aria-hidden="true">
                    <div class="fs-pill-rune-sweep"></div>
                    <div class="fs-pill-crack-glow"></div>
                  </div>
                  <div class="fs-pill-shield-arc" aria-hidden="true"></div>
                </div>
              </div>
              ${isQuenched ? '<button type="button" class="fs-mouth-hotspot is-quenched-collect" id="btnFurnaceMouth" aria-label="趁余温抢收"></button>' : ''}
            `}

            <div class="fs-fire-anchor" id="fsFireAnchor">
              ${fireInnerHtml}
            </div>

            ${topStageTut}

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

            ${showStep0 ? (window.OpeningSequence ? window.OpeningSequence.renderHtml() : `
              <div class="fs-opening-overlay" id="fsOpeningOverlay" role="dialog" aria-label="新局开场指引">
                <div class="fs-opening-card">
                  <h3>九转丹坊 · 掌柜须知</h3>
                  <p class="fs-opening-lead">21 天内经营丹坊、按期交铺租，炼出镇店长生仙丹向京使交差。</p>
                  <button type="button" class="fs-btn-primary" id="btnOpeningStart">开炉营业</button>
                </div>
              </div>
            `) : ''}
          </section>

          ${renderFurnaceToolRailHtml()}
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

    const openingOverlayEl = document.getElementById('fsOpeningOverlay');
    if (openingOverlayEl && window.OpeningSequence) {
      window.OpeningSequence.mount(openingOverlayEl, () => {
        state.tutorial.step = '1A';
        saveState();
        render();
      }, { playTone });
    } else {
      document.getElementById('btnOpeningStart')?.addEventListener('click', () => {
        state.tutorial.step = '1A';
        saveState();
        render();
      });
    }
    document.getElementById('btnBrokeEndDay')?.addEventListener('click', () => endDay(false));
    document.getElementById('btnFurnaceMouth')?.addEventListener('click', () => {
      if (state.furnace && !state.furnace.ended && state.furnace.quenched) {
        collectPill();
        return;
      }
      if (heldPrimer) {
        commitHeldPrimer();
      } else {
        stockTab = 'materials';
        render();
        if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.showInnerVoice === 'function') {
          window.SpotJuice.showInnerVoice('炉里还空着，先从药匣拣味药引。', 3200);
        } else {
          setTransientFeedback('请先在药匣选取药引', '');
        }
      }
    });
    const handleRefineClick = () => {
      if (holdRefineDidAuto) {
        holdRefineDidAuto = false;
        return;
      }
      if (pendingRefineTimer) return;
      if (!state.furnace || state.furnace.ended || state.furnace.quenched || state.furnace.turn >= 100) return;
      if (state.furnace.safeBuffer > 0) {
        activateSafeBuffer();
      } else if (canUseRitual() && state.furnace.ritualSafe === 0) {
        activateRush();
      } else {
        triggerRefineWithWindup({ isHold: false });
      }
    };
    const pillAnchorEl = document.getElementById('fsPillAnchor');
    if (pillAnchorEl) {
      pillAnchorEl.onclick = () => {
        if (!state.furnace || state.furnace.ended) return;
        if (state.furnace.quenched) {
          collectPill();
          return;
        }
        handleRefineClick();
      };
    }
    document.getElementById('btnGoCounterTut')?.addEventListener('click', () => {
      clearToast();
      openMenu = null;
      heldPrimer = null;
      selectedToolId = null;
      playTone('ui_click');
      state.view = 'counter';
      render();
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
    refineBtn?.addEventListener('click', handleRefineClick);
    document.getElementById('btnWagerRefine')?.addEventListener('click', refineStep);
    document.getElementById('btnCollect')?.addEventListener('click', collectPill);
    document.getElementById('btnToggleOdds')?.addEventListener('click', () => {
      oddsDetailOpen = !oddsDetailOpen;
      render();
    });
    main.querySelectorAll('#fsFurnaceJudgment [data-proto-help]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pr = PROTOTYPES[btn.dataset.protoHelp];
        if (pr) showToast(`${pr.label}型：${pr.desc}`);
      });
    });
    main.querySelectorAll('#fsFurnaceJudgment [data-scar-help]').forEach(btn => {
      btn.addEventListener('click', () => {
        const scars = Number(btn.dataset.scarHelp || 0);
        const isCrack = btn.dataset.scarProto === 'crack';
        showToast(isCrack
          ? `丹体当前带有 ${scars} 道伤痕，裂炉每道伤痕使售价提高 12%。`
          : `丹体当前带有 ${scars} 道伤痕（来自炼丹受损）。`);
      });
    });
    main.querySelectorAll('#fsFurnaceJudgment [data-yuan-help]').forEach(el => {
      el.addEventListener('click', () => {
        showToast('跨过 9 / 18 / 27 转等九转节点时，当前余火将并入本丹药力。');
      });
    });
    main.querySelectorAll('#fsFurnaceToolRail [data-tool-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.toolId;
        selectedToolId = selectedToolId === tid ? null : tid;
        render();
      });
    });
    document.getElementById('btnCloseToolPopover')?.addEventListener('click', () => {
      selectedToolId = null;
      render();
    });
    document.getElementById('btnRepeatLastPrimer')?.addEventListener('click', () => {
      if (!state.lastStart) return;
      state.selectedPrimer = state.lastStart.primerId;
      startPill(state.lastStart.tier, false);
    });

    bindStockPanelEvents();
  }

  function renderCounterView() {
    const main = document.getElementById('fsMain');
    const unserved = sortCustomerQueue(state.customers.filter(c => !c.fulfilled && !c.breached && c.kind !== 'notice'));
    const pageCount = Math.max(1, Math.ceil(unserved.length / 4));
    counterPage = Math.min(counterPage, pageCount - 1);
    const visibleCustomers = unserved.slice(counterPage * 4, counterPage * 4 + 4);
    const showMarket = isTutorialStageAtLeast2();
    const upgradeAlert = hasAffordableUpgrade() || isStep5HintActive();
    if (selectedCounterPillIdx >= state.rack.length) selectedCounterPillIdx = -1;
    const selectedDeskPill = selectedCounterPillIdx >= 0 ? state.rack[selectedCounterPillIdx] : null;
    const activeGuest = visibleCustomers.find(c => c.cid === selectedGuestId) || null;
    if (selectedGuestId && !activeGuest) selectedGuestId = null;

    const activeGuestMatches = activeGuest
      ? state.rack.map((item, i) => ({ item, i })).filter(x => matchCustomerForPill(activeGuest, x.item))
      : [];
    const banners = Array.isArray(state.banners) ? state.banners : [];
    const tutCounterBadge = currentTutorialBadge('demands');
    const focusGuest = state.tutorial?.active && !activeGuest && !selectedDeskPill
      ? visibleCustomers.find(c => (state.tutorial.step === '4' && c.kind === 'treasure') ||
          (state.tutorial.step === '6' && c.kind === 'milestone')) : null;

    main.innerHTML = `
      <div class="fs-counter-shell">
        <img class="fs-counter-layer is-bg" src="assets/scene-entry/warm-cinnabar/counter-desktop-open.webp" alt="" draggable="false" />

        <div class="fs-counter-cast">
          ${visibleCustomers.map(c => {
            const matchesDesk = !!(selectedDeskPill && matchCustomerForPill(c, selectedDeskPill));
            return `
            <button type="button" class="fs-cust-figure ${selectedGuestId === c.cid ? 'is-selected' : ''} ${matchesDesk ? 'is-matches-desk-pill' : ''}" data-guest-pick="${c.cid}" aria-label="${matchesDesk ? `点此成交：${esc(c.name)}` : `查看来客：${esc(c.name)}`}">
              <img class="fs-cust-portrait" src="${esc(c.portrait)}" alt="${esc(c.name)}" draggable="false" />
            </button>
          `;
          }).join('')}
        </div>

        <img class="fs-counter-layer is-fg" src="assets/scene-entry/warm-cinnabar/counter-desktop-front.webp" alt="" draggable="false" />

        <div class="fs-counter-top">
          <div class="fs-counter-top-meta">
            ${showMarket ? `<div class="fs-market-line">今日行情：${esc(state.market.text)}</div>` : ''}
            ${state.day < 21 && state.rack.some(isFinalQualified) ? `<button type="button" class="fs-btn-gold fs-btn-sm" id="btnEarlyFinalSubmit" style="pointer-events:auto;">提前献丹通关</button>` : ''}
          </div>
          ${banners.length > 0 ? `
            <div class="fs-counter-banners" id="fsCounterBanners">
              ${banners.map(b => `
                <div class="fs-counter-banner" role="region" aria-label="${esc(b.speaker || b.title)}">
                  ${b.portrait ? `<img class="fs-banner-avatar" src="${esc(b.portrait)}" alt="" />` : ''}
                  <div class="fs-banner-body">
                    <strong>${esc(b.speaker || b.title)}</strong>
                    <span>${esc(b.text)}</span>
                  </div>
                  <button type="button" class="fs-btn-sm" data-dismiss-banner="${esc(b.id)}">${b.gift ? `收下回礼 +${b.gift}文` : '已知晓'}</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
          ${tutCounterBadge}
        </div>

        <div class="fs-counter-notes">
          ${visibleCustomers.map(c => {
            const hasRackMatch = state.rack.some(item => matchCustomerForPill(c, item));
            const matchesDesk = !!(selectedDeskPill && matchCustomerForPill(c, selectedDeskPill));
            const isCraftBuyer = c.isCraftBuyer || String(c.cid || '').startsWith('craft-buyer-');
            const isTutTarget = c === focusGuest;
            const deskDealText = matchesDesk
              ? (c.kind === 'final' ? '点此献丹通关' : c.kind === 'treasure' ? '点此换法器' : `点此成交 +${pillMarketQuote(selectedDeskPill, c)}钱`)
              : '';
            return `
            <button type="button" class="fs-counter-note-btn ${c.kind === 'milestone' ? 'is-milestone' : c.kind === 'treasure' ? 'is-treasure' : c.kind === 'final' ? 'is-final-guest' : ''} ${hasRackMatch ? 'is-has-match' : ''} ${matchesDesk ? 'is-matches-desk-pill' : ''} ${selectedGuestId === c.cid ? 'is-selected' : ''} ${isTutTarget ? 'is-tut-focus' : ''}" data-guest-pick="${c.cid}">
              <img class="fs-note-art" src="${noteImagePath(c.noteStyle)}" alt="" draggable="false" />
              <span class="fs-note-caption">
                <span class="fs-note-title-row">
                  <strong>${esc(c.name)}</strong>
                  ${c.kind === 'final' ? '<em class="fs-note-seal is-milestone">终考京使</em>' : c.kind === 'milestone' ? '<em class="fs-note-seal is-milestone">贵客</em>' : c.kind === 'treasure' ? '<em class="fs-note-seal is-treasure">换宝客</em>' : ''}
                  ${isCraftBuyer ? '<em class="fs-note-seal is-craft">收丹器</em>' : ''}
                  ${hasRackMatch && !matchesDesk ? '<em class="fs-note-seal is-match">可交</em>' : ''}
                </span>
                <small>${esc(c.kind === 'milestone' ? `${c.tag} · 贵客求丹` : c.kind === 'treasure' ? `${c.minTurn}转+ · 以丹换法器` : c.tag)}</small>
                ${deskDealText ? `<em class="fs-desk-match-cta">${esc(deskDealText)}</em>` : ''}
              </span>
            </button>
          `;
          }).join('') || '<div class="fs-empty-hearth-note">今日来客已悉数接待</div>'}
        </div>

        ${activeGuest ? `
          <aside class="fs-counter-letter" id="fsCounterLetter" aria-label="来客手书">
            <header class="fs-letter-head">
              <strong>${esc(activeGuest.name)}${activeGuest.role ? ` · ${esc(activeGuest.role)}` : ''}</strong>
              <button type="button" class="fs-btn-xs" id="btnCloseLetter">收起</button>
            </header>
            <div class="fs-letter-tag">${esc(formatCustomerDetail(activeGuest))}</div>
            ${activeGuest.intro ? `<p class="fs-letter-quote">「${esc(activeGuest.intro)}」</p>` : ''}
            <div class="fs-letter-actions">
              ${activeGuestMatches.map(({ item, i }) => `
                <button type="button" class="fs-choice-btn ${activeGuest.kind === 'treasure' ? 'fs-btn-gold' : 'fs-btn-primary'}" data-guest-sell-rack="${i}">
                  <span><strong>交付：${esc(item.name)}（${item.turn}转）</strong><small>药力 ${pillPotency(item)}</small></span>
                  <strong>${activeGuest.kind === 'final' ? '献丹通关' : activeGuest.kind === 'treasure' ? '三选一法器' : `+${pillMarketQuote(item, activeGuest)} 钱`}</strong>
                </button>
              `).join('')}
              <button type="button" class="fs-btn-jade" id="btnLetterGoForge">${state.furnace && !state.furnace.ended ? '去炉前继续 ›' : '去炉前开炼 ›'}</button>
            </div>
          </aside>
        ` : ''}

        <div class="fs-counter-desk">
          <div class="fs-desk-left">
            ${state.rack.map((item, idx) => {
              const matchesActive = !!(activeGuest && matchCustomerForPill(activeGuest, item));
              const matchesAny = !matchesActive && unserved.some(c => matchCustomerForPill(c, item));
              const isDeskSelected = selectedCounterPillIdx === idx;
              return `
                <button type="button" class="fs-desk-pill-btn ${isDeskSelected ? 'is-desk-selected' : matchesActive ? 'is-matches-guest' : matchesAny ? 'is-matches-any' : ''}" data-desk-sell="${idx}" title="${esc(item.name)} · ${item.turn}转 · 药力 ${pillPotency(item)}（点击选中后点匹配客人成交）">
                  <canvas class="fs-desk-pill-canvas" data-pill-canvas="${idx}" width="64" height="64"></canvas>
                  <span class="fs-desk-pill-info fs-num">
                    <strong>${item.turn}转</strong>
                    <small>${isFinalQualified(item) ? '长生仙丹' : `${pillMarketQuote(item)}钱`}</small>
                  </span>
                </button>
              `;
            }).join('')}
            ${selectedDeskPill ? (() => {
              const deskHasMatch = unserved.some(c => matchCustomerForPill(c, selectedDeskPill));
              return `<span class="fs-desk-pick-hint">${deskHasMatch ? `已选 ${selectedDeskPill.turn}转丹 · 点上方高亮客人成交` : `已选 ${selectedDeskPill.turn}转丹 · 暂无匹配来客，可回炉再炼或留待明日`}</span>`;
            })() : ''}
          </div>
          <div class="fs-desk-right">
            ${pageCount > 1 ? `<button type="button" id="btnCounterPage">来客 ${counterPage + 1}/${pageCount} · 翻页</button>` : ''}
            <button type="button" id="btnOpenUpgrades" class="${!focusGuest && !activeGuest && !selectedDeskPill && isStep5HintActive() ? 'is-tut-focus' : ''}">
              <span>丹坊扩建</span>
              ${isStep5HintActive() ? '<i class="fs-nav-dot" aria-label="可扩建提示"></i>' : upgradeAlert ? ' · 可升' : ''}
            </button>
          </div>
        </div>
      </div>
    `;

    hydrateAllCanvases();

    document.getElementById('btnOpenUpgrades').addEventListener('click', () => {
      playTone('ui_click');
      openUpgrades();
    });
    document.getElementById('btnCounterPage')?.addEventListener('click', () => {
      counterPage = (counterPage + 1) % pageCount;
      selectedGuestId = null;
      playTone('paper');
      render();
    });
    document.getElementById('btnEarlyFinalSubmit')?.addEventListener('click', () => openEarlyFinalConfirm());
    main.querySelectorAll('[data-dismiss-banner]').forEach(btn => {
      btn.addEventListener('click', () => {
        playTone('paper');
        dismissBanner(btn.dataset.dismissBanner);
      });
    });

    main.querySelectorAll('[data-guest-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.guestPick;
        const guest = visibleCustomers.find(c => c.cid === cid);
        if (selectedDeskPill && guest && matchCustomerForPill(guest, selectedDeskPill)) {
          sellPillToCustomer(selectedDeskPill, guest.cid, selectedCounterPillIdx);
          return;
        }
        playTone('paper');
        selectedCounterPillIdx = -1;
        selectedGuestId = selectedGuestId === cid ? null : cid;
        render();
      });
    });
    document.getElementById('btnCloseLetter')?.addEventListener('click', () => {
      playTone('paper');
      selectedGuestId = null;
      render();
    });
    document.getElementById('btnLetterGoForge')?.addEventListener('click', () => {
      clearToast();
      selectedGuestId = null;
      selectedCounterPillIdx = -1;
      playTone('ui_click');
      state.view = 'furnace';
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
        const pill = state.rack[idx];
        if (!pill) return;
        selectedGuestId = null;
        if (selectedCounterPillIdx === idx) {
          selectedCounterPillIdx = -1;
          render();
          return;
        }
        selectedCounterPillIdx = idx;
        const matchedAny = unserved.some(c => matchCustomerForPill(c, pill));
        if (!matchedAny) {
          showToast(isFinalQualified(pill) && state.day < 21
            ? '长生仙丹已可点上方「提前献丹通关」，或留待第 21 天京使验丹'
            : '今日无匹配此丹的来客，可切回「炉前」另炼或留待次日');
        }
        render();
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

    if (modal.type === 'compendium' || modal.type === 'demands' || modal.type === 'chronicles') {
      if (modal.type === 'demands') compendiumTab = 'demands';
      if (modal.type === 'chronicles') compendiumTab = 'chronicles';
      const pill = state.furnace;
      const isBrewing = !!(pill && !pill.ended);
      const discoveredSet = new Set([...(state.discoveredTools || []), ...(state.equipped || [])]);
      const equippedSet = new Set(state.equipped || []);
      const activeCustomers = state.customers.filter(c => c.kind !== 'notice');

      let bodyHtml = '';
      if (compendiumTab === 'demands') {
        bodyHtml = `
          ${isTutorialStageAtLeast2() ? `<div class="fs-market-line" style="margin-top:8px;">${esc(state.market.detail || state.market.text)}</div>` : ''}
          <div class="fs-choice-list">
            ${activeCustomers.map(c => {
              const matched = !!(isBrewing && matchCustomerForPill(c, pill));
              const isCraftBuyer = c.isCraftBuyer || String(c.cid || '').startsWith('craft-buyer-');
              const rightText = c.fulfilled
                ? '已成'
                : c.breached
                  ? '已退'
                  : matched
                    ? (c.kind === 'treasure' ? '可换法器' : `+${pillMarketQuote(pill, c)} 钱`)
                    : (c.kind === 'treasure' ? '换宝客' : c.kind === 'milestone' ? '贵客' : c.kind === 'final' ? '终考' : '待交');
              return `<div class="fs-demand-item ${c.kind === 'treasure' ? 'is-special' : ''} ${c.kind === 'milestone' ? 'is-milestone' : ''} ${matched ? 'is-matched' : ''} ${c.fulfilled || c.breached ? 'is-done' : ''}">
                <div class="fs-demand-meta">
                  <strong>${esc(c.name)}</strong>${c.kind === 'milestone' ? ' <small style="display:inline;color:var(--cinnabar);">[贵客]</small>' : c.kind === 'treasure' ? ' <small style="display:inline;color:#8a5a10;">[换宝客]</small>' : isCraftBuyer ? ' <small style="display:inline;color:#2f5b42;">[收丹器]</small>' : ''}
                  <small>${esc(formatCustomerDetail(c))}</small>
                </div>
                <span class="fs-demand-right">${rightText}</span>
              </div>`;
            }).join('')}
          </div>
        `;
      } else if (compendiumTab === 'tools') {
        const discoveredTools = TOOL_DEFS.filter(t => discoveredSet.has(t.id));
        const lockedTools = TOOL_DEFS.filter(t => !discoveredSet.has(t.id));
        bodyHtml = `
          <div class="fs-subtext" style="margin-top:6px;">本局已解锁 ${discoveredSet.size} / ${TOOL_DEFS.length} 件法器（当前驻炉 ${state.equipped.length}/${state.slots} 槽）</div>
          ${discoveredTools.length > 0 ? `
            <div class="fs-choice-list">
              ${discoveredTools.map(t => {
                const eq = equippedSet.has(t.id);
                const schoolName = SCHOOL_LABELS[TOOL_SCHOOL_MAP[t.id]] || '通用';
                return `
                  <div class="fs-demand-item ${eq ? 'is-matched' : ''}">
                    <div class="fs-choice-left">
                      <img class="fs-tool-icon" src="${toolImagePath(t.id)}" alt="" />
                      <div class="fs-demand-meta">
                        <strong>${esc(t.name)} <small style="display:inline;">[${esc(schoolName)}]</small></strong>
                        <small>${esc(t.description)}</small>
                      </div>
                    </div>
                    <span class="fs-demand-right">${eq ? '已驻炉' : '曾获得'}</span>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
          ${lockedTools.length > 0 ? `
            <div class="fs-subtext" style="margin-top:10px;">尚有 ${lockedTools.length} 件未收录（通过首日赠宝、换宝客或声望赠宝解锁）</div>
            <div class="fs-tool-silhouette-grid" aria-label="未收录法器剪影">
              ${lockedTools.map(t => `
                <div class="fs-tool-silhouette-cell" title="未收录法器">
                  <img class="fs-tool-icon is-locked" src="${toolImagePath(t.id)}" alt="未收录法器" />
                </div>
              `).join('')}
            </div>
          ` : ''}
        `;
      } else {
        bodyHtml = `
          <div class="fs-subtext" style="margin-top:6px;">收录来客境遇、告示传讯与坊间杂记</div>
          <div class="fs-choice-list">
            ${state.chronicles.length ? state.chronicles.map(ch => `
              <div class="fs-chronicle-item">
                <header><span>${esc(ch.title)}</span><span>第${ch.day}日</span></header>
                <div>${esc(ch.text)}</div>
              </div>
            `).join('') : '<div class="fs-rack-empty-line">尚无旧闻</div>'}
          </div>
        `;
      }

      el.innerHTML = `
        <div class="fs-dock-head">
          <h2>图鉴与记录</h2>
          <button type="button" class="fs-btn-sm" id="btnCloseCompendium">合上 ×</button>
        </div>
        <div class="fs-compendium-tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${compendiumTab === 'demands'}" data-compendium-tab="demands">今日客求 (${activeCustomers.filter(c => !c.fulfilled && !c.breached).length})</button>
          <button type="button" role="tab" aria-selected="${compendiumTab === 'tools'}" data-compendium-tab="tools">法器图鉴 (${discoveredSet.size}/${TOOL_DEFS.length})</button>
          <button type="button" role="tab" aria-selected="${compendiumTab === 'chronicles'}" data-compendium-tab="chronicles">坊间旧闻 (${state.chronicles.length})</button>
        </div>
        ${bodyHtml}
      `;
      el.querySelectorAll('[data-compendium-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          playTone('paper');
          compendiumTab = btn.dataset.compendiumTab;
          modal = { type: 'compendium' };
          renderModal();
        });
      });
      document.getElementById('btnCloseCompendium')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'upgrades') {
      const repInfo = repTierInfo(state.rep, state.day);
      const slotCost = state.slots < 6 ? SLOT_EXPANSION_COSTS[state.slots] : null;
      const speedCost = state.upgrades.furnaceSpeed < 1 ? 260 : null;
      const plaqueCost = state.upgrades.plaque < 2 ? (state.upgrades.plaque === 0 ? 220 : 520) : null;
      const channelCost = state.upgrades.channel < 3 ? [160, 320, 480][state.upgrades.channel] : null;
      const hasSeenRush = !!(state.seenRitualRush || state.tutorial?.p3Rushed || (state.furnace && state.furnace.ritualSafe > 0));
      const speedDesc = !isTutorialStageAtLeast2()
        ? '加快催炼速度，炼丹手感更顺畅'
        : (hasSeenRush || state.day >= 3)
          ? '加快催炼速度，开启免炸冲刺时安全步数由 5 步增至 7 步'
          : '加快催炼速度，护炉符满格冲刺时可多催 2 步';
      const channelDesc = state.upgrades.channel === 0
        ? '1 阶解锁 8 种常规主引'
        : state.upgrades.channel === 1
          ? '已解锁 8 种常规主引；2 阶可提前解锁丹器'
          : '已提前解锁丹器；3 阶进货享 8 折';

      el.innerHTML = `
        <div class="fs-dock-head">
          <h2 class="fs-num">丹坊扩建 · 铜钱 ${state.coins} 文</h2>
          <button type="button" class="fs-btn-sm" id="btnCloseUpgradesTop">合上 ×</button>
        </div>
        <div class="fs-subtext fs-num" style="margin-top:4px;">声望 ${state.rep}/10（${repInfo.name}） · ${esc(repInfo.desc)}</div>
        <div class="fs-choice-list">
          <div class="fs-upgrade-group-title">一 · 丹炉与法器槽</div>
          <div class="fs-upgrade-row">
            <div><strong class="fs-num">常驻法器槽（${state.slots}/6）</strong><small>多放一件法器在炉旁生效，无需来回换装</small></div>
            <button type="button" class="fs-upgrade-btn fs-num ${slotCost !== null && state.coins >= slotCost ? 'fs-btn-gold' : ''}" data-up="slot" ${slotCost === null || state.coins < slotCost ? 'disabled' : ''}>${slotCost === null ? '已满6槽' : `${slotCost} 文`}</button>
          </div>
          <div class="fs-upgrade-row">
            <div><strong class="fs-num">极速丹炉（${state.upgrades.furnaceSpeed ? '2阶' : '1阶'}）</strong><small>${speedDesc}</small></div>
            <button type="button" class="fs-upgrade-btn fs-num ${speedCost !== null && state.coins >= speedCost ? 'fs-btn-gold' : ''}" data-up="speed" ${speedCost === null || state.coins < speedCost ? 'disabled' : ''}>${speedCost === null ? '已满阶' : `${speedCost} 文`}</button>
          </div>
          <div class="fs-upgrade-group-title">二 · 门面</div>
          <div class="fs-upgrade-row">
            <div><strong class="fs-num">门面匾额（${state.upgrades.plaque}/2）</strong><small>每日来客增多，升到 2 阶后更容易招来豪客</small></div>
            <button type="button" class="fs-upgrade-btn fs-num ${plaqueCost !== null && state.coins >= plaqueCost ? 'fs-btn-gold' : ''}" data-up="plaque" ${plaqueCost === null || state.coins < plaqueCost ? 'disabled' : ''}>${plaqueCost === null ? '金字招牌' : `${plaqueCost} 文`}</button>
          </div>
          <div class="fs-upgrade-group-title">三 · 药引与货源</div>
          <div class="fs-upgrade-row">
            <div><strong class="fs-num">药引货源（${state.upgrades.channel}/3）</strong><small>${channelDesc}</small></div>
            <button type="button" class="fs-upgrade-btn fs-num ${channelCost !== null && state.coins >= channelCost ? 'fs-btn-gold' : ''}" data-up="channel" ${channelCost === null || state.coins < channelCost ? 'disabled' : ''}>${channelCost === null ? '全源畅通' : `${channelCost} 文`}</button>
          </div>
          <button type="button" id="btnCloseUpgrades">合上</button>
        </div>
      `;
      el.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => buyUpgrade(b.dataset.up)));
      document.getElementById('btnCloseUpgradesTop')?.addEventListener('click', closeModal);
      document.getElementById('btnCloseUpgrades')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'tool-pick') {
      if (modal.pendingReplaceTool) {
        const newDef = TOOL_DEFS.find(t => t.id === modal.pendingReplaceTool);
        const newSchool = newDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[newDef.id]] || '通用') : '';
        el.innerHTML = `
          <h2>常驻法器槽已满（${state.slots}/${state.slots}）</h2>
          <p class="fs-subtext">请选择 1 个旧法器替换成 <strong>${esc(newDef?.name)}</strong>${newSchool ? ` <em class="fs-note-seal">${esc(newSchool)}</em>` : ''}：</p>
          ${newDef?.description ? `<div class="fs-receipt-box" style="margin:6px 0 10px;padding:7px 10px;font-size:12.5px;">新法器效果：${esc(newDef.description)}</div>` : ''}
          <div class="fs-choice-list">
            ${state.equipped.map((id, i) => {
              const oldDef = TOOL_DEFS.find(t => t.id === id);
              const oldSchool = oldDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[oldDef.id]] || '通用') : '';
              const live = toolLiveStatus(id);
              const note = oldDef?.description || '';
              return `<button type="button" class="fs-choice-btn" data-rep-idx="${i}">
                <span><strong>替换：${esc(oldDef?.name || id)}${oldSchool ? ` <em class="fs-note-seal">${esc(oldSchool)}</em>` : ''}</strong>${live ? `<small style="color:var(--cinnabar-dark);font-weight:600;">当前进度：${esc(live)}</small>` : ''}<small>${esc(note)}</small></span>
                <span>换入</span>
              </button>`;
            }).join('')}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px;">
              <button type="button" data-act="back-pick">返回重选</button>
              <button type="button" data-act="skip-tool">放弃新法器</button>
            </div>
          </div>
        `;
        el.querySelectorAll('[data-rep-idx]').forEach(b => b.addEventListener('click', () => replaceToolSlot(Number(b.dataset.repIdx), modal.pendingReplaceTool)));
        el.querySelector('[data-act="back-pick"]')?.addEventListener('click', () => {
          modal.pendingReplaceTool = null;
          renderModal();
        });
        el.querySelector('[data-act="skip-tool"]')?.addEventListener('click', finishToolReward);
        return;
      }

      el.innerHTML = `
        <h2>${esc(modal.title)}</h2>
        <div class="fs-subtext">${esc(modal.subtitle)}</div>
        <div class="fs-choice-list">
          ${modal.picks.map(t => {
            const desc = t.description;
            const schoolName = SCHOOL_LABELS[TOOL_SCHOOL_MAP[t.id]] || '通用';
            return `<button type="button" class="fs-choice-btn" data-pick-tool="${t.id}">
              <span class="fs-choice-left">
                <img class="fs-tool-icon" src="${toolImagePath(t.id)}" alt="" />
                <span><strong>${esc(t.name)} <em class="fs-note-seal">${esc(schoolName)}</em></strong><small>${esc(desc)}</small></span>
              </span>
              <strong>选取</strong>
            </button>`;
          }).join('')}
        </div>
      `;
      el.querySelectorAll('[data-pick-tool]').forEach(b => b.addEventListener('click', () => pickTool(b.dataset.pickTool)));
      return;
    }

    if (modal.type === 'confirm-early-final') {
      const item = state.rack[modal.pillIdx] || state.rack.find(isFinalQualified);
      el.innerHTML = `
        <h2>确认提前献丹通关？</h2>
        <div class="fs-receipt-box">
          ${item ? `<div>已选中：<strong>${esc(item.name)}（${item.turn}转 · 药力 ${pillPotency(item)}）</strong></div>` : ''}
          <div>交出此丹即刻通关，也可留场继续经营至第 21 天。</div>
        </div>
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="fs-btn-gold" id="btnConfirmEarlyFinal">确认提前通关</button>
          <button type="button" id="btnCancelEarlyFinal">留场继续经营</button>
        </div>
      `;
      document.getElementById('btnConfirmEarlyFinal')?.addEventListener('click', earlyFinalSubmit);
      document.getElementById('btnCancelEarlyFinal')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'confirm-end-day') {
      const canEarlyFinal = state.day < 21 && state.rack.some(isFinalQualified);
      el.innerHTML = `
        <h2>确认今日打烊？</h2>
        ${modal.missingDay1Gift ? `
          <div class="fs-receipt-box fs-urgent-box">
            <strong>第 3 天需交 150 文铺租 · 可免费领一件常驻法器稳过前三天</strong>
          </div>
        ` : ''}
        ${modal.hints.length > 0 ? `
          <div class="fs-receipt-box">
            ${modal.hints.map(h => `<div>· ${esc(h)}</div>`).join('')}
          </div>
        ` : ''}
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          ${modal.missingDay1Gift ? '<button type="button" class="fs-btn-gold" id="btnClaimDay1FromConfirm" style="grid-column:1 / -1;">免费领赠宝法器（三选一）</button>' : ''}
          ${canEarlyFinal ? '<button type="button" class="fs-btn-gold" id="btnEarlyFinalSubmit" style="grid-column:1 / -1;">提前献丹通关</button>' : ''}
          <button type="button" class="fs-btn-primary" id="btnCancelEndDay">返回继续营业</button>
          <button type="button" id="btnConfirmEndDay">${modal.missingDay1Gift ? '先打烊，明日再看' : '确认打烊'}</button>
        </div>
      `;
      document.getElementById('btnClaimDay1FromConfirm')?.addEventListener('click', () => {
        closeModal();
        state.view = 'furnace';
        if (state.tutorial?.active && ['0', '1A', '1B', '1C', '1D'].includes(state.tutorial.step)) {
          state.tutorial.step = '2A';
        }
        render();
        claimDay1AdTool();
      });
      el.querySelector('#btnEarlyFinalSubmit')?.addEventListener('click', () => openEarlyFinalConfirm());
      document.getElementById('btnCancelEndDay')?.addEventListener('click', closeModal);
      document.getElementById('btnConfirmEndDay')?.addEventListener('click', () => { closeModal(); endDay(true); });
      return;
    }

    if (modal.type === 'settlement') {
      const s = modal.summary;
      el.innerHTML = `
        <h2>第 ${s.day} 日打烊收据</h2>
        <div class="fs-receipt-box fs-num">
          今日售出 <strong>${s.sold}</strong> 件 · 售丹实收 <strong>+${s.earned}</strong> 文
          ${s.otherIncome ? ` · 其他入账 +${s.otherIncome} 文` : ''}
          <br>${s.partial ? '读档后' : ''}支出 ${s.spent} 文 · 结余 ${s.balance} 文
          <br>声望 ${s.openingRep} → ${s.rep}${s.partial ? '（从读档时算起）' : ''}
          ${s.rentNotice ? `<br><span class="${s.rentTone === 'bad' ? 'fs-danger-hint' : ''}">${esc(s.rentNotice)}</span>` : ''}
        </div>
        ${s.imperialCountdownNotice ? `<div class="fs-chronicle-item"><header>终考冲刺提醒</header><div>${esc(s.imperialCountdownNotice)}</div></div>` : ''}
        ${s.day2TreasureTip ? `<div class="fs-chronicle-item"><header>行商札记</header><div>${esc(s.day2TreasureTip)}</div></div>` : ''}
        ${s.nextMilestoneNotice ? `<div class="fs-chronicle-item"><header>明日拜帖预告</header><div>${esc(s.nextMilestoneNotice)}</div></div>` : ''}
        ${s.imperialNotice ? `<div class="fs-chronicle-item"><header>来客传讯 · 第 ${state.day} 天</header><div>${esc(s.imperialNotice)}</div></div>` : ''}
        ${s.rumor ? `
          <div class="fs-chronicle-item">
            <header><span>坊间传闻 · ${esc(s.rumor.title)}</span><span>第${s.day}日</span></header>
            <div>${esc(s.rumor.text)}</div>
          </div>
        ` : ''}
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="fs-btn-primary" id="btnCloseSettlementFurnace">去炉前开炉</button>
          <button type="button" id="btnCloseSettlement">去前堂看客</button>
        </div>
      `;
      document.getElementById('btnCloseSettlementFurnace')?.addEventListener('click', () => {
        clearToast();
        state.view = 'furnace';
        closeModal();
        render();
      });
      document.getElementById('btnCloseSettlement')?.addEventListener('click', () => {
        clearToast();
        state.view = 'counter';
        closeModal();
        render();
      });
      return;
    }

    if (modal.type === 'rent-emergency') {
      const { rent, gap } = modal;
      const canEarlyFinal = state.day < 21 && state.rack.some(isFinalQualified);
      const sellableCount = state.rack.filter(item => !isFinalQualified(item)).length;
      el.innerHTML = `
        <h2>铺租到期 · 铜钱尚差 ${gap} 文</h2>
        <div class="fs-subtext">第 ${rent.targetDay} 天须交 ${rent.amount} 文（现有 ${state.coins} 文）。${sellableCount > 0 ? '可急售展架现货应急补齐：' : '展架暂无可急售的成丹，可返回继续经营。'}</div>
        <div class="fs-choice-list">
          ${state.rack.map((item, i) => {
            const isFinalLocked = isFinalQualified(item);
            if (isFinalLocked) {
              return `
                <button type="button" class="fs-choice-btn is-locked-final" disabled aria-disabled="true">
                  <span><strong>${esc(item.name)}（${item.turn}转 · 长生仙丹）</strong><small>药力 ${pillPotency(item)} · 通关所需，已锁定防误卖</small></span>
                  <strong>已锁定</strong>
                </button>
              `;
            }
            return `
              <button type="button" class="fs-choice-btn fs-btn-gold" data-emerg-sell="${i}">
                <span><strong>急售 ${esc(item.name)}（${item.turn}转）</strong><small>药力 ${pillPotency(item)}</small></span>
                <strong>+${pillMarketQuote(item)} 文</strong>
              </button>
            `;
          }).join('')}
          ${canEarlyFinal ? '<button type="button" class="fs-choice-btn fs-btn-gold" id="btnEarlyFinalFromRent"><span><strong>直接献出长生仙丹通关</strong></span><strong>提前通关</strong></button>' : ''}
          <button type="button" class="fs-choice-btn" id="btnForceEndDay"><span>${(state.misses || 0) >= 1 ? '暂不急售 · 再欠铺租将直接关张' : state.rep <= 2 ? '确认欠租 · 声望将归零，丹坊立即结业' : '暂不急售 · 记欠租并打烊（差额记账、声望 -2）'}</span><span></span></button>
          <button type="button" class="fs-choice-btn" id="btnCancelRent"><span>返回继续炼丹</span><span></span></button>
        </div>
      `;
      el.querySelectorAll('[data-emerg-sell]').forEach(b => b.addEventListener('click', () => {
        const idx = Number(b.dataset.emergSell);
        const item = state.rack[idx];
        if (!item || isFinalQualified(item)) return;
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
      document.getElementById('btnEarlyFinalFromRent')?.addEventListener('click', () => openEarlyFinalConfirm());
      document.getElementById('btnForceEndDay')?.addEventListener('click', () => { closeModal(); endDay(true); });
      document.getElementById('btnCancelRent')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'confirm-reset') {
      el.innerHTML = `
        <h2>确认重开新局？</h2>
        <div class="fs-subtext">清空当前第 ${state.day} 天进度，重新开局。</div>
        <label class="fs-subtext" style="display:flex;align-items:center;gap:6px;margin:8px 0 12px;cursor:pointer;">
          <input type="checkbox" id="chkResetSkipTut" />
          <span>跳过开场与首日引导</span>
        </label>
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="fs-btn-primary" id="btnConfirmReset">确认重开</button>
          <button type="button" id="btnCancelReset">取消返回</button>
        </div>
      `;
      document.getElementById('btnConfirmReset')?.addEventListener('click', () => {
        const skip = Boolean(document.getElementById('chkResetSkipTut')?.checked);
        clearToast();
        resetJuiceEffects();
        state = newGameState(skip);
        firstMouthRippleShown = false;
        stockTab = 'materials';
        heldPrimer = null;
        selectedRackIndex = -1;
        selectedCounterPillIdx = -1;
        selectedToolId = null;
        selectedGuestId = null;
        lastCollectedFinalBanner = null;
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
      : (state.finishReason || ((state.misses || 0) >= 2 ? '再欠铺租 · 丹坊封灶' : 'in-progress'));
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
      showToast('已导出本局记录 JSON');
    } catch (_) {
      showToast('导出本局记录失败，请检查浏览器权限');
    }
  }

  function buildCharacterEpilogues() {
    const notes = [];
    const arcs = state.milestoneArcs || {};
    if (arcs['special-hua'] && (arcs['special-hua'].stage1Result !== 'none' || arcs['special-hua'].stage2Result !== 'none')) {
      const wonHua = arcs['special-hua'].stage1Result === 'done' || arcs['special-hua'].stage2Result === 'done';
      notes.push({
        arcId: 'special-hua', name: '花满堂 · 春台班',
        text: wonHua
          ? '春台班凭着你炼的丹撑过万寿连台，班主终于在散班夜里脱下红蟒戏服，关起门唱了一出真正的哭戏。'
          : '万寿连台锣鼓震天，花满堂带着春台班硬顶到散班那天，终于撤下彩棚各奔前程。'
      });
    }
    if (arcs['special-bai'] && (arcs['special-bai'].stage1Result !== 'none' || arcs['special-bai'].stage2Result !== 'none')) {
      const baiPost = Catalog?.specialArcs?.['special-bai']?.stages?.[4]?.journalDone;
      if (baiPost) notes.push({ arcId: 'special-bai', name: '白小七 · 试药童', text: baiPost });
    }
    if (arcs['imperial-gao'] && (arcs['imperial-gao'].stage1Result !== 'none' || arcs['imperial-gao'].stage2Result !== 'none')) {
      const wonGao = arcs['imperial-gao'].stage1Result === 'done' || arcs['imperial-gao'].stage2Result === 'done';
      notes.push({
        arcId: 'imperial-gao', name: '高全 · 司礼监',
        text: wonGao
          ? '司礼监的档册页页合缝，你这间丹坊的名讳与印信稳稳落进了内廷正册。'
          : '朱漆匣子曾空着捧回宫里，幸而终考落幕后深宫风波尽散，总算平安收场。'
      });
    }
    // 优先展示最近成交的贵客和换宝客，避免按目录顺序截掉后半程人物。
    const lastOrder = note => {
      const arc = arcs[note.arcId];
      const stage = arc.stage2Result === 'done' ? 2 : arc.stage1Result === 'done' ? 1 : 0;
      return stage ? MILESTONE_ARC_IDS.indexOf(note.arcId) + 3 * stage : 0;
    };
    notes.sort((a, b) => lastOrder(b) - lastOrder(a));
    const exchanges = TREASURE_GUESTS.filter(tg => state.treasureMet?.[tg.id])
      .sort((a, b) => (state.treasureSeenDay?.[b.id] || 0) - (state.treasureSeenDay?.[a.id] || 0))
      .map(tg => ({name: tg.name, text: Catalog?.specialArcs?.[tg.id]?.stages?.[4]?.journalDone}))
      .filter(note => note.text);
    if (notes.length && exchanges.length && lastOrder(notes[0])) return [notes[0], exchanges[0]];
    return [...exchanges, ...notes].slice(0, 2);
  }

  function renderFinishedOverlay() {
    const main = document.getElementById('fsMain');
    const win = state.finishOutcome === 'win';
    const isGradeA = win && state.day < 21;
    const heading = win
      ? (isGradeA ? '甲等 · 丹道奇才 · 提前交旨' : '乙等 · 九转功成 · 如期交旨')
      : (state.finishReason || '再欠铺租 · 丹坊封灶');
    const subline = win
      ? (isGradeA ? `第 ${state.day} 天提前完成长生仙丹（早于期限 ${21 - state.day} 天）` : '第 21 天如期向京使交付长生仙丹')
      : '';
    const maxTurn = Math.max(state.stats?.maxTurn || 1, state.furnace?.turn || 1, ...state.rack.map(p => p?.turn || 1));
    const epilogues = buildCharacterEpilogues();
    const hasEntry = !!document.getElementById('spotEntry');

    main.innerHTML = `
      <div class="fs-modal fs-finish-card" style="margin:28px auto;text-align:center;">
        <h2>${esc(heading)}</h2>
        ${subline ? `<p class="fs-subtext" style="margin-top:4px;font-weight:700;color:var(--cinnabar-dark);">${esc(subline)}</p>` : ''}
        <div class="fs-receipt-box fs-num">
          存活 <strong>第 ${state.day}/21 天</strong> · 最高转数 <strong>${maxTurn} 转</strong> · 累计售丹 <strong>${state.stats.sold} 枚</strong>
          <br>常驻法器 <strong>${state.equipped.length}/${state.slots} 件</strong> · 最终声望 <strong>${state.rep}/10</strong> · 结余铜钱 <strong>${state.coins} 文</strong>
        </div>
        ${state.equipped.length > 0 ? `<p class="fs-subtext">携炉法器：${state.equipped.map(id => TOOL_DEFS.find(t => t.id === id)?.name || id).join('、')}</p>` : ''}
        ${epilogues.length > 0 ? `
          <div class="fs-epilogue-list" style="text-align:left;margin-top:10px;">
            ${epilogues.map(ep => `
              <div class="fs-chronicle-item" style="margin-bottom:6px;">
                <header><span>人物后日谈 · ${esc(ep.name)}</span></header>
                <div>${esc(ep.text)}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}
        <div class="fs-choice-list">
          <button type="button" class="fs-btn-primary" id="btnFinishRestart">再来一局</button>
          ${hasEntry ? '<button type="button" id="btnReturnToEntryFinish">返回标题页</button>' : ''}
          <button type="button" id="btnExportPlaytestSummary">导出本局记录 (JSON)</button>
        </div>
      </div>
    `;
    document.getElementById('btnExportPlaytestSummary')?.addEventListener('click', downloadPlaytestSummary);
    document.getElementById('btnReturnToEntryFinish')?.addEventListener('click', () => {
      if (saveState()) window.location.reload();
    });
    document.getElementById('btnFinishRestart')?.addEventListener('click', () => {
      clearToast();
      resetJuiceEffects();
      state = newGameState(true);
      stockTab = 'materials';
      heldPrimer = null;
      selectedRackIndex = -1;
      selectedCounterPillIdx = -1;
      selectedToolId = null;
      selectedGuestId = null;
      lastCollectedFinalBanner = null;
      syncJuiceAudioPrefs();
      saveState();
      render();
    });
  }

  function render(hitstop = '') {
    if (state.view === 'room') state.view = 'furnace';
    if (lastRenderedView && (lastRenderedView !== state.view || state.finished)) {
      resetJuiceEffects();
    }
    lastRenderedView = state.finished ? 'finished' : state.view;
    renderTopbar();
    if (state.finished) renderFinishedOverlay();
    else if (state.view === 'counter') renderCounterView();
    else renderFurnaceView(hitstop);

    if (typeof window !== 'undefined' && window.SpotJuice && typeof window.SpotJuice.syncAmbience === 'function') {
      const p = state.furnace;
      const brewing = !state.finished && !!(p && !p.ended);
      const rExplode = brewing ? (computeProbs(p).risk?.explode || 0) : 0;
      window.SpotJuice.syncAmbience({ active: brewing, scene: state.view, riskExplode: rExplode });
      if (typeof window.SpotJuice.playBgm === 'function') window.SpotJuice.playBgm();
    }
    syncTutAdaptiveTimers();
  }

  window.addEventListener('resize', () => {
    if (!state.finished && state.view === 'furnace') positionSceneAnchors();
  });

  // 支持从药匣拖曳药包投入炉口（同时保留两下点选：点药包 -> 点炉口）
  window.addEventListener('pointermove', e => {
    if (!dragState) return;
    if (!dragState.dragging && Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 10) {
      dragState.dragging = true;
      state.selectedPrimer = dragState.primerId;
      state.selectedTier = dragState.tier;
      heldPrimer = { primerId: dragState.primerId, tier: dragState.tier, useCredit: false };
      document.getElementById('btnFurnaceMouth')?.classList.add('is-target-lit');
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
    if (selectedToolId && !e.target.closest('#fsFurnaceToolRailWrap')) {
      selectedToolId = null;
      render();
    }
  });

  // 遵循以点击为主的约束：仅保留基础 Escape（必选法器不可 Escape 取消），不设 Space/Enter 炼丹快捷键
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || document.getElementById('spotEntry')?.hidden === false) return;
    if (heldPrimer) {
      heldPrimer = null;
      render();
      return;
    }
    if (selectedToolId) {
      selectedToolId = null;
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
    if (selectedGuestId || selectedCounterPillIdx >= 0) {
      selectedGuestId = null;
      selectedCounterPillIdx = -1;
      render();
    }
  });

  preloadCraftFrames();
  state = loadState();
  syncJuiceAudioPrefs();
  if (state.pendingReward) {
    modal = { type: 'tool-pick', ...state.pendingReward,
      picks: state.pendingReward.picks.map(id => TOOL_DEFS.find(tool => tool.id === id)).filter(Boolean),
      pendingReplaceTool: null };
  }
  window.AlchemyFastSim = {
    getState: () => state,
    refineStep,
    activateRush,
    activateSafeBuffer,
    claimDay1AdTool,
    collectPill,
    quickSellBest,
    earlyFinalSubmit,
    startPill,
    commitHeldPrimer,
    endDay: (force = true) => endDay(force),
    buyUpgrade,
    closeModal,
    openUpgrades,
    exportRunSummary: buildPlaytestSummary,
    setView: v => {
      cancelPendingRefine();
      stopHoldRefine();
      clearToast();
      state.view = v === 'counter' ? 'counter' : 'furnace';
      heldPrimer = null;
      selectedGuestId = null;
      selectedCounterPillIdx = -1;
      selectedToolId = null;
      render();
    },
    reset: (skip = true) => {
      cancelPendingRefine();
      stopHoldRefine();
      resetJuiceEffects();
      lastRefineAppreciationMs = 0;
      clearToast();
      state = newGameState(skip);
      stockTab = 'materials';
      closeModal();
      openMenu = null;
      heldPrimer = null;
      selectedRackIndex = -1;
      selectedCounterPillIdx = -1;
      selectedToolId = null;
      selectedGuestId = null;
      lastCollectedFinalBanner = null;
      syncJuiceAudioPrefs();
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
    const startLabel = startButton.querySelector('span');
    const slotPanel = document.getElementById('spotSlots');
    const slotButton = document.getElementById('spotEntrySlots');
    const clearSlotButton = document.getElementById('spotEntryClearSlot');
    const skipTutWrap = document.getElementById('spotSkipTutWrap');
    const skipTutCheckbox = document.getElementById('spotSkipTutorial');
    const statusLine = document.getElementById('spotEntryStatus');
    const settings = document.getElementById('spotSettings');
    const audioInputs = entry.querySelectorAll('[data-audio]');
    const game = document.getElementById('fastSimApp');
    game.inert = true;
    let clearConfirmSlot = 0;
    let selectedSlotState = 'empty'; // 'empty' | 'valid' | 'corrupt'

    function inspectSlot(slot) {
      const saved = localStorage.getItem(saveSlotKey(slot));
      if (!saved) return { kind: 'empty', summary: '空档' };
      try {
        const data = JSON.parse(saved);
        const valid = !!(data && data.version >= 1 && data.version <= 4 && Number.isInteger(data.day) && Array.isArray(data.customers));
        if (!valid) return { kind: 'corrupt', summary: '存档已损坏' };
        const coins = Number.isFinite(data.coins) ? data.coins : 0;
        const rep = Number.isFinite(data.rep) ? data.rep : 5;
        return { kind: 'valid', summary: `第 ${data.day} 天 · ${coins} 铜钱 · ${rep} 声望` };
      } catch (_) {
        return { kind: 'corrupt', summary: '存档已损坏' };
      }
    }

    function updateEntry() {
      try {
        clearConfirmSlot = 0;
        const curInfo = inspectSlot(activeSaveSlot);
        selectedSlotState = curInfo.kind;
        startButton.classList.toggle('is-clear', curInfo.kind === 'corrupt');
        statusLine.hidden = curInfo.kind === 'empty';
        audioInputs.forEach(input => { input.checked = state[input.dataset.audio] !== false; });
        statusLine.textContent = `存档 ${activeSaveSlot}：${curInfo.summary}`;
        if (skipTutWrap) skipTutWrap.hidden = curInfo.kind !== 'empty';
        startButton.disabled = false;
        if (curInfo.kind === 'corrupt') {
          startLabel.textContent = '清空此槽位';
          if (clearSlotButton) clearSlotButton.hidden = true;
        } else if (curInfo.kind === 'valid') {
          startLabel.textContent = '继续营业';
          if (clearSlotButton) {
            clearSlotButton.hidden = false;
            clearSlotButton.classList.remove('is-confirming');
            clearSlotButton.textContent = '清空槽位';
          }
        } else {
          startLabel.textContent = '开始营业';
          if (clearSlotButton) clearSlotButton.hidden = true;
        }
        for (const button of entry.querySelectorAll('[data-save-slot]')) {
          const slot = Number(button.dataset.saveSlot);
          const info = inspectSlot(slot);
          button.textContent = `存档 ${slot} · ${info.summary}${slot === activeSaveSlot ? ' · 已选择' : ''}`;
          button.setAttribute('aria-pressed', String(slot === activeSaveSlot));
        }
      } catch (_) {
        startButton.disabled = false;
        startLabel.textContent = '开始营业';
      }
    }

    function isValidSaveData(data) {
      return !!(data && data.version >= 1 && data.version <= 4 && Number.isInteger(data.day) && Array.isArray(data.customers));
    }

    function encodeSaveCode(jsonText) {
      let base64 = '';
      try {
        if (typeof TextEncoder !== 'undefined') {
          const bytes = new TextEncoder().encode(jsonText);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          base64 = btoa(bin);
        } else {
          base64 = btoa(unescape(encodeURIComponent(jsonText)));
        }
      } catch (_) {
        base64 = '';
      }
      return base64 ? `NTA1:${base64}` : '';
    }

    function decodeSaveCode(code) {
      const raw = String(code || '').trim();
      if (!raw.startsWith('NTA1:')) return null;
      const b64 = raw.slice(5).trim();
      if (!b64) return null;
      try {
        const bin = atob(b64);
        let jsonText = '';
        if (typeof TextDecoder !== 'undefined') {
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          jsonText = new TextDecoder().decode(bytes);
        } else {
          jsonText = decodeURIComponent(escape(bin));
        }
        const parsed = JSON.parse(jsonText);
        return isValidSaveData(parsed) ? { data: parsed, jsonText } : null;
      } catch (_) {
        return null;
      }
    }

    function showSettingsHint(text) {
      const hintEl = document.getElementById('spotSettingsHint');
      if (!hintEl) {
        showToast(text);
        return;
      }
      hintEl.hidden = false;
      hintEl.textContent = text;
    }

    function applySlotData(slot, data) {
      try {
        localStorage.setItem(saveSlotKey(slot), JSON.stringify(data));
      } catch (_) {}
      if (slot === activeSaveSlot) {
        closeModal();
        state = loadState();
        syncJuiceAudioPrefs();
        heldPrimer = null;
        selectedRackIndex = -1;
        selectedCounterPillIdx = -1;
        selectedToolId = null;
        selectedGuestId = null;
        lastCollectedFinalBanner = null;
        render();
      }
      updateEntry();
    }

    function readLocalSlotObject(slot) {
      try {
        const saved = localStorage.getItem(saveSlotKey(slot));
        if (!saved) return null;
        const parsed = JSON.parse(saved);
        return isValidSaveData(parsed) ? parsed : null;
      } catch (_) {
        return null;
      }
    }

    function wipeCurrentSlot() {
      try { localStorage.removeItem(saveSlotKey(activeSaveSlot)); } catch (_) {}
      try { window.AlchemySavePlatform?.removeLocalMirror?.(activeSaveSlot); } catch (_) {}
      closeModal();
      state = newGameState(false);
      heldPrimer = null;
      selectedRackIndex = -1;
      selectedCounterPillIdx = -1;
      selectedToolId = null;
      selectedGuestId = null;
      lastCollectedFinalBanner = null;
      render();
      updateEntry();
    }

    updateEntry();

    const savePlatform = window.AlchemySavePlatform;
    const cloudSyncBtn = document.getElementById('spotCloudSyncBtn');
    const exportCodeBtn = document.getElementById('spotExportSaveCodeBtn');
    const importCodeBtn = document.getElementById('spotImportSaveCodeBtn');
    const importWrap = document.getElementById('spotImportSaveWrap');
    const importInput = document.getElementById('spotImportSaveInput');
    const importConfirmBtn = document.getElementById('spotImportSaveConfirmBtn');
    const importCancelBtn = document.getElementById('spotImportSaveCancelBtn');
    const conflictDialog = document.getElementById('spotCloudConflict');
    const conflictDesc = document.getElementById('spotCloudConflictDesc');
    const useCloudBtn = document.getElementById('spotUseCloudBtn');
    const keepLocalBtn = document.getElementById('spotKeepLocalBtn');

    if (cloudSyncBtn) {
      cloudSyncBtn.hidden = !(savePlatform && typeof savePlatform.hasTapCloud === 'function' && savePlatform.hasTapCloud());
      cloudSyncBtn.addEventListener('click', () => {
        if (!(savePlatform && savePlatform.hasTapCloud && savePlatform.hasTapCloud())) {
          showSettingsHint('仅 TapTap 端支持云存档同步');
          return;
        }
        if (selectedSlotState !== 'valid') {
          showSettingsHint('当前槽位暂无可同步进度');
          return;
        }
        requestCloudSaveSync(true).then(res => {
          if (res && res.ok) {
            showSettingsHint('云存档同步完成');
          } else if (res && res.reason === 'throttled') {
            showSettingsHint(`云存档同步冷却中，请稍后再试（约 ${res.waitSec || 60} 秒）`);
          } else {
            showSettingsHint('云存档同步失败，请稍后重试');
          }
        });
      });
    }

    exportCodeBtn?.addEventListener('click', () => {
      const saved = localStorage.getItem(saveSlotKey(activeSaveSlot)) || (selectedSlotState === 'valid' ? JSON.stringify(state) : '');
      if (!saved) {
        showSettingsHint('当前槽位为空，暂无可复制存档码');
        return;
      }
      const code = encodeSaveCode(saved);
      if (!code) {
        showSettingsHint('存档码生成失败');
        return;
      }
      const fallbackCopy = () => {
        try {
          window.prompt('请手动复制以下存档码：', code);
          showSettingsHint('已打开存档码，请手动复制');
        } catch (_) {
          showSettingsHint('当前环境不支持自动复制');
        }
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(code).then(
          () => showSettingsHint(`已复制存档 ${activeSaveSlot} 的存档码`),
          fallbackCopy
        );
      } else {
        fallbackCopy();
      }
    });

    importCodeBtn?.addEventListener('click', () => {
      if (!importWrap) return;
      importWrap.hidden = !importWrap.hidden;
      if (!importWrap.hidden && importInput) {
        importInput.value = '';
        importInput.focus();
      }
    });

    importCancelBtn?.addEventListener('click', () => {
      if (importWrap) importWrap.hidden = true;
    });

    importConfirmBtn?.addEventListener('click', () => {
      const decoded = decodeSaveCode(importInput ? importInput.value : '');
      if (!decoded) {
        showSettingsHint('存档码无效或已损坏，未覆盖当前存档');
        return;
      }
      applySlotData(activeSaveSlot, decoded.data);
      try { savePlatform?.writeLocalMirror?.(activeSaveSlot, decoded.jsonText); } catch (_) {}
      if (importWrap) importWrap.hidden = true;
      showSettingsHint(`已导入至存档 ${activeSaveSlot}（第 ${decoded.data.day} 天）`);
    });

    // 启动标题页异步回填本地镜像并核对云端存档
    if (savePlatform) {
      const localCheck = !localStorage.getItem(saveSlotKey(activeSaveSlot)) && typeof savePlatform.readLocalMirror === 'function'
        ? savePlatform.readLocalMirror(activeSaveSlot).then(mirrorText => {
            if (!mirrorText) return;
            try {
              const parsed = JSON.parse(mirrorText);
              if (isValidSaveData(parsed)) {
                localStorage.setItem(saveSlotKey(activeSaveSlot), mirrorText);
                state = loadState();
                updateEntry();
              }
            } catch (_) {}
          })
        : Promise.resolve();

      localCheck.then(() => {
        if (typeof savePlatform.hasTapCloud !== 'function' || !savePlatform.hasTapCloud()) return;
        savePlatform.reconcileCloudSlots(readLocalSlotObject).then(actions => {
          if (!Array.isArray(actions) || !actions.length) return;
          const conflicts = [];
          for (const item of actions) {
            if (item.action === 'auto_restore') {
              applySlotData(item.slot, item.cloudData);
            } else if (item.action === 'conflict') {
              conflicts.push(item);
            }
          }
          const showNextConflict = () => {
            const c = conflicts.shift();
            if (!c || !conflictDialog) return;
            const cloudDay = Number.isInteger(c.cloudData.day) ? c.cloudData.day : 1;
            const localDay = Number.isInteger(c.localData.day) ? c.localData.day : 1;
            if (conflictDesc) {
              conflictDesc.textContent = `存档 ${c.slot} 的云端进度（第 ${cloudDay} 天）与本机进度（第 ${localDay} 天）差异较大，请选择保留哪一份。`;
            }
            if (useCloudBtn) {
              useCloudBtn.textContent = `恢复云端进度（第 ${cloudDay} 天）`;
              useCloudBtn.onclick = () => {
                applySlotData(c.slot, c.cloudData);
                conflictDialog.close();
                showNextConflict();
              };
            }
            if (keepLocalBtn) {
              keepLocalBtn.textContent = `保留本机进度（第 ${localDay} 天）`;
              keepLocalBtn.onclick = () => {
                conflictDialog.close();
                showNextConflict();
              };
            }
            try {
              if (!conflictDialog.open) conflictDialog.showModal();
            } catch (_) {}
          };
          showNextConflict();
        });
      });
    }
    slotButton.addEventListener('click', () => slotPanel.showModal());
    document.getElementById('spotSettingsButton').addEventListener('click', () => settings.showModal());
    for (const panel of [slotPanel, settings]) {
      panel.querySelector('[data-close]').addEventListener('click', () => panel.close());
    }
    slotPanel.addEventListener('close', updateEntry);
    audioInputs.forEach(input => input.addEventListener('change', () => {
      state[input.dataset.audio] = input.checked;
      syncJuiceAudioPrefs();
      if (selectedSlotState === 'valid') saveState();
      renderTopbar();
    }));
    clearSlotButton?.addEventListener('click', () => {
      if (clearConfirmSlot !== activeSaveSlot) {
        clearConfirmSlot = activeSaveSlot;
        clearSlotButton.classList.add('is-confirming');
        clearSlotButton.textContent = `再次点击确认清空存档 ${activeSaveSlot}`;
        return;
      }
      wipeCurrentSlot();
    });
    entry.querySelectorAll('[data-save-slot]').forEach(button => button.addEventListener('click', () => {
      const slot = Number(button.dataset.saveSlot);
      if (!Number.isInteger(slot) || slot < 1 || slot > 3) return;
      slotPanel.close();
      skipTutCheckbox.checked = false;
      counterPage = 0;
      activeSaveSlot = slot;
      try { localStorage.setItem(ACTIVE_SLOT_KEY, String(slot)); } catch (_) {}
      closeModal();
      state = loadState();
      syncJuiceAudioPrefs();
      heldPrimer = null;
      selectedRackIndex = -1;
      selectedCounterPillIdx = -1;
      selectedToolId = null;
      selectedGuestId = null;
      lastCollectedFinalBanner = null;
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
      if (selectedSlotState === 'corrupt') {
        wipeCurrentSlot();
        return;
      }
      if (selectedSlotState === 'empty') {
        const skip = Boolean(skipTutCheckbox?.checked);
        state = newGameState(skip);
        firstMouthRippleShown = false;
        stockTab = 'materials';
        audioInputs.forEach(input => { state[input.dataset.audio] = input.checked; });
        // 未勾选跳过引导的新局从 Step 0 播放六格冷开场分镜。
        heldPrimer = null;
        selectedRackIndex = -1;
        selectedCounterPillIdx = -1;
        selectedToolId = null;
        selectedGuestId = null;
        lastCollectedFinalBanner = null;
        saveState();
      }
      syncJuiceAudioPrefs();
      playTone('ui_click');
      entry.hidden = true;
      game.inert = false;
      render();
      const firstAction = document.querySelector('#fsOpeningOverlay:not([hidden]) button:not([disabled])')
        || document.querySelector('#fsModalBackdrop:not([hidden]) button:not([disabled])')
        || document.querySelector('#fsMain button.is-tut-focus:not([disabled])')
        || document.querySelector('#fsMain button:not([disabled])');
      if (firstAction) firstAction.focus();
    });
  }
})();
