(() => {
  'use strict';

  const SAVE_KEY = 'nta_spot_candidate_v1';
  const ACTIVE_SLOT_KEY = 'nta_spot_active_slot_v1';
  const META_KEY = 'nta_spot_meta_v1';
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
  const DEFAULT_RENT_SCHEDULE = { 3: 150, 6: 380, 9: 850, 12: 1800, 15: 5000, 18: 11500 };
  const RENT_SCHEDULE = (SIM_CFG && SIM_CFG.rentSchedule && typeof SIM_CFG.rentSchedule === 'object')
    ? { ...DEFAULT_RENT_SCHEDULE, ...SIM_CFG.rentSchedule }
    : DEFAULT_RENT_SCHEDULE;
  const BASE_EXPLODE_OFFSET = (SIM_CFG && Number.isFinite(SIM_CFG.baseExplodeOffset)) ? SIM_CFG.baseExplodeOffset : -0.16;
  const HEAVY_POTENCY_MULT = (SIM_CFG && Number.isFinite(SIM_CFG.heavyPotencyMult)) ? SIM_CFG.heavyPotencyMult : 1.55;
  const FINAL_TURN_REQ = (SIM_CFG && Number.isFinite(SIM_CFG.finalTurnReq)) ? SIM_CFG.finalTurnReq : 64;
  const FINAL_POTENCY_REQ = (SIM_CFG && Number.isFinite(SIM_CFG.finalPotencyReq)) ? SIM_CFG.finalPotencyReq : 180000;
  const DAY1_STARTER_POOL = ['ward', 'seal', 'phoenix', 'chain', 'stone', 'lucky', 'hearth_pin', 'pulse_ring', 'cooling_tag', 'market_tag'];
  const RENT_DAYS = [3, 6, 9, 12, 15, 18];
  const SLOT_EXPANSION_COSTS = { 2: 120, 3: 180, 4: 450, 5: 12000 };
  const TURN_THRESHOLDS = [1, 3, 5, 9, 10, 15, 30, 45, 60, 80, 100];
  const TOOL_TIER_LABELS = { common: '普通', core: '核心', legendary: '神品' };
  const META_UPGRADE_DEFS = [
    { id: 'reroll_unlock', group: '进阶机制解锁', name: '行商重随', maxLevel: 1, costs: [100], desc: '解锁法器选购花钱重随（首次 1,000 文起翻倍）。' },
    { id: 'slot6_unlock', group: '进阶机制解锁', name: '六槽扩建许可', maxLevel: 1, costs: [180], desc: '解锁丹坊扩建中的第 6 法器格位（局内售价 12,000 文）。' },
    { id: 'start_coins', group: '开局遗产', name: '祖传盘缠', maxLevel: 2, costs: [60, 120], desc: '开局铜钱 +150 文/级（最多 2 级）。' },
    { id: 'free_reroll', group: '开局遗产', name: '熟客凭信', maxLevel: 1, costs: [80], desc: '每局首次重随法器免费（1 级）。' },
    { id: 'base_potency', group: '保底底蕴', name: '古法丹基', maxLevel: 3, costs: [90, 160, 240], desc: '基础药力 +5%/级（最多 3 级）。' },
    { id: 'high_turn_guard', group: '保底底蕴', name: '老火控炉', maxLevel: 2, costs: [110, 200], desc: '30 转后炸炉率 -2%/级（最多 2 级）。' },
    { id: 'tool_discount', group: '保底底蕴', name: '行会折券', maxLevel: 2, costs: [100, 180], desc: '法器购价 -5%/级（最多 2 级）。' }
  ];

  const META_TOOL_UNLOCKS = {
    rush_mirror: { name: '连锋镜', hint: '单局累计开启免炸冲刺满 3 次' },
    ember_scale: { name: '衡火秤', hint: '单炉连续 6 步未受损' },
    gold_plaque: { name: '金字匾', hint: '单局名望达到 6' },
    guest_ledger: { name: '招客簿', hint: '单局累计普通售丹成交满 12 笔' },
    broken_link: { name: '断续索', hint: '单炉连续成功或大成满 4 次' },
    market_bell: { name: '风向铃', hint: '单局命中今日行情普通售丹成交满 4 笔' },
    client_contract: { name: '客契册', hint: '单局按客求药性匹配成交满 5 笔' },
    scorch_seal: { name: '焦痕印', hint: '带着至少 3 层伤痕成功收丹 1 次' },
    reverse_fire: { name: '逆火符', hint: '单局累计受损满 8 次' },
    reverse_lamp: { name: '逆命灯', hint: '在炸炉率 ≥ 40% 时受损或挡爆后成功收丹 1 次' },
    pattern_tray: { name: '回纹托', hint: '单局售出 3 枚带伤痕的丹药' },
    material_pouch: { name: '余料囊', hint: '单局累计投料开炉满 10 次' },
    phoenix: { name: '返生鼎符', hint: '单局经历或抵挡炸炉累计满 3 次' },
    fissure_cone: { name: '裂炉锥', hint: '在炸炉率 ≥ 50% 时催炼成功或大成 1 次' },
    ignite_pearl: { name: '引爆珠', hint: '单局累计开启免炸冲刺满 5 次' },
    risk_ruler: { name: '归险尺', hint: '单炉余火满 800 以上时跨过九转节点 1 次' },
    ash_box: { name: '灰烬匣', hint: '单局经历 2 次未被挡下的炸炉' },
    stock_talisman: { name: '进货符', hint: '单局累计售丹总收入达到 25000 文' },
    yin_yang_fan: { name: '阴阳扇', hint: '单局分别售出热性丹与寒性丹各至少 2 枚' },
    abacus_jade: { name: '玉算盘', hint: '单局在换宝客处累计购买 3 件法器' },
    rush_anvil: { name: '冲锋砧', hint: '在免炸冲刺期间跨过 27 转' },
    scar_blade: { name: '淬疤刀', hint: '带着伤痕突破 27 转并成功收丹' },
    vip_token: { name: '贵宾帖', hint: '单笔普通售丹成交额达到 5000 文' },
    spark_seal: { name: '引灵印', hint: '单炉开启 2 次免炸冲刺并成功收丹' },
    nine_fold_mirror: { name: '九转镜', hint: '单丹突破 36 转并成功收丹' },
    blood_jade: { name: '血玉釜', hint: '单丹收丹最终药力达到 1500 以上' },
    kiln_heart: { name: '镇器心', hint: '用丹器通过终考（或炼成单件药力 ≥ 800 的丹器）' },
    seal_ledger: { name: '镇店账', hint: '单局累计售出 3 枚隔夜留存（≥ 1 日）的丹药' }
  };

  const FURNACE_TYPE_DEFS = [
    {
      id: 'standard',
      name: '青铜标准炉',
      tag: '基准平衡',
      pros: '基准规则，无额外修正',
      cons: '无',
      unlockHint: '默认已解锁'
    },
    {
      id: 'fierce',
      name: '凶火裂炉',
      tag: '高险余火',
      pros: '每步余火积蓄翻倍；常规受损药力保留率 72% → 90%',
      cons: '常规催炼基础炸炉率 ×1.25',
      unlockHint: '累计通关 ≥ 1 局，或单局累计炸炉/挡炸 ≥ 3 次'
    },
    {
      id: 'merchant',
      name: '商贾百宝炉',
      tag: '前堂经营',
      pros: '前堂器械槽 2 → 3；今日行情匹配加成 ×1.5；第 1 天赠宝保底含前堂器械',
      cons: '炉前法器槽开局 2 格且上限 -1',
      unlockHint: '累计通关 ≥ 1 局，或单局总收入 ≥ 15,000 文'
    },
    {
      id: 'artificer',
      name: '玄铁器炉',
      tag: '丹器专精',
      pros: '第 1 天即解锁丹器页签；丹器坯料永久 7 折；丹器大成权重 +25%',
      cons: '普通丹药基础估值 -10%',
      unlockHint: '累计通关 ≥ 2 局，或使用丹器通过终考'
    },
    {
      id: 'talisman',
      name: '符箓灵炉',
      tag: '冲刺爆发',
      pros: '护炉符满格阈值 9 → 8；免炸冲刺期每次成功/大成药力倍率 ×1.08',
      cons: '非免炸冲刺期基础炸炉率 ×1.12',
      unlockHint: '累计通关 ≥ 3 局，或单局开启免炸冲刺 ≥ 3 次且通关'
    }
  ];
  const FURNACE_TYPE_IDS = new Set(FURNACE_TYPE_DEFS.map(f => f.id));

  const EXAM_RANK_MAX = 8;
  const EXAM_RANK_DEFS = [
    { rank: 0, name: '常规考', summary: '基准规则，无额外考级压迫' },
    { rank: 1, name: '严租考', summary: '全部 6 期铺租 +15%' },
    { rank: 2, name: '紧料考', summary: '重料第 2 炉起加价 +40%' },
    { rank: 3, name: '高标考', summary: '终考门槛提至 68 转或 225,000 药力' },
    { rank: 4, name: '燥火考', summary: '25 转起常规催炼炸炉率 ×1.10' },
    { rank: 5, name: '择性考', summary: '终考指定单一药性（玄铁器炉改为须交丹器）' },
    { rank: 6, name: '行市考', summary: '普通成交命中今日行情 +10%，未命中 -10%' },
    { rank: 7, name: '御器考', summary: '终考提至 72 转或 280,000 药力；法器进价 +15%' },
    { rank: 8, name: '九转宗师考', summary: '铺租总涨幅 +25%（覆盖 1 阶 +15%）；终考 75 转或 320,000 药力，带伤痕须 350,000 药力' }
  ];

  function clampExamRank(rank, max = EXAM_RANK_MAX) {
    const n = Number(rank);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(max, Math.floor(n)));
  }

  function defaultMetaState() {
    const upgrades = {};
    for (const d of META_UPGRADE_DEFS) upgrades[d.id] = 0;
    return {
      version: 1,
      legacyPoints: 0,
      totalEarned: 0,
      runsCompleted: 0,
      upgrades,
      unlockedTools: [],
      unlockedFurnaces: ['standard'],
      selectedFurnaceId: 'standard',
      furnaceWins: {},
      maxUnlockedRank: 0,
      selectedRank: 0,
      furnaceMaxRank: {}
    };
  }

  function loadMetaState() {
    const base = defaultMetaState();
    try {
      const raw = JSON.parse(localStorage.getItem(META_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (Number.isFinite(raw.legacyPoints) && raw.legacyPoints >= 0) base.legacyPoints = Math.floor(raw.legacyPoints);
        if (Number.isFinite(raw.totalEarned) && raw.totalEarned >= 0) base.totalEarned = Math.floor(raw.totalEarned);
        if (Number.isFinite(raw.runsCompleted) && raw.runsCompleted >= 0) base.runsCompleted = Math.floor(raw.runsCompleted);
        if (raw.upgrades && typeof raw.upgrades === 'object') {
          for (const d of META_UPGRADE_DEFS) {
            const lv = Number(raw.upgrades[d.id]);
            if (Number.isFinite(lv) && lv > 0) base.upgrades[d.id] = Math.min(d.maxLevel, Math.floor(lv));
          }
        }
        if (Array.isArray(raw.unlockedTools)) {
          base.unlockedTools = [...new Set(raw.unlockedTools.filter(id => typeof id === 'string' && id.trim().length > 0))];
        }
        if (Array.isArray(raw.unlockedFurnaces)) {
          const valid = raw.unlockedFurnaces.filter(id => typeof id === 'string' && FURNACE_TYPE_IDS.has(id));
          base.unlockedFurnaces = [...new Set(['standard', ...valid])];
        }
        if (typeof raw.selectedFurnaceId === 'string' && base.unlockedFurnaces.includes(raw.selectedFurnaceId)) {
          base.selectedFurnaceId = raw.selectedFurnaceId;
        }
        if (raw.furnaceWins && typeof raw.furnaceWins === 'object') {
          const wins = {};
          for (const [k, v] of Object.entries(raw.furnaceWins)) {
            const n = Number(v);
            if (FURNACE_TYPE_IDS.has(k) && Number.isFinite(n) && n >= 0) {
              wins[k] = Math.floor(n);
            }
          }
          base.furnaceWins = wins;
        }
        if (raw.maxUnlockedRank !== undefined && raw.maxUnlockedRank !== null && Number.isFinite(Number(raw.maxUnlockedRank))) {
          base.maxUnlockedRank = clampExamRank(raw.maxUnlockedRank, EXAM_RANK_MAX);
        } else if (getTotalFurnaceWins(base) >= 1) {
          base.maxUnlockedRank = 1;
        }
        if (raw.selectedRank !== undefined && raw.selectedRank !== null && Number.isFinite(Number(raw.selectedRank))) {
          base.selectedRank = clampExamRank(raw.selectedRank, base.maxUnlockedRank);
        }
        if (raw.furnaceMaxRank && typeof raw.furnaceMaxRank === 'object') {
          const maxRanks = {};
          for (const [k, v] of Object.entries(raw.furnaceMaxRank)) {
            const n = Number(v);
            if (FURNACE_TYPE_IDS.has(k) && Number.isFinite(n) && n >= 0) {
              maxRanks[k] = clampExamRank(n, EXAM_RANK_MAX);
            }
          }
          base.furnaceMaxRank = maxRanks;
        }
      }
    } catch (_) {}
    return base;
  }

  function saveMetaState(meta) {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
      return true;
    } catch (_) {
      return false;
    }
  }

  function getMetaLevel(id) {
    const meta = loadMetaState();
    return meta.upgrades[id] || 0;
  }

  function isToolUnlocked(toolId) {
    if (!META_TOOL_UNLOCKS[toolId]) return true;
    return loadMetaState().unlockedTools.includes(toolId);
  }

  function unlockMetaTool(toolId) {
    const rule = META_TOOL_UNLOCKS[toolId];
    if (!rule) return false;
    const meta = loadMetaState();
    if (meta.unlockedTools.includes(toolId)) return false;
    meta.unlockedTools.push(toolId);
    saveMetaState(meta);
    showToast(`解锁新奇器：${rule.name}，后续可于换宝客处遇见`);
    return true;
  }

  function getFurnaceDef(id) {
    return FURNACE_TYPE_DEFS.find(f => f.id === id) || FURNACE_TYPE_DEFS[0];
  }

  function isFurnaceUnlocked(id) {
    if (id === 'standard') return true;
    return loadMetaState().unlockedFurnaces.includes(id);
  }

  function unlockMetaFurnace(id) {
    if (!FURNACE_TYPE_IDS.has(id) || id === 'standard') return false;
    const meta = loadMetaState();
    if (meta.unlockedFurnaces.includes(id)) return false;
    meta.unlockedFurnaces.push(id);
    saveMetaState(meta);
    if (state) {
      if (!Array.isArray(state.newlyUnlockedFurnaces)) state.newlyUnlockedFurnaces = [];
      if (!state.newlyUnlockedFurnaces.includes(id)) state.newlyUnlockedFurnaces.push(id);
    }
    const def = getFurnaceDef(id);
    showToast(`解锁新丹炉：${def.name}，下局开炉可选用`);
    return true;
  }

  function selectMetaFurnace(id) {
    if (!FURNACE_TYPE_IDS.has(id)) return false;
    const meta = loadMetaState();
    if (id !== 'standard' && !meta.unlockedFurnaces.includes(id)) return false;
    meta.selectedFurnaceId = id;
    saveMetaState(meta);
    return true;
  }

  function getTotalFurnaceWins(meta = loadMetaState()) {
    const wins = meta?.furnaceWins && typeof meta.furnaceWins === 'object' ? meta.furnaceWins : {};
    return Object.values(wins).reduce((sum, n) => sum + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0), 0);
  }

  function getExamRankDef(rank) {
    const r = clampExamRank(rank, EXAM_RANK_MAX);
    return EXAM_RANK_DEFS.find(d => d.rank === r) || EXAM_RANK_DEFS[0];
  }

  function selectMetaRank(rank) {
    const num = Number(rank);
    if (!Number.isFinite(num)) return false;
    const r = Math.floor(num);
    const meta = loadMetaState();
    if (r < 0 || r > meta.maxUnlockedRank) return false;
    meta.selectedRank = r;
    saveMetaState(meta);
    return true;
  }

  function getActiveExamRankEffects(rank) {
    const r = clampExamRank(rank, EXAM_RANK_MAX);
    if (r <= 0) return [];
    return EXAM_RANK_DEFS.slice(1, r + 1).map(d => ({ ...d }));
  }

  function getCounterToolSlots(st = state) {
    return st?.furnaceType === 'merchant' ? 3 : 2;
  }

  function getRitualChargeMax(st = state) {
    return st?.furnaceType === 'talisman' ? 8 : 9;
  }

  const RESERVE_SLOTS = 2;
  const COUNTER_TOOL_IDS = new Set([
    'cooling_tag', 'market_tag', 'medicine_seal', 'ember_tray', 'ash_contract',
    'consign_plate', 'craft_mold', 'client_contract', 'material_pouch', 'stock_talisman',
    'material_scale', 'market_bell', 'gold_plaque', 'guest_ledger', 'cellar_jar',
    'broker_scale', 'abacus_jade', 'vip_token', 'seal_ledger'
  ]);
  function isCounterTool(id) {
    return COUNTER_TOOL_IDS.has(id);
  }

  function maxSlotsUnlocked(st = state) {
    const base = getMetaLevel('slot6_unlock') >= 1 ? 6 : 5;
    return st?.furnaceType === 'merchant' ? base - 1 : base;
  }

  function buyMetaUpgrade(id) {
    const def = META_UPGRADE_DEFS.find(d => d.id === id);
    if (!def) return { ok: false, reason: 'invalid' };
    const meta = loadMetaState();
    const lv = meta.upgrades[id] || 0;
    if (lv >= def.maxLevel) return { ok: false, reason: 'maxed', meta };
    const cost = def.costs[lv];
    if (meta.legacyPoints < cost) return { ok: false, reason: 'insufficient', meta };
    meta.legacyPoints -= cost;
    meta.upgrades[id] = lv + 1;
    saveMetaState(meta);
    return { ok: true, meta, def, level: lv + 1, cost };
  }

  function settleRunLegacyPoints() {
    if (!state || !state.finished) return { earned: 0, total: loadMetaState().legacyPoints };
    if (state.legacyAwarded) {
      return { earned: state.legacyEarnedThisRun || 0, total: loadMetaState().legacyPoints };
    }
    const maxTurn = Math.max(state.stats?.maxTurn || 1, state.furnace?.turn || 1, ...(state.rack || []).map(p => p?.turn || 1));
    const totalRevenue = Math.max(0, state.stats?.totalRevenue || 0);
    const days = Math.max(1, state.day || 1);
    const winBonus = state.finishOutcome === 'win' ? 120 : 0;
    const baseEarned = Math.max(10, Math.floor(maxTurn * 2) + Math.floor(totalRevenue / 500) + days * 5 + winBonus);
    const rank = clampExamRank(state.examRank || 0);
    const earned = Math.round(baseEarned * (1 + 0.10 * rank));
    const meta = loadMetaState();
    meta.legacyPoints += earned;
    meta.totalEarned += earned;
    meta.runsCompleted += 1;
    let newlyUnlockedRank = null;
    if (state.finishOutcome === 'win') {
      const fid = FURNACE_TYPE_IDS.has(state.furnaceType) ? state.furnaceType : 'standard';
      meta.furnaceWins = meta.furnaceWins && typeof meta.furnaceWins === 'object' ? meta.furnaceWins : {};
      meta.furnaceWins[fid] = (meta.furnaceWins[fid] || 0) + 1;
      meta.furnaceMaxRank = meta.furnaceMaxRank && typeof meta.furnaceMaxRank === 'object' ? meta.furnaceMaxRank : {};
      const prevMax = Number.isFinite(meta.furnaceMaxRank[fid]) ? meta.furnaceMaxRank[fid] : -1;
      meta.furnaceMaxRank[fid] = Math.max(prevMax, rank);
      if (rank >= meta.maxUnlockedRank && meta.maxUnlockedRank < EXAM_RANK_MAX) {
        meta.maxUnlockedRank = Math.min(EXAM_RANK_MAX, rank + 1);
        newlyUnlockedRank = meta.maxUnlockedRank;
        state.newlyUnlockedRank = newlyUnlockedRank;
      }
    }
    saveMetaState(meta);
    const totalWins = getTotalFurnaceWins(meta);
    if (totalWins >= 1 || (state.stats?.explosionOrBlocked || 0) >= 3) unlockMetaFurnace('fierce');
    if (totalWins >= 1 || (state.stats?.totalRevenue || 0) >= 15000) unlockMetaFurnace('merchant');
    if (totalWins >= 2 || (state.finishOutcome === 'win' && Boolean(state.finishWithCraft))) unlockMetaFurnace('artificer');
    if (totalWins >= 3 || (state.finishOutcome === 'win' && (state.rushCount || 0) >= 3)) unlockMetaFurnace('talisman');
    if (newlyUnlockedRank !== null) {
      showToast(`进阶解锁：已开启 ${newlyUnlockedRank} 阶考级`);
    }
    state.legacyAwarded = true;
    state.legacyEarnedThisRun = earned;
    return { earned, total: meta.legacyPoints };
  }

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
    3: { arcId: 'special-hua', stage: 1, minTurn: 4, minValue: 70, mult: 1.55, intro: '今晚万寿堂会顶场，急求压咳好丹！' },
    6: { arcId: 'special-bai', stage: 1, minTurn: 6, minValue: 150, mult: 1.65, intro: '别人怕丹毒，只管把火扇猛些给我练胆！' },
    9: { arcId: 'imperial-gao', stage: 1, minTurn: 10, minValue: 400, mult: 1.75, intro: '九日过去，杂家来替司礼监瞧瞧火候——掌柜可有像样的现货？' },
    12: { arcId: 'special-hua', stage: 2, minTurn: 14, minValue: 900, mult: 1.85, intro: '' },
    15: { arcId: 'special-bai', stage: 2, minTurn: 18, minValue: 1800, mult: 1.95, intro: '' },
    18: { arcId: 'imperial-gao', stage: 2, minTurn: 24, minValue: 3800, mult: 2.15, intro: '' }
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

  const TOOL_SCHOOL_MAP = {
    ...Object.fromEntries(
      ((Economy && Array.isArray(Economy.TOOL_DEFS)) ? Economy.TOOL_DEFS : []).map(t => [t.id, t.school])
    ),
    rite_censer: 'stable',
    rush_mirror: 'overload',
    forge_hammer: 'shared',
    ember_scale: 'stable',
    market_bell: 'business',
    gold_plaque: 'business',
    guest_ledger: 'business',
    cellar_jar: 'business',
    talisman_bell: 'stable',
    rush_anvil: 'overload',
    spark_seal: 'overload',
    yin_yang_fan: 'shared',
    frost_core: 'stable',
    blazing_core: 'overload',
    nine_fold_mirror: 'shared',
    blood_jade: 'overload',
    gamble_dice: 'overload',
    scar_blade: 'scar',
    spirit_mold: 'shared',
    kiln_heart: 'overload',
    broker_scale: 'business',
    abacus_jade: 'business',
    vip_token: 'business',
    seal_ledger: 'business'
  };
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
  let counterToolsOpen = false; // 前堂顶部携炉法器轻量浮层开关
  let counterSwapToolId = null; // 前堂浮层内展开换阵预览的备匣法器 id
  let dragToolState = null;     // { zone: 'equipped'|'reserve', index: number, id: string }
  let oddsDetailOpen = false;
  let selectedGuestId = null;
  let focusedGuestId = null;       // 前堂当前立于柜前的单客 cid
  let counterDepartingGuest = null; // 成交后离场停顿期间的残影客
  let counterTransitionPhase = 'idle'; // 'idle' | 'leaving' | 'entering'
  let counterTransitionTimer = null;

  function clearCounterTransition() {
    if (counterTransitionTimer) {
      clearTimeout(counterTransitionTimer);
      counterTransitionTimer = null;
    }
    counterDepartingGuest = null;
    counterTransitionPhase = 'idle';
  }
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

  function nextRentInfo(day, st = state) {
    if (day > 18) {
      return { targetDay: null, daysLeft: null, amount: 0, noMoreRent: true };
    }
    const targetDay = RENT_DAYS.find(d => d >= day);
    if (!targetDay) {
      return { targetDay: null, daysLeft: null, amount: 0, noMoreRent: true };
    }
    const targetState = (st && typeof st === 'object') ? st : state;
    const rank = clampExamRank(targetState?.examRank || 0);
    const mult = rank >= 8 ? 1.25 : rank >= 1 ? 1.15 : 1;
    const amount = Math.round((RENT_SCHEDULE[targetDay] || 0) * mult);
    return { targetDay, daysLeft: targetDay - day, amount, noMoreRent: false };
  }

  function natureName(nature) {
    return ({ warm: '热性', cool: '寒性', neutral: '平性' })[nature] || '';
  }

  function formatFinalRequirementText(req) {
    const parts = [`单枚 ${req.minTurn} 转以上，或单枚药力达 ${req.minPotency} 以上`];
    if (req.requireCraft) parts.push('须为丹器');
    else if (req.requiredNature) parts.push(`须为${natureName(req.requiredNature)}丹药`);
    if (req.cleanOrPotency) parts.push(`若带伤痕须达 ${req.cleanOrPotency} 药力`);
    return parts.join('；');
  }

  function formatCustomerDetail(c) {
    if (!c) return '';
    if (c.kind === 'final') {
      const req = getFinalRequirements(state);
      return `终考交付：需${formatFinalRequirementText(req)}的长生仙丹。`;
    }
    if (c.kind === 'treasure') {
      if (c.isToolShop) return '高价法器行商：明码标价售卖 3 件常驻法器，可现钱全款购买，或任选 1 颗成品丹按全额市价抵价。';
      return `换宝客：交付 ${c.minTurn} 转及以上丹药，可三选一换取常驻法器。`;
    }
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
      return `贵客求丹 · 高价加名望：需 ${c.minTurn} 转及以上且药力 ≥ ${c.minValue || 0} 的${natLabel}${traitNote}，成交按 ${pct}% 全额计价（不封顶）。${c.nature === 'neutral' ? '平性可选素露或厚土，需药引货源一阶。' : ''}`;
    }
    const effMinTurn = effectiveCustomerMinTurn(c);
    if (c.isCraftBuyer || String(c.cid || '').startsWith('craft-buyer-')) {
      return `收丹器：收购丹器或 ${effMinTurn} 转及以上丹药，成交售价提高 ${Math.round((c.bonusRate || 0.4) * 100)}%（全额不封顶）。`;
    }
    if (c.kind === 'rich') {
      const pct = Math.round((c.bonusRate || 0) * 100);
      if (c.richTrack === 'potency') {
        return `高药力豪客：收购药力 ≥ ${c.minValue}（${c.minTurn}转+）的任意丹药，成交售价提高 ${pct}%（全额不封顶）。`;
      }
      return `高转豪客：收购 ${c.minTurn} 转及以上（药力 ≥ ${c.minValue || 0}）的任意丹药，成交售价提高 ${pct}%（全额不封顶）。`;
    }
    const bonusPct = Math.round((c.bonusRate || 0) * 100);
    const turnReqStr = effMinTurn > 1 ? `${effMinTurn} 转及以上、` : '';
    if (c.fixedMinPayout) {
      return `收购${turnReqStr}${natLabel}，药力需达到 ${c.minValue} 以上，成交保底赏 ${c.fixedMinPayout} 钱（售价提高 ${bonusPct}%）。`;
    }
    return `收购${turnReqStr}${natLabel}，药力需达到 ${c.minValue} 以上，按全额药力计价，成交售价提高 ${bonusPct}%。`;
  }

  function repTierInfo(rep, day = 4) {
    const heavyUnlocked = day >= 4;
    if (rep <= 2) return { name: '初立门户', mult: 1.0, richBonus: 0, primerDisc: 1, desc: '来客正常登门，按药力基准价收购。' };
    if (rep <= 5) return { name: '小有名气', mult: 1.1, richBonus: 0.20, primerDisc: 0.95, desc: heavyUnlocked ? '售价提高 10%，豪客更易登门，进购灵材享 95 折。' : '售价提高 10%，豪客更易登门。' };
    if (rep <= 8) return { name: '远近闻名', mult: 1.25, richBonus: 0.40, primerDisc: 0.90, desc: heavyUnlocked ? '售价提高 25%，可迎来双豪客，进购灵材享 9 折。' : '售价提高 25%，可迎来双豪客。' };
    return { name: '名震京畿', mult: 1.4, richBonus: 0.65, primerDisc: 0.85, desc: heavyUnlocked ? '售价提高 40%，双豪客频至，进购灵材享 85 折。' : '售价提高 40%，双豪客频至。' };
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

  function treasureGuestIntro(g, treasureMet = {}, reqTurn = 4, isToolShop = false) {
    const met = Boolean(treasureMet && treasureMet[g.id]);
    if (isToolShop) {
      if (g.id === 'special-jiao') {
        return met
          ? '后山古窑新出三件压箱底的法器，明码标价，现钱或高转好丹抵价皆可！'
          : '老道随身带了三件秘藏法器售卖，手头宽裕可直接买下，或拿好丹按市价抵扣。';
      }
      if (g.id === 'special-qin') {
        return met
          ? '侯府私库又理出三件炉前法器，现钱全款或好丹折抵货款任君挑选。'
          : '侯府私库出让三件老辈法器，明码实价，亦收高转好丹全额抵价。';
      }
      return met
        ? '下官新收罗三件稀罕法器，照旧现钱售卖，有好丹亦可按全额市价抵扣。'
        : '下官经手契书收得三件炉前法器，明码标价，现钱或以丹抵价均可成交。';
    }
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
    const reqVal = Number.isFinite(m.minValue) ? m.minValue : Math.round(90 + day * 28);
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
      tag: `${stg?.orderName || '贵客求丹'} · ${natStr}${m.minTurn}转+ · ≥${reqVal}${traitHint ? ' · ' + traitHint : ''}`,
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

  function demandTierForDay(day, slotIdx = 0) {
    let minTurn;
    if (day <= 6) {
      const base = Math.min(6, Math.max(2, day));
      minTurn = clamp(base + (slotIdx === 1 ? 1 : 0), 2, 6);
    } else if (day <= 13) {
      const base = 8 + Math.floor(((day - 7) * 8) / 6);
      minTurn = clamp(base + (slotIdx === 1 ? 1 : 0), 8, 16);
    } else {
      const base = 18 + Math.floor(((day - 14) * 10) / 7);
      minTurn = clamp(base + (slotIdx === 1 ? 1 : 0), 18, 28);
    }
    const basePot = calcBaseValue(minTurn, qualityAtTurn(minTurn), 1, 'regular', 'steady', 0, true);
    const minValue = Math.max(30, Math.round((basePot * (0.85 + slotIdx * 0.05)) / 10) * 10);
    return { minTurn, minValue };
  }

  function richTrackSpecForDay(day, track) {
    if (track === 'potency') {
      if (day <= 6) {
        return { richTrack: 'potency', minTurn: 4, minValue: 300 + (day - 1) * 100 };
      }
      if (day <= 13) {
        return { richTrack: 'potency', minTurn: 10, minValue: 3000 + (day - 7) * 800 };
      }
      return { richTrack: 'potency', minTurn: 16, minValue: 15000 + (day - 14) * 3000 };
    }
    if (day <= 6) {
      const minTurn = Math.min(12, 6 + day);
      const minValue = Math.max(80, Math.round((calcBaseValue(minTurn, qualityAtTurn(minTurn), 1, 'regular', 'steady', 0, true) * 0.5) / 10) * 10);
      return { richTrack: 'turn', minTurn, minValue };
    }
    if (day <= 13) {
      const minTurn = 20 + Math.floor(((day - 7) * 10) / 6);
      const minValue = Math.max(500, Math.round((calcBaseValue(minTurn, qualityAtTurn(minTurn), 1, 'regular', 'steady', 0, true) * 0.5) / 50) * 50);
      return { richTrack: 'turn', minTurn, minValue };
    }
    const minTurn = 35 + Math.floor(((day - 14) * 13) / 7);
    const minValue = Math.max(2000, Math.round((calcBaseValue(minTurn, qualityAtTurn(minTurn), 1, 'regular', 'steady', 0, true) * 0.45) / 100) * 100);
    return { richTrack: 'turn', minTurn, minValue };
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
          richTrack: 'turn',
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
    const commonPool = (day >= 5 && market?.id !== 'm_craft') ? COMMON_CUSTOMERS : COMMON_CUSTOMERS.slice(0, 4);
    const richChance = (day >= 7 ? 0.65 : 0.40) + tier.richBonus + plaqueLevel * 0.15;
    const primaryTrack = (day % 2 === 0) ? 'turn' : 'potency';
    const secondaryTrack = primaryTrack === 'turn' ? 'potency' : 'turn';
    const secondRichEnabled = richChance > 1 && commonCount >= 2;
    let richSpawned = 0;
    for (let i = 0; i < commonCount; i++) {
      // 第五天把器铺掌柜放在普通客的最后一位，丹器行情日由专席接待。
      const forceArtificer = day === 5 && market?.id !== 'm_craft' && i === commonCount - 1;
      const isPrimaryRichSlot = !forceArtificer && i === commonCount - 1;
      const isSecondRichSlot = !forceArtificer && secondRichEnabled && i === commonCount - 2;
      const isRich = (isPrimaryRichSlot && Math.random() < Math.min(1, richChance))
        || (isSecondRichSlot && Math.random() < Math.min(1, richChance - 1));
      const c = forceArtificer
        ? COMMON_CUSTOMERS[4]
        : isRich
          ? COMMON_CUSTOMERS[(day + i) % 4]
          : commonPool[(day + i) % commonPool.length];
      const isArtificer = !isRich && c.id === 'artificer';
      const wantCool = (day + i) % 3 === 1;
      const wantWarm = (day + i) % 3 === 0;
      const nature = (isRich || isArtificer) ? null : (wantCool ? 'cool' : wantWarm ? 'warm' : null);

      let minTurn = 1;
      let minValue = 60;
      let richTrack = null;
      if (isArtificer) {
        const dt = demandTierForDay(day, i);
        minTurn = dt.minTurn;
        minValue = dt.minValue;
      } else if (isRich) {
        const track = richSpawned === 0 ? primaryTrack : secondaryTrack;
        richSpawned++;
        const spec = richTrackSpecForDay(day, track);
        richTrack = spec.richTrack;
        minTurn = spec.minTurn;
        minValue = spec.minValue;
      } else {
        const dt = demandTierForDay(day, i);
        minTurn = dt.minTurn;
        minValue = dt.minValue;
      }

      const bonusRate = Number((isRich ? 0.45 + plaqueLevel * 0.08 : isArtificer ? 0.35 : 0.25 + (i === 0 ? 0.10 : 0)).toFixed(2));
      const pctStr = `+${Math.round(bonusRate * 100)}%`;
      const tag = isArtificer
        ? `收丹器或 ${minTurn}转+丹 · ${pctStr}`
        : isRich
          ? (richTrack === 'potency'
            ? `高药力豪客 · 药力≥${minValue} (${pctStr})`
            : `高转豪客 · ${minTurn}转+ (${pctStr})`)
          : `${nature === 'cool' ? '寒丹' : nature === 'warm' ? '热丹' : '任意丹'} ${minTurn}转+ · ≥${minValue} · ${pctStr}`;
      list.push({
        cid: `cust-${day}-${i}`,
        name: c.name,
        portrait: c.portrait,
        noteStyle: c.note,
        kind: isRich ? 'rich' : 'demand',
        richTrack,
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
      const isToolShop = day >= 4;
      const reqTurn = isToolShop ? 0 : treasureMinTurnForDay(day);
      list.push({
        cid: `treasure-${day}`,
        treasureId: g.id,
        name: g.name,
        portrait: g.portrait,
        noteStyle: g.note,
        kind: 'treasure',
        isToolShop,
        shopPicks: null,
        rerollCount: 0,
        tag: isToolShop ? '法器行商 · 现钱/好丹抵价' : `以丹换法器 · ${reqTurn}转+`,
        intro: treasureGuestIntro(g, extraOpts?.treasureMet, reqTurn, isToolShop),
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
    if (day === 21) {
      const finalReq = getFinalRequirements(extraOpts?.examState || state);
      const extraTags = [];
      if (finalReq.requireCraft) extraTags.push('须丹器');
      else if (finalReq.requiredNature) extraTags.push(`须${natureName(finalReq.requiredNature)}`);
      if (finalReq.cleanOrPotency) extraTags.push(`带伤痕须${finalReq.cleanOrPotency}药力`);
      list.unshift({
        cid: 'imperial-final', name: '宫廷使者', portrait: COMMON_CUSTOMERS[0].portrait,
        noteStyle: COMMON_CUSTOMERS[0].note, kind: 'final',
        tag: `长生仙丹 · ${finalReq.minTurn}转以上 或 药力${finalReq.minPotency}以上${extraTags.length ? `（${extraTags.join('·')}）` : ''}`,
        nature: finalReq.requiredNature || null,
        minValue: finalReq.minPotency, minTurn: finalReq.minTurn, bonusRate: 0, fulfilled: false
      });
    }
    const hasVipToken = extraOpts?.hasVipToken !== undefined
      ? !!extraOpts.hasVipToken
      : Boolean(state && hasTool('vip_token'));
    if (hasVipToken) {
      const vipGuest = COMMON_CUSTOMERS[(day + 2) % 4];
      const vipSpec = richTrackSpecForDay(day, primaryTrack);
      const vipBonusRate = Number((0.45 + plaqueLevel * 0.08).toFixed(2));
      const vipPctStr = `+${Math.round(vipBonusRate * 100)}%`;
      list.push({
        cid: `vip-rich-${day}`,
        name: vipGuest.name,
        portrait: vipGuest.portrait,
        noteStyle: vipGuest.note,
        kind: 'rich',
        richTrack: vipSpec.richTrack,
        isCraftBuyer: false,
        tag: vipSpec.richTrack === 'potency'
          ? `高药力豪客 · 药力≥${vipSpec.minValue} (${vipPctStr})`
          : `高转豪客 · ${vipSpec.minTurn}转+ (${vipPctStr})`,
        nature: null,
        minValue: vipSpec.minValue,
        minTurn: vipSpec.minTurn,
        bonusRate: vipBonusRate,
        fulfilled: false
      });
      for (const item of list) {
        if (item && item.kind === 'rich') {
          item.bonusRate = Number(((item.bonusRate || 0) + 0.15).toFixed(2));
          const pctStr = `+${Math.round(item.bonusRate * 100)}%`;
          item.tag = item.isCraftBuyer
            ? `收丹器或 ${item.minTurn} 转+丹 · ${pctStr}`
            : item.richTrack === 'potency'
              ? `高药力豪客 · 药力≥${item.minValue} (${pctStr})`
              : `高转豪客 · ${item.minTurn}转+ (${pctStr})`;
        }
      }
    }
    return sortCustomerQueue(list);
  }

  function newGameState(skipTutorial = false, furnaceType = null, examRank = null) {
    if (typeof window !== 'undefined' && window.OpeningSequence && typeof window.OpeningSequence.reset === 'function') {
      window.OpeningSequence.reset();
    }
    const meta = loadMetaState();
    let resolvedFurnaceType = 'standard';
    if (furnaceType != null && furnaceType !== '') {
      resolvedFurnaceType = (typeof furnaceType === 'string' && FURNACE_TYPE_IDS.has(furnaceType)) ? furnaceType : 'standard';
    } else if (typeof meta.selectedFurnaceId === 'string' && meta.unlockedFurnaces.includes(meta.selectedFurnaceId)) {
      resolvedFurnaceType = meta.selectedFurnaceId;
    }
    let resolvedExamRank = 0;
    if (examRank != null && examRank !== '' && Number.isFinite(Number(examRank))) {
      resolvedExamRank = clampExamRank(examRank, EXAM_RANK_MAX);
    } else {
      resolvedExamRank = clampExamRank(meta.selectedRank, meta.maxUnlockedRank);
    }
    const finalRequireCraft = resolvedExamRank >= 5 && resolvedFurnaceType === 'artificer';
    const finalRequiredNature = (resolvedExamRank >= 5 && !finalRequireCraft)
      ? (Math.random() < 0.5 ? 'warm' : 'cool')
      : null;
    const tutorialActive = !skipTutorial;
    const market = createDailyMarket(1, tutorialActive);
    const tomorrowMarket = createDailyMarket(2, false);
    const milestoneArcs = {
      'special-hua': { stage1Result: 'none', stage2Result: 'none' },
      'special-bai': { stage1Result: 'none', stage2Result: 'none' },
      'imperial-gao': { stage1Result: 'none', stage2Result: 'none' }
    };
    const treasureMet = { 'special-jiao': false, 'special-qin': false, 'special-cui': false };
    const treasureSeenDay = { 'special-jiao': 0, 'special-qin': 0, 'special-cui': 0 };
    const startCoinsBonus = 150 * getMetaLevel('start_coins');
    return {
      version: 4,
      furnaceType: resolvedFurnaceType,
      examRank: resolvedExamRank,
      finalRequiredNature,
      finalRequireCraft,
      newlyUnlockedRank: null,
      newlyUnlockedFurnaces: [],
      finishWithCraft: false,
      view: 'furnace',
      day: 1,
      soundEnabled: true,
      ambienceEnabled: true,
      bgmEnabled: true,
      coins: 80 + startCoinsBonus,
      rep: 1,
      repRewardsClaimed: [],
      misses: 0,
      finished: false,
      finishOutcome: '',
      legacyAwarded: false,
      legacyEarnedThisRun: 0,
      toolsBoughtCount: 0,
      freeRerollUsed: false,
      rushCount: 0,
      goldPlaqueRepDay: 0,
      guestLedgerRerollDay: 0,
      vipTokenRepDay: 0,
      sealLedgerRepDay: 0,
      nextScarBladePenalty: null,
      freeGrassUsedDay: 0,
      debtCoins: 0,
      creditUsesToday: 0,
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
      craftUnlockNotified: resolvedFurnaceType === 'artificer',
      craftUnlockBanner: false,
      selectedPrimer: 'warm_wood',
      primerTab: 'pill',
      selectedTier: 'regular',
      equipped: [],
      counterTools: [],
      reserve: [],
      discoveredTools: [],
      slots: resolvedFurnaceType === 'merchant' ? 2 : 3,
      upgrades: {
        furnaceSpeed: 0,
        plaque: 0,
        channel: 0
      },
      rack: [],
      market,
      tomorrowMarket,
      customers: createDailyCustomers(1, 1, market, 0, tutorialActive, { milestoneArcs, treasureSeenDay, lastTreasureDay: 0, treasureMet, hasVipToken: false }),
      banners: [],
      milestoneArcs,
      treasureMet,
      treasureSeenDay,
      lastTreasureDay: 0,
      furnace: null,
      lastTriggeredTools: [],
      guestBubble: null,
      lastFeedback: { text: '', tone: '', until: 0 },
      todaySummary: { earned: 0, sold: 0, spent: 0, otherIncome: 0, openingRep: 1 },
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
      stats: {
        attempts: 0, sold: 0, explosions: 0, maxTurn: 1, totalRevenue: 0,
        marketMatchedSales: 0, natureMatchedSales: 0, damageCount: 0,
        scarredSales: 0, explosionOrBlocked: 0, warmSold: 0, coolSold: 0,
        shopToolsBought: 0, overnightSales: 0
      },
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

        raw.rep = Math.max(1, Math.min(10, Math.floor(raw.rep || 1)));
        raw.creditUsesToday = Number.isFinite(raw.creditUsesToday) ? raw.creditUsesToday : 0;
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
        if (!Number.isFinite(raw.toolsBoughtCount)) raw.toolsBoughtCount = 0;
        if (raw.freeRerollUsed === undefined) raw.freeRerollUsed = false;
        if (!Number.isFinite(raw.rushCount)) raw.rushCount = 0;
        if (!Number.isFinite(raw.goldPlaqueRepDay)) raw.goldPlaqueRepDay = 0;
        if (!Number.isFinite(raw.guestLedgerRerollDay)) raw.guestLedgerRerollDay = 0;
        if (!Number.isFinite(raw.vipTokenRepDay)) raw.vipTokenRepDay = 0;
        if (!Number.isFinite(raw.sealLedgerRepDay)) raw.sealLedgerRepDay = 0;
        if (!raw.nextScarBladePenalty || typeof raw.nextScarBladePenalty !== 'object') raw.nextScarBladePenalty = null;
        if (raw.legacyAwarded === undefined) raw.legacyAwarded = !!raw.finished;
        if (!Number.isFinite(raw.legacyEarnedThisRun)) raw.legacyEarnedThisRun = 0;
        raw.furnaceType = (typeof raw.furnaceType === 'string' && FURNACE_TYPE_IDS.has(raw.furnaceType)) ? raw.furnaceType : 'standard';
        raw.examRank = clampExamRank(raw.examRank, EXAM_RANK_MAX);
        if (raw.finalRequireCraft === undefined) {
          raw.finalRequireCraft = raw.examRank >= 5 && raw.furnaceType === 'artificer';
        } else {
          raw.finalRequireCraft = Boolean(raw.finalRequireCraft);
        }
        if (raw.examRank >= 5 && !raw.finalRequireCraft) {
          raw.finalRequiredNature = (raw.finalRequiredNature === 'warm' || raw.finalRequiredNature === 'cool')
            ? raw.finalRequiredNature
            : 'warm';
        } else {
          raw.finalRequiredNature = null;
        }
        if (raw.newlyUnlockedRank === undefined) raw.newlyUnlockedRank = null;
        if (!Array.isArray(raw.newlyUnlockedFurnaces)) raw.newlyUnlockedFurnaces = [];
        if (raw.finishWithCraft === undefined) raw.finishWithCraft = false;
        const legacyTopRitual = Number.isFinite(raw.ritualCharge) ? Math.min(getRitualChargeMax(raw), Math.max(0, Math.floor(raw.ritualCharge))) : 0;
        if (raw.furnace && typeof raw.furnace === 'object') {
          if (raw.furnace.quenched === undefined) raw.furnace.quenched = false;
          if (raw.furnace.scorchedEdge === undefined) raw.furnace.scorchedEdge = false;
          if (!Number.isFinite(raw.furnace.ritualCharge)) raw.furnace.ritualCharge = legacyTopRitual;
          if (raw.furnace.yinYangFlipped === undefined) raw.furnace.yinYangFlipped = false;
          if (!Number.isFinite(raw.furnace.frostCoreStreak)) raw.furnace.frostCoreStreak = 0;
          if (!Number.isFinite(raw.furnace.frostCoreCount)) raw.furnace.frostCoreCount = 0;
          if (raw.furnace.sparkShield === undefined) raw.furnace.sparkShield = false;
          if (!Number.isFinite(raw.furnace.spiritMoldStacks)) raw.furnace.spiritMoldStacks = 0;
          if (!Number.isFinite(raw.furnace.scarBladePenaltyLayers)) raw.furnace.scarBladePenaltyLayers = 0;
          if (!Number.isFinite(raw.furnace.scarBladePenaltySteps)) raw.furnace.scarBladePenaltySteps = 0;
          if (!Number.isFinite(raw.furnace.winStreak)) raw.furnace.winStreak = 0;
          if (raw.furnace.highRiskSurvived === undefined) raw.furnace.highRiskSurvived = false;
          if (!Number.isFinite(raw.furnace.rushCount)) raw.furnace.rushCount = 0;
        }
        delete raw.ritualCharge;
        for (const p of raw.rack) {
          if (p && typeof p === 'object' && !Number.isFinite(p.ritualCharge)) p.ritualCharge = 0;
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
        const rawEq = Array.isArray(raw.equipped) ? raw.equipped : [];
        const rawCounter = Array.isArray(raw.counterTools) ? raw.counterTools : [];
        const rawRes = Array.isArray(raw.reserve) ? raw.reserve : [];
        const migratedCounter = rawCounter.filter(id => id && isCounterTool(id));
        const keptEq = [];
        const overflowCounter = [];
        for (const id of rawEq) {
          if (!id) continue;
          if (isCounterTool(id)) {
            if (!migratedCounter.includes(id)) {
              if (migratedCounter.length < getCounterToolSlots(raw)) migratedCounter.push(id);
              else overflowCounter.push(id);
            }
          } else if (!keptEq.includes(id)) {
            keptEq.push(id);
          }
        }
        raw.equipped = keptEq;
        raw.counterTools = migratedCounter.slice(0, getCounterToolSlots(raw));
        const activeToolSet = new Set([...raw.equipped, ...raw.counterTools]);
        raw.reserve = [...overflowCounter, ...rawRes]
          .filter((id, idx, arr) => id && !activeToolSet.has(id) && arr.indexOf(id) === idx)
          .slice(0, RESERVE_SLOTS);
        raw.discoveredTools = Array.isArray(raw.discoveredTools)
          ? [...new Set([...raw.discoveredTools, ...raw.equipped, ...raw.counterTools, ...raw.reserve])]
          : [...new Set([...raw.equipped, ...raw.counterTools, ...raw.reserve])];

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
        if (!Number.isFinite(raw.stats.totalRevenue)) {
          raw.stats.totalRevenue = 0;
        }
        for (const k of ['marketMatchedSales', 'natureMatchedSales', 'damageCount', 'scarredSales', 'explosionOrBlocked', 'warmSold', 'coolSold', 'shopToolsBought', 'overnightSales']) {
          if (!Number.isFinite(raw.stats[k])) raw.stats[k] = 0;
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
        raw.tomorrowMarket = raw.day < 21
          ? (MARKETS.find(market => market.id === raw.tomorrowMarket?.id) || createDailyMarket(raw.day + 1, false))
          : null;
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

  function getCounterTools() {
    if (!state) return [];
    if (!Array.isArray(state.counterTools)) state.counterTools = [];
    return state.counterTools;
  }

  function hasTool(id) {
    return state.equipped.includes(id) || getCounterTools().includes(id);
  }

  function getReserveTools() {
    if (!state) return [];
    if (!Array.isArray(state.reserve)) state.reserve = [];
    return state.reserve;
  }

  function ownsTool(id) {
    return state.equipped.includes(id) || getCounterTools().includes(id) || getReserveTools().includes(id);
  }

  function toolRoleLabel(tid) {
    if (tid === 'material_scale') return '前堂 · 购料';
    if (tid === 'guest_ledger' || tid === 'vip_token') return '前堂 · 招客';
    if (SALE_TOOL_IDS.has(tid) || isCounterTool(tid)) return '前堂 · 售丹';
    const school = SCHOOL_LABELS[TOOL_SCHOOL_MAP[tid]] || '通用';
    return `炉前 · ${school}`;
  }

  function countOwnedSameSchool(tid) {
    const school = TOOL_SCHOOL_MAP[tid];
    if (!school || school === 'shared') return 0;
    const allOwned = [...(state.equipped || []), ...getCounterTools(), ...getReserveTools()];
    return allOwned.filter(id => id !== tid && TOOL_SCHOOL_MAP[id] === school).length;
  }

  function withSimulatedEquipped(nextEquipped, fn) {
    const prev = state.equipped;
    state.equipped = nextEquipped;
    try {
      return fn();
    } finally {
      state.equipped = prev;
    }
  }

  function withSimulatedCounterTools(nextCounter, fn) {
    const prev = state.counterTools;
    state.counterTools = nextCounter;
    try {
      return fn();
    } finally {
      state.counterTools = prev;
    }
  }

  function isEquippedToolExpiredOnFurnace(tid, pill) {
    if (!pill || pill.ended) return false;
    const used = pill.toolUses || {};
    if (tid === 'seal' && (used.seal || 0) >= 2) return '免爆次数已用尽 · 换下无损失';
    if (tid === 'phoenix' && (used.phoenix || 0) >= 2) return '返生次数已用尽 · 换下无损失';
    if (tid === 'guard_casket' && (used.guard_casket || 0) >= 2) return '保底次数已用尽 · 换下无损失';
    return '';
  }

  function simulateFurnaceSwapImpact(equippedIdx, reserveToolId) {
    const outId = state.equipped[equippedIdx];
    const pill = state.furnace;
    if (!outId || !reserveToolId) return { tone: 'neutral', text: '无即时数值变化', recommended: false };
    if (isCounterTool(reserveToolId)) return { tone: 'warn', text: '前堂器械请安放至前堂槽', recommended: false };
    if (!pill || pill.ended) {
      return { tone: 'neutral', text: '未开炉 · 可随时调整', recommended: false };
    }
    const expiredNote = isEquippedToolExpiredOnFurnace(outId, pill);
    const curProbs = computeProbs(pill);
    const nextEquipped = state.equipped.slice();
    nextEquipped[equippedIdx] = reserveToolId;
    const nextProbs = withSimulatedEquipped(nextEquipped, () => computeProbs(pill));

    const curProt = curProbs?.protection?.source || '';
    const nextProt = nextProbs?.protection?.source || '';
    if (curProt && !nextProt) {
      const protName = curProt === 'seal' ? '镇炉印免爆' : '返生鼎符保命';
      return { tone: 'warn', text: `将失去${protName}保护`, recommended: false };
    }
    if (!curProt && nextProt) {
      const protName = nextProt === 'seal' ? '镇炉印免爆' : '返生鼎符保命';
      return { tone: 'good', text: `将获得${protName}保护`, recommended: true };
    }

    const curRaw = Math.round(((curProbs?.risk?.explode ?? curProbs?.out?.explode ?? 0) * 100));
    const nextRaw = Math.round(((nextProbs?.risk?.explode ?? nextProbs?.out?.explode ?? 0) * 100));
    const delta = nextRaw - curRaw;
    if (delta <= -2) {
      return { tone: 'good', text: `炸炉率 ${curRaw}% → ${nextRaw}% (${delta}%)`, recommended: true };
    }
    if (delta >= 2) {
      return { tone: 'warn', text: `炸炉率 ${curRaw}% → ${nextRaw}% (+${delta}%)`, recommended: false };
    }
    if (expiredNote) {
      return { tone: 'good', text: expiredNote, recommended: true };
    }
    return { tone: 'neutral', text: `炸炉率维持 ${nextRaw}%`, recommended: false };
  }

  function simulateCounterSwapImpact(counterIdx, reserveToolId, pill, guest) {
    const counter = getCounterTools();
    const outId = counter[counterIdx];
    if (!outId || !reserveToolId) return { tone: 'neutral', text: '无即时报价变化', recommended: false };
    const nextCounter = counter.slice();
    nextCounter[counterIdx] = reserveToolId;
    if (pill && guest && guest.kind !== 'treasure' && guest.kind !== 'final' && guest.kind !== 'notice' && matchCustomerForPill(guest, pill)) {
      const curQuote = pillMarketQuote(pill, guest);
      const nextQuote = withSimulatedCounterTools(nextCounter, () => pillMarketQuote(pill, guest));
      const diff = nextQuote - curQuote;
      if (diff > 0) {
        return { tone: 'good', text: `报价 ${curQuote} → ${nextQuote} 文 (+${diff})`, recommended: true };
      }
      if (diff < 0) {
        return { tone: 'warn', text: `报价 ${curQuote} → ${nextQuote} 文 (${diff})`, recommended: false };
      }
      return { tone: 'neutral', text: `本次报价维持 ${nextQuote} 文`, recommended: false };
    }
    return { tone: 'neutral', text: '选中丹药后可预览具体差额', recommended: false };
  }

  function swapEquippedWithReserve(equippedIdx, reserveIdx) {
    const reserve = getReserveTools();
    if (!state || state.finished) return false;
    if (equippedIdx < 0 || equippedIdx >= state.equipped.length) return false;
    if (reserveIdx < 0 || reserveIdx >= reserve.length) return false;
    const outId = state.equipped[equippedIdx];
    const inId = reserve[reserveIdx];
    if (isCounterTool(inId)) {
      playTone('ui_deny');
      showToast('前堂器械请在前堂槽位更换');
      return false;
    }
    state.equipped[equippedIdx] = inId;
    reserve[reserveIdx] = outId;
    selectedToolId = null;
    counterSwapToolId = null;
    dragToolState = null;
    const inDef = TOOL_DEFS.find(t => t.id === inId);
    const outDef = TOOL_DEFS.find(t => t.id === outId);
    playTone('equip_tool');
    showToast(`已换阵：${inDef?.name || inId} 驻炉，${outDef?.name || outId} 入备匣`);
    saveState();
    render();
    return true;
  }

  function swapCounterWithReserve(counterIdx, reserveIdx) {
    const counter = getCounterTools();
    const reserve = getReserveTools();
    if (!state || state.finished) return false;
    if (counterIdx < 0 || counterIdx >= counter.length) return false;
    if (reserveIdx < 0 || reserveIdx >= reserve.length) return false;
    const outId = counter[counterIdx];
    const inId = reserve[reserveIdx];
    if (!isCounterTool(inId)) {
      playTone('ui_deny');
      showToast('炼丹法器请安驻炉前槽位');
      return false;
    }
    counter[counterIdx] = inId;
    reserve[reserveIdx] = outId;
    selectedToolId = null;
    counterSwapToolId = null;
    dragToolState = null;
    const inDef = TOOL_DEFS.find(t => t.id === inId);
    const outDef = TOOL_DEFS.find(t => t.id === outId);
    playTone('equip_tool');
    showToast(`前堂已换：${inDef?.name || inId} 安放前堂，${outDef?.name || outId} 入备匣`);
    saveState();
    render();
    return true;
  }

  function equipFromReserve(reserveIdx) {
    const reserve = getReserveTools();
    if (!state || state.finished) return false;
    if (reserveIdx < 0 || reserveIdx >= reserve.length) return false;
    const tid = reserve[reserveIdx];
    if (isCounterTool(tid)) {
      const counter = getCounterTools();
      if (counter.length >= getCounterToolSlots(state)) return false;
      reserve.splice(reserveIdx, 1);
      counter.push(tid);
      selectedToolId = null;
      counterSwapToolId = null;
      dragToolState = null;
      const def = TOOL_DEFS.find(t => t.id === tid);
      playTone('equip_tool');
      showToast(`已安放前堂器械：${def?.name || tid}`);
      saveState();
      render();
      return true;
    }
    const slotCount = Math.max(2, Math.min(6, state.slots || 3));
    if (state.equipped.length >= slotCount) return false;
    reserve.splice(reserveIdx, 1);
    state.equipped.push(tid);
    selectedToolId = null;
    counterSwapToolId = null;
    dragToolState = null;
    const def = TOOL_DEFS.find(t => t.id === tid);
    playTone('equip_tool');
    showToast(`已安驻法器：${def?.name || tid}`);
    saveState();
    render();
    return true;
  }

  function storeToReserve(equippedIdx) {
    const reserve = getReserveTools();
    if (!state || state.finished) return false;
    if (equippedIdx < 0 || equippedIdx >= state.equipped.length) return false;
    if (reserve.length >= RESERVE_SLOTS) {
      playTone('ui_deny');
      showToast(`备匣已满（${RESERVE_SLOTS}/${RESERVE_SLOTS}），请直接与备匣法器互换`);
      return false;
    }
    const [tid] = state.equipped.splice(equippedIdx, 1);
    reserve.push(tid);
    selectedToolId = null;
    counterSwapToolId = null;
    dragToolState = null;
    const def = TOOL_DEFS.find(t => t.id === tid);
    playTone('paper');
    showToast(`已收进备匣：${def?.name || tid}（备匣内不生效）`);
    saveState();
    render();
    return true;
  }

  function storeCounterToReserve(counterIdx) {
    const counter = getCounterTools();
    const reserve = getReserveTools();
    if (!state || state.finished) return false;
    if (counterIdx < 0 || counterIdx >= counter.length) return false;
    if (reserve.length >= RESERVE_SLOTS) {
      playTone('ui_deny');
      showToast(`备匣已满（${RESERVE_SLOTS}/${RESERVE_SLOTS}），请直接与备匣法器互换`);
      return false;
    }
    const [tid] = counter.splice(counterIdx, 1);
    reserve.push(tid);
    selectedToolId = null;
    counterSwapToolId = null;
    dragToolState = null;
    const def = TOOL_DEFS.find(t => t.id === tid);
    playTone('paper');
    showToast(`已收进备匣：${def?.name || tid}（备匣内不生效）`);
    saveState();
    render();
    return true;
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
    if (primer.isCraft) {
      const baseCraftCost = Math.round(primer.baseCost * (state.upgrades.channel >= 3 ? 0.8 : 1) * scaleDisc);
      return Math.max(1, state.furnaceType === 'artificer' ? Math.round(baseCraftCost * 0.7) : baseCraftCost);
    }
    const repDisc = repTierInfo(state.rep).primerDisc;
    const chDisc = state.upgrades.channel >= 3 ? 0.8 : 1;
    const base = Math.round(primer.baseCost * repDisc * chDisc * scaleDisc);
    let cost = tier === 'heavy' ? Math.round(base * 4.2) : base;
    if (tier === 'heavy') {
      const rank = clampExamRank(state.examRank || 0);
      const extraHeavy = rank >= 2
        ? Math.max(0, state.heavyStartsToday || 0)
        : Math.max(0, (state.heavyStartsToday || 0) - 1);
      const surchargeRate = rank >= 2 ? 0.40 : 0.30;
      if (extraHeavy > 0) cost = Math.round(cost * (1 + surchargeRate * extraHeavy));
    }
    const discount = tier === 'heavy' ? state.heavyDiscount : state.regularDiscount;
    return Math.max(1, cost - (discount || 0));
  }

  function pillPotency(pill) {
    if (!pill) return 0;
    if (Number.isFinite(pill.grossValue)) return pill.grossValue;
    return Math.round((pill.value || 0) + (pill.yuanBonus || 0));
  }

  function getFinalRequirements(st = state) {
    const targetState = (st && typeof st === 'object') ? st : state;
    const rank = clampExamRank(targetState?.examRank || 0);
    let minTurn = FINAL_TURN_REQ;
    let minPotency = FINAL_POTENCY_REQ;
    let cleanOrPotency = null;
    if (rank >= 8) {
      minTurn = 75;
      minPotency = 320000;
      cleanOrPotency = 350000;
    } else if (rank >= 7) {
      minTurn = 72;
      minPotency = 280000;
    } else if (rank >= 3) {
      minTurn = 68;
      minPotency = 225000;
    }
    const requireCraft = rank >= 5 && targetState?.furnaceType === 'artificer';
    const requiredNature = (rank >= 5 && !requireCraft) ? (targetState?.finalRequiredNature || 'warm') : null;
    return { minTurn, minPotency, requiredNature, requireCraft, cleanOrPotency };
  }

  function isFinalQualified(pill, st = state) {
    if (!pill) return false;
    const targetState = (st && typeof st === 'object') ? st : state;
    const req = getFinalRequirements(targetState);
    if (req.requireCraft && !pill.craftKind) return false;
    if (req.requiredNature && pill.nature !== req.requiredNature) return false;
    if (req.cleanOrPotency && (pill.scars || 0) > 0) {
      return pillPotency(pill) >= req.cleanOrPotency;
    }
    return (pill.turn || 1) >= req.minTurn || pillPotency(pill) >= req.minPotency;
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
    if (hasTool('hearth_pin')) explode *= pill.refineCount < 5 ? 0.60 : 0.85;
    if (hasTool('pulse_ring')) explode *= pill.turn < 20 ? 0.60 : 0.84;
    if (hasTool('quiet_lamp') && (pill.safeStreak >= 2 || pill.turn >= 3 && pill.turn % 3 === 0)) explode *= 0.68;
    if (hasTool('forge_hammer') && pill.craftKind) explode *= 0.78;
    if (hasTool('slow_plate')) explode *= 0.74;
    if (hasTool('pressure_plate')) explode *= 1.02;
    if (hasTool('red_nail') && pill.turn >= 6) explode *= 1.02;
    if (hasTool('fissure_cone') && pill.turn >= 9) explode *= 1.00;
    if (hasTool('scorch_seal') && (pill.scars || 0) > 0) explode *= Math.max(0.1, 1 - 0.09 * Math.min(4, pill.scars));
    if (hasTool('talisman_bell') && (pill.ritualCharge || 0) > 0) explode *= Math.max(0.1, 1 - 0.02 * Math.min(getRitualChargeMax(state), pill.ritualCharge || 0));
    if (state.furnaceType === 'fierce') explode *= 1.25;
    if (state.furnaceType === 'talisman' && !(pill.ritualSafe > 0)) explode *= 1.12;
    if (clampExamRank(state.examRank || 0) >= 4 && (pill.turn || 1) >= 25) explode *= 1.10;
    if (pill.sparkShield) explode *= 0.50;
    if ((pill.scarBladePenaltySteps || 0) > 0 && (pill.scarBladePenaltyLayers || 0) > 0) {
      explode *= 1 + 0.02 * Math.min(4, pill.scarBladePenaltyLayers);
    }
    if ((pill.pouchStacks || 0) > 0) explode *= Math.pow(0.91, pill.pouchStacks);
    if ((pill.contractStacks || 0) > 0) explode *= Math.pow(0.93, pill.contractStacks);
    if (hasTool('repair') && pill.repairSteps > 0) explode *= 0.55;
    if (pill.turn >= 30) {
      const guardLv = getMetaLevel('high_turn_guard');
      if (guardLv > 0) explode -= 0.02 * guardLv;
    }
    explode = Math.max(0, Math.min(0.85, explode));

    let successW = 49 + (hasTool('stone') ? 16 : 0) + (pill.marketTagActive ? 6 : 0) + (hasTool('broken_link') && pill.brokenLinkBoost ? 10 : 0);
    let bigW = 8.2 + (hasTool('lucky') ? 14 : 0) + (pill.marketTagActive ? 6 : 0) + (hasTool('forge_hammer') && pill.craftKind ? 12 : 0);
    if (state.furnaceType === 'artificer' && pill.craftKind) bigW *= 1.25;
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

  function calcBaseValue(turn, quality, factor = 1, tier = 'regular', proto = 'steady', refineCount = 0, skipMeta = false) {
    const t = turn - 1;
    const heavyMult = 1 + (HEAVY_POTENCY_MULT - 1) * Math.min(1, Math.max(0, refineCount) / 6);
    const tierMult = tier === 'free_grass' ? 0.62 : tier === 'heavy' ? heavyMult : 1.0;
    const protoMult = proto === 'fierce' && turn > 1 ? 1.12 : 1.0;
    const metaMult = skipMeta ? 1.0 : (1 + 0.05 * getMetaLevel('base_potency'));
    return Math.round((24 + 9 * t + 2.4 * t * t + 0.09 * t * t * t) * (1 + quality * 0.08) * factor * tierMult * protoMult * metaMult);
  }

  function pillMarketQuote(pill, customer = null) {
    if (!pill) return 0;
    const gross = pillPotency(pill);
    const effectiveGross = gross;
    const marketMatched = state.market?.match?.(pill);
    const ordinarySale = customer && customer.kind !== 'treasure' && customer.kind !== 'final' && customer.kind !== 'notice';
    let toolBonus = 0;
    if (ordinarySale && hasTool('market_tag')) toolBonus += 0.12;
    if (ordinarySale && hasTool('craft_mold') && pill.craftKind) toolBonus += 0.20;
    if (ordinarySale && hasTool('ember_tray') && (pill.scars || 0) > 0) toolBonus += 0.15;

    const scarBonus = pill.proto === 'crack' && (pill.scars || 0) > 0 ? 0.12 * pill.scars : 0;
    const rawMarketBonus = marketMatched ? (state.market?.bonus || 0) * (state.furnaceType === 'merchant' ? 1.5 : 1) : 0;
    let marketBonus = (ordinarySale && hasTool('market_bell'))
      ? (marketMatched ? rawMarketBonus * 2 : 0.05)
      : rawMarketBonus;
    const examRank = clampExamRank(state.examRank || 0);
    if (ordinarySale && examRank >= 6 && marketMatched) {
      marketBonus += 0.10;
    }
    const custBonus = customer ? (customer.bonusRate ?? Math.max(0, (customer.bonusMult || 1) - 1)) : (pill.rackBidBonus || 0);
    const addBonus = toolBonus + scarBonus + marketBonus + custBonus;
    const baseRepMult = repTierInfo(state.rep).mult;
    const repMult = hasTool('gold_plaque') ? (1 + (baseRepMult - 1) * 1.5) : baseRepMult;

    let total = Math.round(effectiveGross * (1 + addBonus) * repMult);
    if (state.furnaceType === 'artificer' && !pill.craftKind) {
      total = Math.round(total * 0.90);
    }
    if (ordinarySale && examRank >= 6 && !marketMatched && customer.kind !== 'milestone') {
      total = Math.round(total * 0.90);
    }
    if (ordinarySale) {
      if (customer.kind === 'milestone' && customer.traitRule && traitMatches(customer.traitRule, pill)) {
        total += customer.traitBonus || 24;
      }
      if (hasTool('medicine_seal') && effectiveGross > customer.minValue) {
        total += Math.round((effectiveGross - customer.minValue) * 0.18);
      }
      if (hasTool('ash_contract') && (pill.riskPeak || 0) >= 0.45 && effectiveGross > customer.minValue) {
        total += Math.round((effectiveGross - customer.minValue) * 0.15);
      }
      let totalBonus = 0;
      if (hasTool('cooling_tag')) totalBonus += 0.10;
      if (hasTool('client_contract') && customer.nature && customer.nature === pill.nature) totalBonus += 0.12;
      if (pill.scented && pill.collectedDay < state.day && state.scentSaleDay !== state.day) totalBonus += 0.25;
      if (hasTool('cellar_jar') && Number.isFinite(pill.collectedDay) && pill.collectedDay < state.day) {
        const agedDays = Math.min(3, Math.max(0, state.day - pill.collectedDay));
        totalBonus += 0.08 * agedDays;
      }
      if (pill.kilnHeartForged) totalBonus += 0.25;
      if (hasTool('broker_scale') && marketMatched && Number.isFinite(pill.collectedDay) && pill.collectedDay < state.day) {
        totalBonus += 0.16;
      }
      const hasRackReserve = Array.isArray(state.rack) && (state.rack.includes(pill) ? state.rack.length >= 2 : state.rack.length >= 1);
      if (hasTool('abacus_jade') && hasRackReserve) totalBonus += 0.14;
      if (hasTool('seal_ledger') && (pill.turn || 1) >= 18 && Number.isFinite(pill.collectedDay) && pill.collectedDay < state.day) {
        const displayDays = Math.min(3, Math.max(0, state.day - pill.collectedDay));
        totalBonus += 0.10 * displayDays;
      }
      total = Math.round(total * (1 + totalBonus));
      if (customer.fixedMinPayout && total < customer.fixedMinPayout) {
        total = customer.fixedMinPayout;
      }
    }
    return Math.max(1, total);
  }

  const SALE_TOOL_IDS = new Set([
    'cooling_tag', 'market_tag', 'medicine_seal', 'ember_tray', 'ash_contract',
    'consign_plate', 'craft_mold', 'client_contract', 'material_pouch', 'stock_talisman',
    'market_bell', 'gold_plaque', 'cellar_jar', 'broker_scale', 'abacus_jade',
    'vip_token', 'seal_ledger'
  ]);

  function getSaleBonusToolNames(pill, customer = null) {
    if (!pill || !customer) return [];
    const ordinarySale = customer.kind !== 'treasure' && customer.kind !== 'final' && customer.kind !== 'notice';
    if (!ordinarySale) return [];
    const effectiveGross = pillPotency(pill);
    const names = [];
    if (hasTool('cooling_tag')) names.push('收火签');
    if (hasTool('market_tag')) names.push('市价签');
    if (hasTool('craft_mold') && pill.craftKind) names.push('丹器模');
    if (hasTool('ember_tray') && (pill.scars || 0) > 0) names.push('余火盘');
    if (hasTool('medicine_seal') && effectiveGross > customer.minValue) names.push('药商印');
    if (hasTool('ash_contract') && (pill.riskPeak || 0) >= 0.45 && effectiveGross > customer.minValue) names.push('灰烬契');
    if (hasTool('client_contract') && customer.nature && customer.nature === pill.nature) names.push('客契册');
    if (pill.scented && pill.collectedDay < state.day && state.scentSaleDay !== state.day) names.push('藏香牌');
    if (hasTool('cellar_jar') && Number.isFinite(pill.collectedDay) && pill.collectedDay < state.day) names.push('陈香坛');
    if (hasTool('market_bell')) names.push('风向铃');
    if (hasTool('gold_plaque') && (repTierInfo(state.rep).mult > 1 || ((pill.turn || 1) >= 18 && state.goldPlaqueRepDay !== state.day))) names.push('金字匾');
    if (hasTool('material_pouch')) names.push('余料囊');
    if (hasTool('stock_talisman')) names.push('进货符');
    if (pill.kilnHeartForged) names.push('镇器心');
    if (hasTool('broker_scale') && state.market?.match?.(pill) && Number.isFinite(pill.collectedDay) && pill.collectedDay < state.day) names.push('倒爷秤');
    const hasRackReserve = Array.isArray(state.rack) && (state.rack.includes(pill) ? state.rack.length >= 2 : state.rack.length >= 1);
    if (hasTool('abacus_jade') && hasRackReserve) names.push('玉算盘');
    if (hasTool('seal_ledger') && (pill.turn || 1) >= 18 && Number.isFinite(pill.collectedDay) && pill.collectedDay < state.day) names.push('镇店账');
    if (hasTool('vip_token') && state.vipTokenRepDay !== state.day && (((customer.nature === 'warm' || customer.nature === 'cool') && pill.nature === customer.nature) || Boolean(customer.isCraftBuyer && pill.craftKind))) names.push('贵宾帖');
    return names;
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
    }
    if (tier === 'free_grass' && state.freeGrassUsedDay === state.day) {
      playTone('ui_deny');
      showToast('今日免费粗草已用完，请买主引或赊账');
      return false;
    }

    let cost = effectivePrimerPrice(primer, tier);
    let creditUsed = false;
    if (useCredit) {
      if ((state.creditUsesToday || 0) >= 2) {
        playTone('ui_deny');
        showToast('今日赊账已达上限（2 次）');
        return false;
      }
      state.creditUsesToday = (state.creditUsesToday || 0) + 1;
      state.debtCoins += 50;
      cost = 0;
      creditUsed = true;
    } else {
      if (state.coins < cost) {
        playTone('ui_deny');
        if (!state.tutorial.seenBrokeTip) {
          state.tutorial.seenBrokeTip = true;
          showToast('铜钱不足！可用每日免费粗草或赊药材（记账 50 文）');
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
    const metaPotMult = 1 + 0.05 * getMetaLevel('base_potency');
    const startVal = startTurn > 1
      ? calcBaseValue(startTurn, startQuality, startFactor, tier, primer.proto, 0)
      : Math.round((tier === 'free_grass' ? 14 : 24 * primerPotencyMult) * talismanMult * metaPotMult);
    if (state.runMetrics) {
      state.runMetrics.furnaceStarts = (state.runMetrics.furnaceStarts || 0) + 1;
      const surchargeThreshold = clampExamRank(state.examRank || 0) >= 2 ? 1 : 2;
      if (tier === 'heavy' && (state.heavyStartsToday || 0) >= surchargeThreshold) {
        state.runMetrics.heavySurchargeCount = (state.runMetrics.heavySurchargeCount || 0) + 1;
      }
    }
    if (tier === 'heavy') state.heavyStartsToday = (state.heavyStartsToday || 0) + 1;
    const safeBuf = state.nextRiskBuffer || 0;
    state.nextRiskBuffer = 0;
    const scarPenalty = state.nextScarBladePenalty;
    state.nextScarBladePenalty = null;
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
      winStreak: 0,
      highRiskSurvived: false,
      rushCount: 0,
      yinYangFlipped: false,
      frostCoreStreak: 0,
      frostCoreCount: 0,
      sparkShield: false,
      spiritMoldStacks: 0,
      scarBladePenaltyLayers: scarPenalty?.layers || 0,
      scarBladePenaltySteps: scarPenalty?.steps || 0,
      ritualCharge: 0,
      ritualSafe: 0,
      stillDamp: false,
      pendingReverseFire: false,
      brokenLinkBoost: false,
      emberScaleStacks: 0,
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
    if ((state.stats?.attempts || 0) >= 10) unlockMetaTool('material_pouch');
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
      setTransientFeedback('赊得常规主引（卖丹扣还50钱）', 'good');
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
    const beforeCharge = pill.ritualCharge || 0;
    const beforeScars = pill.scars || 0;
    const beforeSeal = (pill.toolUses && pill.toolUses.seal) || 0;
    const beforePhoenix = (pill.toolUses && pill.toolUses.phoenix) || 0;
    const wasFinal = isFinalQualified(pill);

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
          (beforeCharge < getRitualChargeMax(state) && canUseRitual()) ||
          Math.floor((after.turn || 1) / 9) > Math.floor(beforeTurn / 9) ||
          (!wasFinal && isFinalQualified(after)) ||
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
    const preStepTurn = pill.turn || 1;
    const inRitualRush = !(pill.safeBuffer > 0) && (pill.ritualSafe || 0) > 0;
    const isLastRushStep = !(pill.safeBuffer > 0) && (pill.ritualSafe || 0) === 1;
    const wager = hasTool('ignite_pearl') && !safeRun &&
      canUseRitual() && pill.turn >= 9 && rawExplode >= 0.3;
    if (wager) {
      pill.toolUses.ignite = (pill.toolUses.ignite || 0) + 1;
      pill.ritualCharge = 0;
    }
    const repairActive = !safeRun && rawExplode > 0 && hasTool('repair') && pill.repairSteps > 0;
    if (repairActive) pill.repairSteps--;
    pill.riskPeak = Math.max(pill.riskPeak || 0, rawExplode);
    pill.refineCount++;
    const preYuanNode = pill.yuanNode || 0;
    const prePotency = pillPotency(pill);
    const preCharge = pill.ritualCharge || 0;
    const preTriggersLen = (pill.triggers || []).length;
    const preWasFinal = isFinalQualified(pill);
    const activeCustsBefore = state.customers.filter(c => !c.fulfilled && !c.breached);
    const preHadMatched = activeCustsBefore.some(c => matchCustomerForPill(c, pill));
    let stepTurnGain = 0;
    let stepNodeGain = 0;

    const fired = [];
    if (hasTool('ward')) fired.push('ward');
    if (hasTool('hearth_pin')) fired.push('hearth_pin');
    if (hasTool('pulse_ring')) fired.push('pulse_ring');
    if (!safeRun && hasTool('quiet_lamp') && (pill.safeStreak >= 2 || pill.turn >= 3 && pill.turn % 3 === 0)) fired.push('quiet_lamp');
    if (hasTool('forge_hammer') && pill.craftKind) fired.push('forge_hammer');
    if (!safeRun && hasTool('slow_plate')) fired.push('slow_plate');
    if (!safeRun && hasTool('scorch_seal') && (pill.scars || 0) > 0) fired.push('scorch_seal');
    if (!safeRun && hasTool('talisman_bell') && (pill.ritualCharge || 0) > 0) fired.push('talisman_bell');
    if (!safeRun && rawExplode > 0 && (pill.scarBladePenaltySteps || 0) > 0 && (pill.scarBladePenaltyLayers || 0) > 0) {
      pill.scarBladePenaltySteps--;
      if (pill.scarBladePenaltySteps <= 0) pill.scarBladePenaltyLayers = 0;
      fired.push('scar_blade');
    }
    if (repairActive) fired.push('repair');

    let ritualJustFilled = false;
    const ritualMax = getRitualChargeMax(state);
    if (!safeRun && !wager && pill.tier !== 'free_grass' && (pill.ritualCharge || 0) < ritualMax) {
      pill.ritualCharge = Math.min(ritualMax, (pill.ritualCharge || 0) + 1);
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

    if (outcome === 'hold' && hasTool('gamble_dice') && !safeRun && rawExplode >= 0.25) {
      outcome = Math.random() < 0.5 ? 'big' : 'damage';
      fired.push('gamble_dice');
      pill.triggers.push(outcome === 'big' ? '险运骰生效：维持转为大成' : '险运骰生效：维持转为受损');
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
    if (outcome === 'explode' || Boolean(protectedBy && ['seal', 'phoenix', 'old_talisman'].includes(protectedBy.source))) {
      state.stats.explosionOrBlocked = (state.stats.explosionOrBlocked || 0) + 1;
      if (state.stats.explosionOrBlocked >= 3) {
        unlockMetaTool('phoenix');
        unlockMetaFurnace('fierce');
      }
    }
    if (rawExplode >= 0.40 && (outcome === 'damage' || Boolean(protectedBy))) {
      pill.highRiskSurvived = true;
    }
    let juiceProtectedBy = protectedBy;
    pill.lastOutcome = outcome;
    if (protectedBy?.source === 'phoenix' && hasTool('reverse_lamp')) {
      pill.yuanPool += Math.round(preStepValue * rawExplode * 0.85);
      fired.push('reverse_lamp');
    }

    if (!safeRun && rawExplode > 0) {
      pill.stillDamp = false;
      if (pill.sparkShield) {
        pill.sparkShield = false;
        fired.push('spark_seal');
      }
    }
    let hitstop = '';
    let fissureBonusPct = 0;

    if (outcome === 'big' || outcome === 'success') {
      const isBig = outcome === 'big';
      pill.damageStreak = 0;
      pill.winStreak = (pill.winStreak || 0) + 1;
      if (!safeRun && rawExplode >= 0.50) unlockMetaTool('fissure_cone');
      if (isBig && hasTool('lucky')) fired.push('lucky');
      if (!isBig && hasTool('stone')) fired.push('stone');
      let turnGain = isBig ? 2 : 1;
      if (isBig && safeRun) turnGain += 2;
      if (isLastRushStep && hasTool('rush_anvil')) {
        turnGain += 2;
        pill.valueFactor *= 1.35;
        fired.push('rush_anvil');
        pill.triggers.push('冲锋砧生效：冲刺收尾额外 +2 转，药力提高 35%');
      }
      if (inRitualRush && hasTool('spark_seal')) {
        turnGain += 1;
        fired.push('spark_seal');
        pill.triggers.push('引灵印生效：冲刺期间额外 +1 转');
      }
      if (isBig && pill.nature === 'warm' && hasTool('blazing_core')) {
        turnGain += 1;
        const tiers = Math.floor((rawExplode * 100 + 1e-9) / 10);
        if (tiers > 0) pill.valueFactor *= (1 + 0.05 * tiers);
        fired.push('blazing_core');
        pill.triggers.push(tiers > 0 ? `炽阳核生效：额外 +1 转，药力提高 ${tiers * 5}%` : '炽阳核生效：额外 +1 转');
      }
      if (isBig && pill.craftKind && hasTool('spirit_mold')) {
        pill.spiritMoldStacks = Math.min(4, (pill.spiritMoldStacks || 0) + 1);
        fired.push('spirit_mold');
        pill.triggers.push(`灵坯匣器灵 ${pill.spiritMoldStacks}/4 层`);
      }
      if (wager) { turnGain += 7; fired.push('ignite_pearl'); }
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
      const bloodJadeActive = isBig && hasTool('blood_jade') && preStepTurn >= 18;
      if (bloodJadeActive) {
        stepTurnGain = 0;
        const beforePotency = Math.max(1, calcBaseValue(preStepTurn, qualityAtTurn(preStepTurn), pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0));
        const hypTurn = Math.min(100, preStepTurn + turnGain);
        const hypPotency = calcBaseValue(hypTurn, qualityAtTurn(hypTurn), pill.valueFactor * 1.11, pill.tier, pill.proto, pill.refineCount || 0);
        const delta = Math.max(0, hypPotency - beforePotency);
        if (delta > 0) pill.valueFactor *= (beforePotency + delta * 2.4) / beforePotency;
        pill.yuanPool += Math.round(preStepValue * 0.30);
        fired.push('blood_jade');
        pill.triggers.push('血玉釜生效：压转暴涨药力并积蓄 30% 余火');
      } else {
        pill.turn = Math.min(100, pill.turn + turnGain);
        stepTurnGain = turnGain;
        pill.quality = qualityAtTurn(pill.turn);
      }
      pill.safeStreak++;
      if (isBig) {
        if (!bloodJadeActive) pill.valueFactor *= 1.11;
        hitstop = 'is-hitstop-big';
        if (!opts.silentRender) playTone('big', { turn: pill.turn, riskExplode: rawExplode });
        triggerGuestBubble('big');
      } else {
        if (!opts.silentRender) playTone('step', { turn: pill.turn, riskExplode: rawExplode });
      }
      if (pill.proto === 'fierce') pill.valueFactor *= 1.03;
      if (hasTool('fissure_cone') && !safeRun && rawExplode > 0) {
        fissureBonusPct = Math.round(rawExplode * 100);
        pill.valueFactor *= 1 + rawExplode;
        pill.toolUses.fissure = (pill.toolUses.fissure || 0) + 1;
        fired.push('fissure_cone');
        pill.triggers.push(`裂炉锥生效：按当前炸炉率使药力提高 ${fissureBonusPct}%`);
      }
      if (hasTool('ember_scale') && (pill.emberScaleStacks || 0) > 0) {
        const stacks = Math.min(2, pill.emberScaleStacks);
        pill.valueFactor *= 1 + 0.22 * stacks;
        pill.emberScaleStacks = 0;
        fired.push('ember_scale');
        pill.triggers.push(`衡火秤释放 ${stacks} 层蓄势：药力提高 ${stacks * 22}%`);
      }
      if (pill.nature === 'cool' && hasTool('frost_core')) {
        pill.frostCoreStreak = (pill.frostCoreStreak || 0) + 1;
        if (pill.frostCoreStreak >= 2 && (pill.frostCoreCount || 0) < 5) {
          pill.frostCoreStreak = 0;
          pill.frostCoreCount = (pill.frostCoreCount || 0) + 1;
          pill.valueFactor *= 1.08;
          fired.push('frost_core');
          pill.triggers.push(`寒髓灯生效（${pill.frostCoreCount}/5）：药力提高 8%`);
        }
      }
      if (isBig && hasTool('rite_censer') && !inRitualRush && !wager && pill.tier !== 'free_grass' && (pill.ritualCharge || 0) < ritualMax) {
        pill.ritualCharge = Math.min(ritualMax, (pill.ritualCharge || 0) + 1);
        if (canUseRitual()) ritualJustFilled = true;
        fired.push('rite_censer');
      }
      if (inRitualRush && state.furnaceType === 'talisman') {
        pill.valueFactor *= 1.08;
      }
      pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
      if (inRitualRush && hasTool('rush_mirror')) {
        pill.yuanPool += Math.round(preStepValue * 0.12);
        fired.push('rush_mirror');
      }
      if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
      setTransientFeedback(
        ritualJustFilled ? `护炉符已满 ${ritualMax}/${ritualMax}，点火门开启免炸冲刺` : isBig ? `大成 · 跃升 ${pill.turn} 转` : `成功 · ${pill.turn} 转`,
        'good'
      );
    } else if (outcome === 'hold') {
      pill.safeStreak++;
      pill.damageStreak = 0;
      pill.winStreak = 0;
      if (inRitualRush && hasTool('spark_seal')) {
        pill.turn = Math.min(100, pill.turn + 1);
        stepTurnGain += 1;
        pill.quality = qualityAtTurn(pill.turn);
        pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
        if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
        fired.push('spark_seal');
        pill.triggers.push('引灵印生效：冲刺期间额外 +1 转');
      }
      if (pill.nature === 'cool' && hasTool('frost_core')) {
        pill.frostCoreStreak = (pill.frostCoreStreak || 0) + 1;
        if (pill.frostCoreStreak >= 2 && (pill.frostCoreCount || 0) < 5) {
          pill.frostCoreStreak = 0;
          pill.frostCoreCount = (pill.frostCoreCount || 0) + 1;
          pill.valueFactor *= 1.08;
          pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
          fired.push('frost_core');
          pill.triggers.push(`寒髓灯生效（${pill.frostCoreCount}/5）：药力提高 8%`);
        }
      }
      if (hasTool('ember_scale')) {
        pill.emberScaleStacks = Math.min(2, (pill.emberScaleStacks || 0) + 1);
        fired.push('ember_scale');
        pill.triggers.push(`衡火秤蓄势 ${pill.emberScaleStacks}/2 层`);
      }
      if (hasTool('rite_censer') && !inRitualRush && !wager && pill.tier !== 'free_grass' && (pill.ritualCharge || 0) < ritualMax) {
        pill.ritualCharge = Math.min(ritualMax, (pill.ritualCharge || 0) + 1);
        if (canUseRitual()) ritualJustFilled = true;
        fired.push('rite_censer');
      }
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
      setTransientFeedback(
        ritualJustFilled ? `护炉符已满 ${ritualMax}/${ritualMax}，点火门开启免炸冲刺` : protectedBy ? '返生鼎符抵挡炸炉 · 火候维持' : '火候维持',
        ritualJustFilled ? 'good' : ''
      );
    } else if (outcome === 'damage') {
      pill.safeStreak = 0;
      pill.winStreak = 0;
      pill.frostCoreStreak = 0;
      state.stats.damageCount = (state.stats.damageCount || 0) + 1;
      if (state.stats.damageCount >= 8) unlockMetaTool('reverse_fire');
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
      const retain = guardCasket ? 0.95 : crackNoDrop ? 0.92 : (state.furnaceType === 'fierce' ? 0.90 : 0.72);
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
      pill.winStreak = 0;
      pill.frostCoreStreak = 0;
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
      if (state.stats.explosions >= 2) unlockMetaTool('ash_box');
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
      if (isLastRushStep && hasTool('spark_seal')) {
        pill.sparkShield = true;
        fired.push('spark_seal');
        pill.triggers.push('引灵印赋予余温护盾：下次有险催炼炸炉率减半');
      }
      if (pill.value > pill.yuanHigh) {
        let yieldRate = rawExplode;
        if (hasTool('pressure_plate')) { yieldRate *= 1.65; fired.push('pressure_plate'); }
        if (hasTool('red_nail') && preStepValue >= 120) { yieldRate *= 1.75; fired.push('red_nail'); }
        if (hasTool('fissure_cone') && preStepValue >= 180) { yieldRate *= 1.55; fired.push('fissure_cone'); }
        if (hasTool('scorch_seal')) yieldRate *= 1 + 0.24 * Math.min(4, pill.scars);
        if (state.furnaceType === 'fierce') yieldRate *= 2;
        pill.yuanPool += pill.value * yieldRate;
        pill.yuanHigh = pill.value;
      }
      while (Math.floor(pill.turn / 9) > pill.yuanNode) {
        const preNodeYuanPool = pill.yuanPool || 0;
        if (preNodeYuanPool >= 800) unlockMetaTool('risk_ruler');
        const ruler = hasTool('risk_ruler') && pill.yuanNode >= 1 && pill.yuanPool >= 400;
        if (ruler) pill.yuanPool *= 0.75;
        let nodeGain = Math.round(pill.yuanPool);
        if (hasTool('steady_talisman')) {
          const floorGain = 30 * (pill.yuanNode + 1) * (pill.yuanNode + 1);
          if (nodeGain < floorGain) {
            nodeGain = floorGain;
            fired.push('steady_talisman');
          }
        }
        if (hasTool('nine_fold_mirror') && (pill.scars || 0) === 0) {
          nodeGain *= 2;
          fired.push('nine_fold_mirror');
          pill.triggers.push('九转镜生效：无伤跨节余火入药翻倍');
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
        if (hasTool('nine_fold_mirror') && (pill.scars || 0) > 0) {
          pill.turn = Math.min(100, pill.turn + 2);
          pill.quality = qualityAtTurn(pill.turn);
          pill.value = calcBaseValue(pill.turn, pill.quality, pill.valueFactor, pill.tier, pill.proto, pill.refineCount || 0);
          if (pill.craftKind) pill.name = Crafts.name({ craftKind: pill.craftKind, turn: pill.turn });
          pill.yuanHigh = Math.max(pill.yuanHigh, pill.value);
          fired.push('nine_fold_mirror');
          pill.triggers.push('九转镜生效：带伤跨节额外 +2 转');
        }
      }
    }

    state.lastTriggeredTools = [...new Set(fired)];
    if (!pill.ended) {
      state.stats.maxTurn = Math.max(state.stats.maxTurn || 1, pill.turn || 1);
      if ((pill.safeStreak || 0) >= 6) unlockMetaTool('ember_scale');
      if ((pill.winStreak || 0) >= 4) unlockMetaTool('broken_link');
      if (inRitualRush && preStepTurn < 27 && (pill.turn || 1) >= 27) unlockMetaTool('rush_anvil');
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
      const nowFinal = !pill.ended && isFinalQualified(pill);
      const nowMatched = !pill.ended && activeCustsBefore.some(c => matchCustomerForPill(c, pill));
      const reachedFinal = !preWasFinal && nowFinal;
      const reachedCustomer = !preHadMatched && nowMatched;
      lastFreshPinIdx = (!pill.ended && (pill.ritualCharge || 0) > preCharge) ? (pill.ritualCharge - 1) : -1;
      const showFirstRiteToast = !pill.ended && isTutorialStageAtLeast2() && preCharge === 0 && (pill.ritualCharge || 0) >= 1 && !(state.uiHints && state.uiHints.seenRiteIntro);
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
      if (showFirstRiteToast) showToast(`护炉符亮起：连催 ${ritualMax} 次满符可开免炸冲刺`);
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
          if (tid === 'fissure_cone') return fissureBonusPct > 0 ? `药力+${fissureBonusPct}%` : '+余火';
          if (tid === 'still_incense') return matchedLine && matchedLine.includes('升 1 转') ? '+1转 · 下步险减半' : '下步险减半';
          if (tid === 'reverse_fire') return matchedLine && matchedLine.includes('立刻') ? '立刻 +1转' : '额外 +2转';
          if (protectedBy && protectedBy.source === tid) return '抵挡炸炉';
          if (tid === 'pressure_plate' || tid === 'red_nail' || tid === 'crack_bowl' || tid === 'scar_ruler' || tid === 'reverse_lamp') return '+余火';
          if (tid === 'steady_talisman') return '余火保底';
          if (tid === 'risk_ruler') return '+4转';
          if (tid === 'lucky' || tid === 'stone') return '吉运';
          if (tid === 'ward' || tid === 'repair') return '稳炉';
          if (tid === 'broken_link') return '续连';
          if (tid === 'ignite_pearl') return '+7转';
          if (tid === 'rite_censer') return '护炉符+1';
          if (tid === 'rush_mirror') return '+余火';
          if (tid === 'forge_hammer') return '锻器稳火';
          if (tid === 'ember_scale') return '衡火蓄势';
          if (tid === 'talisman_bell') return '符息降险';
          if (tid === 'rush_anvil') return '+2转·药力+35%';
          if (tid === 'spark_seal') return '引灵加转/护盾';
          if (tid === 'yin_yang_fan') return '翻药性+15%';
          if (tid === 'frost_core') return '寒髓+8%';
          if (tid === 'blazing_core') return '炽阳爆发';
          if (tid === 'nine_fold_mirror') return '九转镜';
          if (tid === 'blood_jade') return '血玉压转暴涨';
          if (tid === 'gamble_dice') return '险运骰';
          if (tid === 'scar_blade') return '淬疤刀';
          if (tid === 'spirit_mold') return '器灵+1';
          if (tid === 'kiln_heart') return '镇器心';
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
    const wasFinal = isFinalQualified(pill);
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
      if (!wasFinal && state.furnace && !state.furnace.ended && isFinalQualified(state.furnace)) break;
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
    pill.ritualCharge = 0;
    state.seenRitualRush = true;
    pill.ritualSafe = (state.upgrades.furnaceSpeed >= 1 ? 7 : 5) + (hasTool('rush_mirror') ? 1 : 0);
    pill.rushCount = (pill.rushCount || 0) + 1;
    state.rushCount = (state.rushCount || 0) + 1;
    if (state.tutorial.active) state.tutorial.p3Rushed = true;
    playTone('rush_start');
    runSafeStepsBatch('rush');
    if (state.rushCount >= 3) unlockMetaTool('rush_mirror');
    if (state.rushCount >= 5) unlockMetaTool('ignite_pearl');
    return true;
  }

  function flipPillNature() {
    const pill = state.furnace;
    if (state.finished || !pill || pill.ended || !hasTool('yin_yang_fan') || pill.yinYangFlipped) return false;
    if (pill.nature !== 'warm' && pill.nature !== 'cool') return false;
    pill.nature = pill.nature === 'warm' ? 'cool' : 'warm';
    pill.yinYangFlipped = true;
    pill.valueFactor = (pill.valueFactor || 1) * 1.15;
    pill.value = Math.round((pill.value || 0) * 1.15);
    pill.yuanHigh = Math.max(pill.yuanHigh || 0, pill.value);
    pill.triggers = Array.isArray(pill.triggers) ? pill.triggers : [];
    pill.triggers.push(`阴阳扇生效：翻为${natureName(pill.nature)}，药力提高 15%`);
    state.lastTriggeredTools = ['yin_yang_fan'];
    setTransientFeedback(`阴阳扇翻为${natureName(pill.nature)} · 药力 +15%`, 'good');
    playTone('step');
    saveState();
    render();
    return true;
  }

  function activateSafeBuffer() {
    const pill = state.furnace;
    if (state.finished || !pill || pill.ended || pill.quenched || !(pill.safeBuffer > 0)) return false;
    runSafeStepsBatch('buffer');
    return true;
  }

  function finalizePillForSale(pill) {
    const collectNotes = [];
    if (hasTool('spirit_mold') && pill.craftKind && (pill.spiritMoldStacks || 0) >= 3 && !pill.spiritMoldApplied) {
      pill.valueFactor *= 1.25;
      pill.value = Math.round(pill.value * 1.25);
      pill.scars = Math.max(0, (pill.scars || 0) - 1);
      pill.spiritMoldApplied = true;
      collectNotes.push('灵坯匣 药力+25% · 免1伤痕');
    }
    if (hasTool('scar_blade') && (pill.scars || 0) > 0 && !pill.scarBladeApplied) {
      const layers = Math.min(4, pill.scars);
      const mult = 1 + 0.18 * layers;
      pill.valueFactor *= mult;
      pill.value = Math.round(pill.value * mult);
      pill.scarBladeApplied = true;
      state.nextScarBladePenalty = { layers, steps: 3 };
      collectNotes.push(`淬疤刀 药力+${layers * 18}%`);
    }
    if (hasTool('kiln_heart') && pill.craftKind && (pill.turn || 1) >= 18 && (pill.yuanPool || 0) >= 300 && !pill.kilnHeartForged) {
      const gain = Math.min(12000, Math.round(pill.yuanPool * 1.2));
      pill.value += gain;
      pill.yuanPool = 0;
      pill.kilnHeartForged = true;
      collectNotes.push(`镇器心 +${gain}药力 · 售价+25%`);
    }
    if (hasTool('breath_pearl') && pill.yuanPool > 0) {
      const gain = Math.min(600, Math.max(10, Math.round(pill.yuanPool * 0.4)));
      pill.value += gain;
      pill.yuanPool = 0;
      collectNotes.push(`纳息珠 +${gain}药力`);
    }
    if (hasTool('pattern_tray') && pill.scars > 0 && !pill.patternTrayGranted) {
      state.nextRiskBuffer = 3;
      pill.patternTrayGranted = true;
      collectNotes.push('回纹托 · 下炉3步免炸');
    }
    pill.ritualCharge = Math.min(getRitualChargeMax(state), Math.max(0, pill.ritualCharge || 0));
    pill.ended = true;
    pill.endReason = 'collected';
    pill.grossValue = Math.round(pill.value + (pill.yuanBonus || 0));
    pill.collectedDay = state.day;
    pill.scented = hasTool('consign_plate');
    if (pill.scented) collectNotes.push('藏香牌留香');
    pill.rackBidMult = 1;
    return collectNotes;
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
    const preCollectScars = pill.scars || 0;
    const fromEl = typeof document !== 'undefined' ? document.getElementById('fsPillAnchor') : null;
    const fromRect = fromEl && typeof fromEl.getBoundingClientRect === 'function' ? fromEl.getBoundingClientRect() : null;
    cancelPendingRefine();
    stopHoldRefine();
    resetJuiceEffects();
    lastRefineAppreciationMs = 0;
    const collectNotes = finalizePillForSale(pill);
    if (preCollectScars >= 3) unlockMetaTool('scorch_seal');
    if (pill.highRiskSurvived) unlockMetaTool('reverse_lamp');
    if (preCollectScars > 0 && (pill.turn || 1) >= 27) unlockMetaTool('scar_blade');
    if ((pill.rushCount || 0) >= 2) unlockMetaTool('spark_seal');
    if ((pill.turn || 1) >= 36) unlockMetaTool('nine_fold_mirror');
    if (pillPotency(pill) >= 1500) unlockMetaTool('blood_jade');
    if (pill.craftKind && pillPotency(pill) >= 800) unlockMetaTool('kiln_heart');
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
    } else if (isFinalQualified(pill)) {
      setTransientFeedback('长生仙丹已成！可提前献丹通关', 'good');
    } else {
      const noteSuffix = collectNotes.length > 0 ? ` · ${collectNotes.join(' · ')}` : '';
      setTransientFeedback(`已收丹上架${noteSuffix}`, 'good');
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

  function canReforgePill(pill) {
    return !!(
      state &&
      !state.finished &&
      (!state.furnace || state.furnace.ended) &&
      pill &&
      !pill.craftKind &&
      (pill.turn || 1) < 100
    );
  }

  function reforgePill(rackIndex) {
    if (!Number.isInteger(rackIndex) || rackIndex < 0 || rackIndex >= state.rack.length) return false;
    const pill = state.rack[rackIndex];
    if (!canReforgePill(pill)) {
      playTone('ui_deny');
      if (state.furnace && !state.furnace.ended) showToast('炉中尚有丹药，请先收丹');
      else if (pill?.craftKind) showToast('丹器不可回炉续炼');
      else if ((pill?.turn || 1) >= 100) showToast('百转仙丹已至圆满，不可再炼');
      return false;
    }
    state.rack.splice(rackIndex, 1);
    const prevValue = Number.isFinite(pill.value) ? pill.value : Math.max(8, pillPotency(pill) - (pill.yuanBonus || 0));
    pill.ended = false;
    pill.endReason = '';
    pill.quenched = false;
    delete pill.grossValue;
    pill.id = pill.id || ('P' + (++state.stats.attempts));
    pill.primerId = pill.primerId || 'warm_wood';
    pill.tier = pill.tier || 'regular';
    pill.proto = pill.proto || 'steady';
    pill.turn = Math.max(1, Math.min(99, pill.turn || 1));
    pill.quality = qualityAtTurn(pill.turn);
    pill.value = prevValue;
    pill.valueFactor = Number.isFinite(pill.valueFactor) ? pill.valueFactor : 1.0;
    pill.yuanBonus = Number.isFinite(pill.yuanBonus) ? pill.yuanBonus : 0;
    pill.yuanPool = Number.isFinite(pill.yuanPool) ? pill.yuanPool : 0;
    pill.yuanNode = Number.isFinite(pill.yuanNode) ? pill.yuanNode : Math.floor(pill.turn / 9);
    pill.yuanHigh = Math.max(Number.isFinite(pill.yuanHigh) ? pill.yuanHigh : 0, pill.value);
    pill.scars = Number.isFinite(pill.scars) ? pill.scars : 0;
    pill.riskPeak = Number.isFinite(pill.riskPeak) ? pill.riskPeak : 0;
    pill.refineCount = Number.isFinite(pill.refineCount) ? pill.refineCount : 0;
    pill.ritualCharge = Math.min(getRitualChargeMax(state), Math.max(0, pill.ritualCharge || 0));
    pill.costPaid = Number.isFinite(pill.costPaid) ? pill.costPaid : 0;
    pill.toolUses = (pill.toolUses && typeof pill.toolUses === 'object') ? pill.toolUses : {};
    pill.triggers = Array.isArray(pill.triggers) ? pill.triggers : [];
    pill.successChain = Number.isFinite(pill.successChain) ? pill.successChain : 0;
    pill.damageStreak = Number.isFinite(pill.damageStreak) ? pill.damageStreak : 0;
    pill.safeStreak = Number.isFinite(pill.safeStreak) ? pill.safeStreak : 0;
    pill.ritualSafe = 0;
    pill.safeBuffer = 0;
    pill.stillDamp = !!pill.stillDamp;
    pill.pendingReverseFire = !!pill.pendingReverseFire;
    pill.brokenLinkBoost = !!pill.brokenLinkBoost;
    pill.emberScaleStacks = Number.isFinite(pill.emberScaleStacks) ? pill.emberScaleStacks : 0;
    pill.yinYangFlipped = !!pill.yinYangFlipped;
    pill.frostCoreStreak = Number.isFinite(pill.frostCoreStreak) ? pill.frostCoreStreak : 0;
    pill.frostCoreCount = Number.isFinite(pill.frostCoreCount) ? pill.frostCoreCount : 0;
    pill.sparkShield = !!pill.sparkShield;
    pill.spiritMoldStacks = Number.isFinite(pill.spiritMoldStacks) ? pill.spiritMoldStacks : 0;
    pill.scarBladePenaltyLayers = Number.isFinite(pill.scarBladePenaltyLayers) ? pill.scarBladePenaltyLayers : 0;
    pill.scarBladePenaltySteps = Number.isFinite(pill.scarBladePenaltySteps) ? pill.scarBladePenaltySteps : 0;
    pill.winStreak = Number.isFinite(pill.winStreak) ? pill.winStreak : 0;
    pill.highRiskSurvived = !!pill.highRiskSurvived;
    pill.rushCount = Number.isFinite(pill.rushCount) ? pill.rushCount : 0;
    pill.pouchStacks = Number.isFinite(pill.pouchStacks) ? pill.pouchStacks : 0;
    pill.talismanStacks = Number.isFinite(pill.talismanStacks) ? pill.talismanStacks : 0;
    pill.contractStacks = Number.isFinite(pill.contractStacks) ? pill.contractStacks : 0;
    pill.marketTagActive = !!pill.marketTagActive;

    state.furnace = pill;
    state.view = 'furnace';
    heldPrimer = null;
    selectedGuestId = null;
    selectedCounterPillIdx = -1;
    selectedRackIndex = state.rack.length ? Math.min(rackIndex, state.rack.length - 1) : -1;
    lastCollectedFinalBanner = null;
    state.lastTriggeredTools = [];
    setTransientFeedback(`已将 ${pill.name}（${pill.turn}转）回炉续炼`, 'good');
    playTone('start');
    cancelPendingRefine();
    stopHoldRefine();
    resetJuiceEffects();
    lastRefineAppreciationMs = 0;
    saveState();
    render();
    return true;
  }

  function quickSellBest(cid) {
    const pill = state.furnace;
    if (!pill || pill.ended || state.finished) return;
    collectPill();
  }

  function effectiveCustomerMinTurn(cust) {
    const base = cust?.minTurn || 1;
    if (cust && cust.kind === 'demand' && hasTool('guest_ledger')) {
      return Math.max(1, base - 2);
    }
    return base;
  }

  function matchCustomerForPill(cust, pill) {
    if (cust.fulfilled || cust.breached) return false;
    if (cust.kind === 'notice') return false;
    if (cust.kind === 'final') return isFinalQualified(pill);
    if (isFinalQualified(pill) && !pill.unlockedForSale) return false;
    if (cust.isCraftBuyer) return Boolean(pill.craftKind) || (pill.turn || 1) >= effectiveCustomerMinTurn(cust);
    if (cust.kind === 'treasure') {
      if (cust.isToolShop) return false;
      return !(state.furnace && !state.furnace.ended) && (pill.turn || 1) >= cust.minTurn;
    }
    if (cust.kind === 'milestone') {
      if (pill.craftKind && cust.nature === 'neutral') return false;
      if (cust.nature && pill.nature !== cust.nature) return false;
      return (pill.turn || 1) >= (cust.minTurn || 1) && pillPotency(pill) >= (cust.minValue || 0);
    }
    if (cust.nature && pill.nature !== cust.nature) return false;
    if ((pill.turn || 1) < effectiveCustomerMinTurn(cust)) return false;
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
    state.stats.totalRevenue = (state.stats.totalRevenue || 0) + Math.max(0, rawCoins || 0);
    if (state.stats.totalRevenue >= 15000) unlockMetaFurnace('merchant');
    if (state.stats.totalRevenue >= 25000) unlockMetaTool('stock_talisman');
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

  function pickFromTiltedPool(pool, count, guest, existingIds = new Set()) {
    const picked = [];
    const avail = pool.filter(t => !existingIds.has(t.id));
    if (!avail.length || count <= 0) return picked;
    const primary = shuffleList(avail.filter(t => guest.schools.includes(TOOL_SCHOOL_MAP[t.id])));
    const fill = shuffleList(avail.filter(t =>
      guest.fill.includes('all') ? !guest.schools.includes(TOOL_SCHOOL_MAP[t.id]) : guest.fill.includes(TOOL_SCHOOL_MAP[t.id])
    ));
    const take = t => {
      if (!t || picked.some(p => p.id === t.id) || existingIds.has(t.id)) return false;
      picked.push(t);
      return true;
    };
    while (picked.length < count && primary.length > 0) take(primary.shift());
    if (picked.length < count) {
      const fillChoice = fill.find(t => !picked.some(p => p.id === t.id));
      if (fillChoice) take(fillChoice);
    }
    const rest = shuffleList(avail.filter(t => !picked.some(p => p.id === t.id)));
    while (picked.length < count && rest.length > 0) take(rest.shift());
    return picked;
  }

  function pickTiltedToolsForGuest(guestId) {
    const g = TREASURE_GUESTS.find(x => x.id === guestId);
    if (!g) return null;
    const unlockedDefs = TOOL_DEFS.filter(t => isToolUnlocked(t.id));
    if (!unlockedDefs.length) return null;
    const unowned = unlockedDefs.filter(t => !ownsTool(t.id));
    const unownedFurnace = unowned.filter(t => !isCounterTool(t.id));
    const unownedCounter = unowned.filter(t => isCounterTool(t.id));
    const picks = [];
    const seen = new Set();
    const pushAll = list => {
      for (const t of list) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          picks.push(t);
        }
      }
    };
    // 分货架出货：优先 2 件炉前法器 + 1 件前堂器械，避免扩容稀释炉前流派刷新率
    pushAll(pickFromTiltedPool(unownedFurnace, 2, g, seen));
    pushAll(pickFromTiltedPool(unownedCounter, 1, g, seen));
    if (picks.length < 3) {
      pushAll(pickFromTiltedPool(unownedFurnace, 3 - picks.length, g, seen));
    }
    if (picks.length < 3) {
      pushAll(pickFromTiltedPool(unownedCounter, 3 - picks.length, g, seen));
    }
    if (picks.length < 3) {
      const allFurnace = unlockedDefs.filter(t => !isCounterTool(t.id) && !seen.has(t.id));
      const allCounter = unlockedDefs.filter(t => isCounterTool(t.id) && !seen.has(t.id));
      const needCounter = picks.filter(t => isCounterTool(t.id)).length < 1;
      if (needCounter && allCounter.length > 0) {
        pushAll(shuffleList(allCounter).slice(0, 1));
      }
      if (picks.length < 3) {
        pushAll(shuffleList(allFurnace).slice(0, 3 - picks.length));
      }
      if (picks.length < 3) {
        pushAll(shuffleList(allCounter).slice(0, 3 - picks.length));
      }
    }
    return picks.length > 0 ? picks : null;
  }

  function checkFeatureUnlockHints() {
    if (!state || state.finished) return;
    if (state.day >= 4 && !state.heavyUnlockNotified) {
      state.heavyUnlockNotified = true;
      state.heavyUnlockBanner = true;
    }
    if (state.day >= 5 && !state.craftUnlockNotified) {
      state.craftUnlockNotified = true;
      state.craftUnlockBanner = true;
    }
  }

  function getToolBasePrice(toolId) {
    const def = TOOL_DEFS.find(t => t.id === toolId);
    return Number.isFinite(def?.price) ? def.price : 8000;
  }

  function getToolBuyPrice(toolId) {
    const base = getToolBasePrice(toolId);
    const bought = Math.max(0, state?.toolsBoughtCount || 0);
    const escalation = 1 + 0.35 * bought;
    const discountMult = 1 - 0.05 * getMetaLevel('tool_discount');
    const rankMult = clampExamRank(state?.examRank || 0) >= 7 ? 1.15 : 1;
    let price = Math.max(100, Math.round((base * escalation * discountMult * rankMult) / 100) * 100);
    if (state && hasTool('abacus_jade')) {
      price = Math.max(1, Math.floor(price * 0.88));
    }
    return price;
  }

  function getToolPawnPrice(toolId) {
    const def = TOOL_DEFS.find(t => t.id === toolId);
    const rate = def?.tier === 'common' ? 0.75 : 0.55;
    return Math.round(getToolBasePrice(toolId) * rate);
  }

  function pillTradeInValue(pill) {
    if (!pill) return 0;
    return Math.max(1, Math.round(pillPotency(pill) * repTierInfo(state.rep).mult));
  }

  function ensureToolShopPicks(cust) {
    if (!cust) return [];
    if (Array.isArray(cust.shopPicks) && cust.shopPicks.length > 0) {
      return cust.shopPicks.map(id => TOOL_DEFS.find(t => t.id === id)).filter(Boolean);
    }
    const unlockedFallback = TOOL_DEFS.filter(t => isToolUnlocked(t.id));
    const picks = pickTiltedToolsForGuest(cust.treasureId || 'special-jiao') || shuffleList(unlockedFallback).slice(0, 3);
    cust.shopPicks = picks.map(t => t.id);
    return picks;
  }

  function hasGuestLedgerFreeReroll() {
    return !!(state && hasTool('guest_ledger') && state.guestLedgerRerollDay !== state.day);
  }

  function canRerollToolShop() {
    return getMetaLevel('reroll_unlock') >= 1 || (getMetaLevel('free_reroll') >= 1 && !state.freeRerollUsed) || hasGuestLedgerFreeReroll();
  }

  function getShopRerollCost(cust) {
    if (hasGuestLedgerFreeReroll()) return 0;
    if (getMetaLevel('free_reroll') >= 1 && !state.freeRerollUsed) return 0;
    const used = Math.max(0, cust?.rerollCount || 0);
    return 1000 * Math.pow(2, used);
  }

  function openToolShopModal(cust, preselectRackIdx = -1) {
    if (!cust || cust.fulfilled || state.finished) return false;
    clearToast();
    ensureToolShopPicks(cust);
    const validTradeIdx = (preselectRackIdx >= 0 && state.rack[preselectRackIdx] && !(isFinalQualified(state.rack[preselectRackIdx]) && !state.rack[preselectRackIdx].unlockedForSale))
      ? preselectRackIdx
      : -1;
    modal = {
      type: 'tool-shop',
      custCid: cust.cid,
      title: `法器行商 · ${cust.name}`,
      subtitle: '明码标价售卖法器：可现钱全款购买，或任选展架 1 颗成品丹按全额市价抵价',
      selectedTradeIdx: validTradeIdx,
      pendingReplaceTool: null
    };
    playTone('artifact_offer');
    saveState();
    renderModal();
    return true;
  }

  function rerollToolShop(custCid) {
    const cust = state.customers.find(c => c.cid === custCid && c.isToolShop && !c.fulfilled);
    if (!cust || !canRerollToolShop()) return false;
    const cost = getShopRerollCost(cust);
    if (cost > 0 && state.coins < cost) {
      playTone('ui_deny');
      showToast(`铜钱不足，重随需 ${cost} 文`);
      return false;
    }
    const usedLedgerFree = cost === 0 && hasGuestLedgerFreeReroll();
    if (usedLedgerFree) {
      state.guestLedgerRerollDay = state.day;
    } else if (cost === 0 && getMetaLevel('free_reroll') >= 1 && !state.freeRerollUsed) {
      state.freeRerollUsed = true;
    } else {
      payCoins(cost);
      cust.rerollCount = (cust.rerollCount || 0) + 1;
    }
    const prevKey = (cust.shopPicks || []).join(',');
    const unlockedFallback = TOOL_DEFS.filter(t => isToolUnlocked(t.id));
    let nextPicks = pickTiltedToolsForGuest(cust.treasureId || 'special-jiao') || shuffleList(unlockedFallback).slice(0, 3);
    for (let tries = 0; tries < 4 && nextPicks.map(t => t.id).join(',') === prevKey; tries++) {
      nextPicks = pickTiltedToolsForGuest(cust.treasureId || 'special-jiao') || shuffleList(unlockedFallback).slice(0, 3);
    }
    cust.shopPicks = nextPicks.map(t => t.id);
    if (modal && modal.type === 'tool-shop') modal.pendingReplaceTool = null;
    playTone('paper');
    showToast(cost === 0 ? '已免费重随法器货单' : `花费 ${cost} 文重随法器货单`);
    saveState();
    render();
    renderModal();
    return true;
  }

  function buyToolFromShop(custCid, toolId, tradeRackIdx = -1, replaceIdx = -1, replaceZone = 'equipped') {
    const cust = state.customers.find(c => c.cid === custCid && c.isToolShop && !c.fulfilled);
    if (!cust) return false;
    ensureToolShopPicks(cust);
    if (!cust.shopPicks.includes(toolId)) return false;
    if (ownsTool(toolId)) {
      playTone('ui_deny');
      showToast('已持有此件法器');
      return false;
    }
    const price = getToolBuyPrice(toolId);
    let tradePill = null;
    let tradeCredit = 0;
    if (tradeRackIdx >= 0) {
      tradePill = state.rack[tradeRackIdx];
      if (!tradePill || (isFinalQualified(tradePill) && !tradePill.unlockedForSale)) {
        playTone('ui_deny');
        showToast('所选丹药不可用于抵价');
        return false;
      }
      tradeCredit = pillTradeInValue(tradePill);
    }
    const cashNeeded = Math.max(0, price - tradeCredit);
    if (state.coins < cashNeeded) {
      playTone('ui_deny');
      showToast(`铜钱不足，还差 ${cashNeeded - state.coins} 文`);
      return false;
    }
    const reserve = getReserveTools();
    const counter = getCounterTools();
    const isCounter = isCounterTool(toolId);
    const activeList = isCounter ? counter : state.equipped;
    const activeCap = isCounter ? getCounterToolSlots(state) : state.slots;
    const bothFull = activeList.length >= activeCap && reserve.length >= RESERVE_SLOTS;
    if (bothFull) {
      const targetList = replaceZone === 'reserve' ? reserve : activeList;
      if (!Number.isInteger(replaceIdx) || replaceIdx < 0 || replaceIdx >= targetList.length) {
        if (modal && modal.type === 'tool-shop') {
          modal.pendingReplaceTool = { toolId, tradeRackIdx };
          renderModal();
        }
        return 'need-replace';
      }
    }

    if (cashNeeded > 0) payCoins(cashNeeded);
    if (tradeRackIdx >= 0) clearRemovedPillSelection(tradeRackIdx);
    state.discoveredTools = state.discoveredTools || [];
    if (!state.discoveredTools.includes(toolId)) state.discoveredTools.push(toolId);
    let storedInReserve = false;
    if (activeList.length < activeCap) {
      activeList.push(toolId);
    } else if (reserve.length < RESERVE_SLOTS) {
      reserve.push(toolId);
      storedInReserve = true;
    } else if (replaceZone === 'reserve') {
      reserve.splice(replaceIdx, 1, toolId);
      storedInReserve = true;
    } else {
      activeList.splice(replaceIdx, 1, toolId);
    }
    if (state.runMetrics) {
      state.runMetrics.draftPicks = Array.isArray(state.runMetrics.draftPicks) ? state.runMetrics.draftPicks : [];
      state.runMetrics.draftPicks.push(toolId);
    }
    const def = TOOL_DEFS.find(t => t.id === toolId);
    if (!def || def.tier !== 'common') {
      state.toolsBoughtCount = (state.toolsBoughtCount || 0) + 1;
    }
    state.stats.shopToolsBought = (state.stats.shopToolsBought || 0) + 1;
    if (state.stats.shopToolsBought >= 3) unlockMetaTool('abacus_jade');
    cust.fulfilled = true;
    const tId = cust.treasureId || TREASURE_GUESTS.find(g => g.name === cust.name)?.id;
    if (tId) {
      state.treasureMet = state.treasureMet || {};
      state.treasureMet[tId] = true;
    }
    const tradeDesc = tradePill ? `（${tradePill.name}抵 ${tradeCredit} 文${cashNeeded > 0 ? `，补 ${cashNeeded} 文` : '，全额抵清'}）` : `（实付 ${cashNeeded} 文）`;
    showToast(storedInReserve ? `购得法器并收进备匣：${def?.name || toolId}${tradeDesc}` : isCounter ? `购得前堂器械并安放前堂：${def?.name || toolId}${tradeDesc}` : `购得法器：${def?.name || toolId}${tradeDesc}`);
    playTone('equip_tool');
    checkFeatureUnlockHints();
    closeModal();
    saveState();
    render();
    checkRepToolMilestone();
    return true;
  }

  function pawnTool(toolId) {
    if (!state || state.finished) return false;
    const reserve = getReserveTools();
    const counter = getCounterTools();
    let idx = state.equipped.indexOf(toolId);
    let fromZone = 'equipped';
    if (idx >= 0) {
      state.equipped.splice(idx, 1);
    } else if ((idx = counter.indexOf(toolId)) >= 0) {
      counter.splice(idx, 1);
      fromZone = 'counter';
    } else {
      idx = reserve.indexOf(toolId);
      if (idx < 0) return false;
      reserve.splice(idx, 1);
      fromZone = 'reserve';
    }
    const def = TOOL_DEFS.find(t => t.id === toolId);
    const refund = getToolPawnPrice(toolId);
    receiveOtherIncome(refund);
    if (selectedToolId === toolId) selectedToolId = null;
    if (counterSwapToolId === toolId) counterSwapToolId = null;
    showToast(`已典当${fromZone === 'reserve' ? '备匣法器 ' : fromZone === 'counter' ? '前堂器械 ' : ''}${def?.name || toolId}，收回 ${refund} 文`);
    playTone('sell');
    const returnModal = modal && modal.type === 'confirm-pawn-tool' ? modal.returnModal : null;
    if (modal && modal.type === 'confirm-pawn-tool') {
      if (returnModal) {
        modal = returnModal;
      } else {
        closeModal();
      }
    }
    saveState();
    render();
    if (returnModal) renderModal();
    return true;
  }

  function openLegacyModal() {
    clearToast();
    modal = { type: 'legacy' };
    renderModal();
  }

  function sellPillToCustomer(pill, custId, fromRackIndex = -1) {
    const cust = state.customers.find(c => c.cid === custId);
    if (!cust || !matchCustomerForPill(cust, pill) || fromRackIndex < 0 || state.rack[fromRackIndex] !== pill) return;
    cust.fulfilled = true;
    selectedCounterPillIdx = -1;
    selectedGuestId = null;

    clearRemovedPillSelection(fromRackIndex);

    if (cust.kind === 'final') {
      state.finishWithCraft = Boolean(pill.craftKind);
      if (pill.craftKind) unlockMetaTool('kiln_heart');
      state.finished = true;
      state.finishOutcome = 'win';
      state.finishReason = state.day <= 20 ? '甲等 · 丹道奇才 · 提前交旨' : '乙等 · 九转功成 · 如期交旨';
      if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
      settleRunLegacyPoints();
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
    const saleBonusTools = getSaleBonusToolNames(pill, cust);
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
    let repGain = (cust.kind === 'milestone' || cust.kind === 'rich') ? 1 : 0;
    if (hasTool('gold_plaque') && (pill.turn || 1) >= 18 && state.goldPlaqueRepDay !== state.day) {
      state.goldPlaqueRepDay = state.day;
      repGain += 1;
    }
    if (hasTool('vip_token') && state.vipTokenRepDay !== state.day && (((cust.nature === 'warm' || cust.nature === 'cool') && pill.nature === cust.nature) || Boolean(cust.isCraftBuyer && pill.craftKind))) {
      state.vipTokenRepDay = state.day;
      repGain += 1;
    }
    if (repGain > 0) state.rep = Math.min(10, state.rep + repGain);
    if (state.rep >= 6) unlockMetaTool('gold_plaque');
    if (state.market?.match?.(pill)) {
      state.stats.marketMatchedSales = (state.stats.marketMatchedSales || 0) + 1;
      if (state.stats.marketMatchedSales >= 4) unlockMetaTool('market_bell');
    }
    if (cust.nature && cust.nature === pill.nature) {
      state.stats.natureMatchedSales = (state.stats.natureMatchedSales || 0) + 1;
      if (state.stats.natureMatchedSales >= 5) unlockMetaTool('client_contract');
    }
    if ((pill.scars || 0) > 0) {
      state.stats.scarredSales = (state.stats.scarredSales || 0) + 1;
      if (state.stats.scarredSales >= 3) unlockMetaTool('pattern_tray');
    }
    if (!pill.craftKind && pill.nature === 'warm') state.stats.warmSold = (state.stats.warmSold || 0) + 1;
    if (!pill.craftKind && pill.nature === 'cool') state.stats.coolSold = (state.stats.coolSold || 0) + 1;
    if ((state.stats.warmSold || 0) >= 2 && (state.stats.coolSold || 0) >= 2) unlockMetaTool('yin_yang_fan');
    if (price >= 5000) unlockMetaTool('vip_token');
    if (Number.isFinite(pill.collectedDay) && pill.collectedDay < state.day) {
      state.stats.overnightSales = (state.stats.overnightSales || 0) + 1;
      if (state.stats.overnightSales >= 3) unlockMetaTool('seal_ledger');
    }
    const custEl = typeof document !== 'undefined' && typeof document.querySelector === 'function'
      ? (document.querySelector(`.fs-cust-figure[data-guest-pick="${custId}"]`) || document.querySelector(`[data-guest-pick="${custId}"]`))
      : null;
    const saleFromRect = custEl && typeof custEl.getBoundingClientRect === 'function' ? custEl.getBoundingClientRect() : null;
    const prevCoinsBeforeSale = state.coins;
    const isFirstEverSale = state.day === 1 && state.stats.sold === 0;
    const saleBonusText = saleBonusTools.length > 0
      ? `（${saleBonusTools.slice(0, 2).join('·')}${saleBonusTools.length > 2 ? `等${saleBonusTools.length}器` : ''}生效）`
      : '';
    settleSaleCoins(price, `售予 ${cust.name}${saleBonusText}`, saleFromRect);
    if ((state.stats?.sold || 0) >= 12) unlockMetaTool('guest_ledger');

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
    if (typeof document !== 'undefined' && state.view === 'counter') {
      clearCounterTransition();
      counterDepartingGuest = { cid: cust.cid, name: cust.name, portrait: cust.portrait };
      counterTransitionPhase = 'leaving';
      focusedGuestId = null;
      counterTransitionTimer = setTimeout(() => {
        counterDepartingGuest = null;
        counterTransitionPhase = 'entering';
        if (state && state.view === 'counter') render();
        counterTransitionTimer = setTimeout(() => {
          counterTransitionPhase = 'idle';
          counterTransitionTimer = null;
          if (state && state.view === 'counter') {
            const fig = document.querySelector('.fs-cust-figure.is-entering');
            if (fig) fig.classList.remove('is-entering');
          }
        }, 260);
      }, 420);
    } else {
      focusedGuestId = null;
    }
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

  function calcRepMilestoneGift(threshold) {
    const baseMap = { 6: 400, 8: 1200, 10: 3000 };
    const base = baseMap[threshold] || 400;
    const toolCount = Array.isArray(state?.equipped) ? state.equipped.length : 0;
    const baseSlots = state?.furnaceType === 'merchant' ? 2 : 3;
    const upgradeCount = Math.max(0, (state?.slots || baseSlots) - baseSlots)
      + (state?.upgrades?.furnaceSpeed || 0)
      + (state?.upgrades?.plaque || 0)
      + (state?.upgrades?.channel || 0);
    return Math.round((base * (1 + 0.35 * toolCount + 0.25 * upgradeCount)) / 100) * 100;
  }

  function checkRepToolMilestone() {
    if (state.rep >= 6) unlockMetaTool('gold_plaque');
    if (state.furnace && !state.furnace.ended) return false;
    state.repRewardsClaimed = Array.isArray(state.repRewardsClaimed) ? state.repRewardsClaimed : [];
    const claimed = [];
    let totalGift = 0;
    for (const threshold of [6, 8, 10]) {
      if (state.rep >= threshold && !state.repRewardsClaimed.includes(threshold)) {
        state.repRewardsClaimed.push(threshold);
        const gift = calcRepMilestoneGift(threshold);
        receiveOtherIncome(gift);
        claimed.push(threshold);
        totalGift += gift;
      }
    }
    if (claimed.length > 0) {
      const label = claimed.length === 1
        ? `名望达 ${claimed[0]} · 坊间贺礼 +${totalGift} 文`
        : `名望达 ${claimed.join('/')} · 坊间贺礼共 +${totalGift} 文`;
      showToast(label);
      saveState();
      return true;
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
      let forcedPicks = null;
      if (state.furnaceType === 'merchant') {
        const starterDefs = TOOL_DEFS.filter(t => DAY1_STARTER_POOL.includes(t.id) && isToolUnlocked(t.id));
        const unownedStarter = starterDefs.filter(t => !ownsTool(t.id));
        const basePool = unownedStarter.length >= 3 ? unownedStarter : starterDefs;
        const counterCandidates = basePool.filter(t => isCounterTool(t.id));
        const fallbackCounter = counterCandidates.length > 0
          ? counterCandidates
          : starterDefs.filter(t => isCounterTool(t.id));
        const globalCounter = fallbackCounter.length > 0
          ? fallbackCounter
          : TOOL_DEFS.filter(t => isCounterTool(t.id) && isToolUnlocked(t.id) && !ownsTool(t.id));
        const anyCounter = globalCounter.length > 0
          ? globalCounter
          : TOOL_DEFS.filter(t => isCounterTool(t.id) && isToolUnlocked(t.id));
        const picks = [];
        if (anyCounter.length > 0) picks.push(shuffleList(anyCounter)[0]);
        const rest = shuffleList(basePool.filter(t => !picks.some(p => p.id === t.id)));
        while (picks.length < 3 && rest.length > 0) picks.push(rest.shift());
        if (picks.length < 3) {
          const extra = shuffleList(starterDefs.filter(t => !picks.some(p => p.id === t.id)));
          while (picks.length < 3 && extra.length > 0) picks.push(extra.shift());
        }
        if (picks.length > 0) forcedPicks = shuffleList(picks);
      }
      openToolPickModal('稳过铺租 · 赠取法器', '第 3 天需交 150 文铺租，从三件法器中择一常驻丹炉', DAY1_STARTER_POOL, forcedPicks);
      render();
    });
  }

  function earlyFinalSubmit() {
    if (state.finished) return false;
    const idx = state.rack.findIndex(isFinalQualified);
    if (idx < 0) return false;
    const submitted = state.rack[idx];
    state.finishWithCraft = Boolean(submitted?.craftKind);
    if (submitted?.craftKind) unlockMetaTool('kiln_heart');
    clearRemovedPillSelection(idx);
    state.finished = true;
    state.finishOutcome = 'win';
    state.finishReason = state.day <= 20 ? '甲等 · 丹道奇才 · 提前交旨' : '乙等 · 九转功成 · 如期交旨';
    if (state.runMetrics && !state.runMetrics.finishedAt) state.runMetrics.finishedAt = Date.now();
    settleRunLegacyPoints();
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
        ? TOOL_DEFS.filter(t => allowedIds.includes(t.id) && isToolUnlocked(t.id))
        : TOOL_DEFS.filter(t => isToolUnlocked(t.id));
      const unowned = baseDefs.filter(t => !ownsTool(t.id));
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
    if (ownsTool(toolId)) {
      showToast('已持有同款法器，改赠 60 铜钱');
      receiveOtherIncome(60);
      finishToolReward();
      return;
    }
    const reserve = getReserveTools();
    const counter = getCounterTools();
    const isCounter = isCounterTool(toolId);
    const activeList = isCounter ? counter : state.equipped;
    const activeCap = isCounter ? getCounterToolSlots(state) : state.slots;
    if (activeList.length < activeCap) {
      activeList.push(toolId);
      if (state.runMetrics) {
        state.runMetrics.draftPicks = Array.isArray(state.runMetrics.draftPicks) ? state.runMetrics.draftPicks : [];
        state.runMetrics.draftPicks.push(toolId);
      }
      const def = TOOL_DEFS.find(t => t.id === toolId);
      showToast(isCounter ? `已安放前堂器械：${def?.name || toolId}` : `已安驻法器：${def?.name || toolId}`);
      playTone('equip_tool');
      finishToolReward();
      return;
    }
    if (reserve.length < RESERVE_SLOTS) {
      reserve.push(toolId);
      if (state.runMetrics) {
        state.runMetrics.draftPicks = Array.isArray(state.runMetrics.draftPicks) ? state.runMetrics.draftPicks : [];
        state.runMetrics.draftPicks.push(toolId);
      }
      const def = TOOL_DEFS.find(t => t.id === toolId);
      showToast(`${isCounter ? '前堂摆件槽已满' : '常驻槽已满'}，已收进备匣：${def?.name || toolId}`);
      playTone('equip_tool');
      finishToolReward();
      return;
    }
    modal.pendingReplaceTool = toolId;
    renderModal();
  }

  function replaceToolSlot(replaceIdx, newToolId, replaceZone = 'equipped') {
    const reserve = getReserveTools();
    const counter = getCounterTools();
    if (replaceZone === 'reserve') {
      reserve.splice(replaceIdx, 1, newToolId);
    } else if (replaceZone === 'counter' || isCounterTool(newToolId)) {
      counter.splice(replaceIdx, 1, newToolId);
    } else {
      state.equipped.splice(replaceIdx, 1, newToolId);
    }
    state.discoveredTools = state.discoveredTools || [];
    if (!state.discoveredTools.includes(newToolId)) state.discoveredTools.push(newToolId);
    if (state.runMetrics) {
      state.runMetrics.draftPicks = Array.isArray(state.runMetrics.draftPicks) ? state.runMetrics.draftPicks : [];
      state.runMetrics.draftPicks.push(newToolId);
    }
    const def = TOOL_DEFS.find(t => t.id === newToolId);
    showToast(replaceZone === 'reserve' ? `备匣法器已更替为：${def?.name || newToolId}` : replaceZone === 'counter' ? `前堂器械已更替为：${def?.name || newToolId}` : `法器已更替为：${def?.name || newToolId}`);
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
    if (!forceSettle && !rent.noMoreRent && state.day === rent.targetDay && state.coins < rent.amount) {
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
      if (activeSpecial) hints.push(`前堂尚有 ${activeSpecial.name}（${activeSpecial.kind === 'milestone' ? '贵客' : activeSpecial.isToolShop ? '法器行商' : '换宝客'}）未接待`);
      if (deliverableOnRack) hints.push('展架上有可直交来客的成品');
      if (state.day === 21 && !state.finished) hints.push('第 21 天尚未向京使交付长生仙丹，打烊将判误期落败');
      if (!rent.noMoreRent && state.day === rent.targetDay && !state.rack.length) hints.push(`打烊将缴铺租 ${rent.amount} 文`);
      if (isExtremeBrokeState() && (rent.noMoreRent || state.day !== rent.targetDay) && !gift && !missingDay1Gift) hints.length = 0;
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
      settleRunLegacyPoints();
      playTone('ending_lose');
      saveState();
      requestCloudSaveSync(false);
      render();
      return;
    }
    if (!rent.noMoreRent && state.day === rent.targetDay) {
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
          settleRunLegacyPoints();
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
        rentNotice = `第 ${state.day} 天欠租：差额 ${gap} 文记入欠款（再欠一次则封灶关张）`;
      }
    }

    const rumor = pickDailyRumorNote(settledDay);
    const ledger = state.todaySummary;
    const daySold = ledger.sold || 0;
    const dayEarned = ledger.earned || 0;

    state.day++;
    counterPage = 0;
    state.heavyStartsToday = 0;
    state.creditUsesToday = 0;
    explodedToday = false;
    lastCollectedFinalBanner = null;
    selectedCounterPillIdx = -1;
    setTransientFeedback('');
    state.todaySummary = { earned: 0, sold: 0, spent: 0, otherIncome: 0, openingRep: state.rep };
    selectedGuestId = null;
    focusedGuestId = null;
    clearCounterTransition();

    state.market = (state.tomorrowMarket && MARKETS.find(m => m.id === state.tomorrowMarket.id)) || createDailyMarket(state.day, false);
    state.tomorrowMarket = state.day < 21 ? createDailyMarket(state.day + 1, false) : null;
    let sealLedgerNotice = '';
    const highTurnRack = (state.rack || []).filter(p => p && (p.turn || 1) >= 18);
    if (hasTool('seal_ledger') && highTurnRack.length > 0) {
      const teaFee = Math.min(1200, highTurnRack.length * 300);
      receiveOtherIncome(teaFee);
      let repMsg = '';
      if (state.sealLedgerRepDay !== state.day) {
        state.sealLedgerRepDay = state.day;
        state.rep = Math.min(10, state.rep + 1);
        if (state.rep >= 6) unlockMetaTool('gold_plaque');
        repMsg = '，名望 +1';
      }
      sealLedgerNotice = `镇店账展柜茶水费 +${teaFee} 文${repMsg}`;
    }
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
    const finalReq = getFinalRequirements(state);
    const finalReqText = formatFinalRequirementText(finalReq);
    if (state.day === 12) {
      state.imperialPrepSeen = true;
      imperialNotice = NOTICE_TEXT_EMPEROR;
      const detailNote = `${NOTICE_TEXT_EMPEROR}（终考门槛：第 21 天${finalReqText}）`;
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
      imperialNotice = `宫使传下明话：第21天末位御使亲收长生仙丹，须${finalReqText}，满足即可交旨。`;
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
      imperialCountdownNotice = `第 19–21 天免租冲仙丹 · 距献丹截止剩 3 天（${finalReqText}），第 21 天由京使验丹。`;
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
      imperialCountdownNotice,
      sealLedgerNotice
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
      const cap = maxSlotsUnlocked();
      if (state.slots >= cap) return;
      const cost = SLOT_EXPANSION_COSTS[state.slots];
      if (!Number.isFinite(cost) || state.coins < cost) {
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

  const TOOL_ICON_ALIAS = {
    material_pouch: 'surplus-pouch',
    consign_plate: 'consignment-plaque',
    rite_censer: 'still_incense',
    rush_mirror: 'ignite_pearl',
    forge_hammer: 'craft_mold',
    ember_scale: 'slow_plate',
    market_bell: 'lucky',
    gold_plaque: 'market_tag',
    guest_ledger: 'client_contract',
    cellar_jar: 'crack_bowl',
    talisman_bell: 'steady_talisman',
    rush_anvil: 'hearth_pin',
    spark_seal: 'seal',
    yin_yang_fan: 'chain',
    frost_core: 'quiet_lamp',
    blazing_core: 'red_nail',
    nine_fold_mirror: 'pulse_ring',
    blood_jade: 'pressure_plate',
    gamble_dice: 'reverse_fire',
    scar_blade: 'fissure_cone',
    spirit_mold: 'guard_casket',
    kiln_heart: 'breath_pearl',
    broker_scale: 'material_scale',
    abacus_jade: 'medicine_seal',
    vip_token: 'consign_plate',
    seal_ledger: 'ash_contract'
  };

  function toolImagePath(id) {
    const asset = TOOL_ICON_ALIAS[id] || id;
    return `assets/warm-cinnabar/props/tool-${asset}.webp`;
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
    if (state.slots < maxSlotsUnlocked() && state.coins >= SLOT_EXPANSION_COSTS[state.slots]) return true;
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
      state.slots === (state.furnaceType === 'merchant' ? 2 : 3) &&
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
    return state.coins < minCost && state.freeGrassUsedDay === state.day && state.rack.length === 0 && (state.creditUsesToday || 0) >= 2;
  }

  function isTutorialStageAtLeast2() {
    return !state.tutorial?.active || !['0', '1A', '1B', '1C', '1D'].includes(state.tutorial.step);
  }

  // 炉符归属单颗丹药，完成首单后开放免炸冲刺，避免打断收丹教学。
  function canUseRitual() {
    return !!(state.furnace && !state.furnace.ended && (state.furnace.ritualCharge || 0) >= getRitualChargeMax(state) && isTutorialStageAtLeast2());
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
      if (canUseRitual() && !state.furnace.ritualSafe) {
        const rMax = getRitualChargeMax(state);
        return `<div class="fs-tut-pill fs-fire-tut">护炉符已满 ${rMax}/${rMax}，点火门开启免炸冲刺</div>`;
      }
      return '';
    }
    if (key === 'demands') {
      if (step === '4') return '<div class="fs-tut-pill">前堂来了换宝客，炼一枚 4 转好丹可换法器</div>';
      if (step === '6' && activeCusts.some(c => c.kind === 'milestone')) return '<div class="fs-tut-pill">今日贵客花满堂登门（高价加名望），且打烊需交首笔铺租 150 文</div>';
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
    const rentUrgent = !rent.noMoreRent && rent.daysLeft === 0;
    const activeCustomers = state.customers.filter(c => !c.fulfilled && !c.breached && c.kind !== 'notice');
    const isBrewing = !!(state.furnace && !state.furnace.ended);
    const matchedCustomers = isBrewing
      ? activeCustomers.filter(c => matchCustomerForPill(c, state.furnace))
      : activeCustomers.filter(c => state.rack.some(p => matchCustomerForPill(c, p)));
    const hasSpecialUnserved = activeCustomers.some(c => c.kind === 'milestone' || c.kind === 'treasure');
    const hasCounterRedDot = hasSpecialUnserved || isStep5HintActive();
    const bellReady = !state.finished && (activeCustomers.length === 0 || isExtremeBrokeState() || (state.tutorial?.active && state.tutorial.step === '3' && activeCustomers.length === 0));

    const stageChipText = rent.noMoreRent
      ? (state.day === 21
        ? `第<strong>${state.day}/21</strong>天 · <strong class="fs-urgent-text">免租冲仙丹 · 今日献丹截止</strong>`
        : `第<strong>${state.day}/21</strong>天 · 免租冲仙丹 · 距献丹截止剩<strong>${Math.max(0, 21 - state.day)}</strong>天`)
      : `第<strong>${state.day}/21</strong>天 · ${rent.daysLeft === 0 ? `<strong class="fs-urgent-text">今日交租 ${rent.amount}文</strong>` : `${rent.daysLeft}日交租 ${rent.amount}文`}`;

    const tutNeedCounter = state.tutorial?.active && !isBrewing && (
      (state.tutorial.step === '1D' && (stockTab !== 'products' || !matchedCustomers.length)) ||
      (state.tutorial.step === '3' && activeCustomers.length > 0) ||
      (state.tutorial.step === '4' && activeCustomers.some(c => c.kind === 'treasure')) ||
      (state.tutorial.step === '6' && activeCustomers.some(c => c.kind === 'milestone'))
    );
    const hideTopbarDistractions = !!(state.tutorial?.active && ['0', '1A', '1B', '1C', '1D'].includes(state.tutorial.step));
    const activeFurnaceDef = state.furnaceType && state.furnaceType !== 'standard' ? getFurnaceDef(state.furnaceType) : null;
    const activeExamRank = clampExamRank(state.examRank || 0);
    const showRuleBadge = Boolean(activeFurnaceDef || activeExamRank > 0);
    const ruleBadgeLabel = activeFurnaceDef && activeExamRank > 0
      ? `${activeFurnaceDef.name}·${activeExamRank}阶`
      : activeFurnaceDef
        ? activeFurnaceDef.name
        : `考级·${activeExamRank}阶`;
    const ruleBadgeTitle = [
      activeFurnaceDef ? `${activeFurnaceDef.name}｜利：${activeFurnaceDef.pros}｜弊：${activeFurnaceDef.cons}` : '',
      activeExamRank > 0 ? `${activeExamRank}阶 ${getExamRankDef(activeExamRank).name}（点击查看本局规则）` : ''
    ].filter(Boolean).join('\n');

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
        ${showRuleBadge ? `<button type="button" class="fs-stat-chip fs-furnace-badge" id="btnFurnaceBadge" title="${esc(ruleBadgeTitle)}">${esc(ruleBadgeLabel)}</button>` : ''}
        <span class="fs-stat-chip is-day-rent ${rentUrgent ? 'is-rent-today' : ''}" title="当前天数与交租/验丹倒计时">${stageChipText}</span>
        <span class="fs-stat-chip is-coin" title="现有铜钱"><i class="fs-stat-ico ico-coin" aria-hidden="true"></i><strong data-coin-value>${state.coins}</strong>文${state.debtCoins ? `<em class="fs-debt-tag">欠${state.debtCoins}</em>` : ''}</span>
        <span class="fs-stat-chip is-rep" title="丹坊名望（只升不降，提升售价、灵材折扣与豪客到访）"><i class="fs-stat-ico ico-rep" aria-hidden="true"></i>名望<strong>${state.rep}/10</strong></span>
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
    document.getElementById('btnFurnaceBadge')?.addEventListener('click', () => {
      openMenu = null;
      playTone('paper');
      modal = { type: 'furnace-info' };
      renderModal();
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
    const maxCharge = getRitualChargeMax(state);
    const isRush = !!(pill && !pill.ended && pill.ritualSafe > 0);
    const charge = isRush ? maxCharge : (pill && !pill.ended ? Math.min(maxCharge, pill.ritualCharge || 0) : 0);
    const denom = Math.max(1, maxCharge - 1);
    const midIdx = Math.floor(maxCharge / 2);
    const pts = Array.from({ length: maxCharge }, (_, i) => {
      const t = i / denom;
      const x = 14 + t * 172;
      const y = 32 - Math.sin(t * Math.PI) * 16;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), idx: i };
    });
    const pathD = `M ${pts[0].x} ${pts[0].y} Q 100 8 ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`;
    return `
      <svg class="fs-rite-arc ${isRush ? 'is-rush' : canUseRitual() ? 'is-primed' : ''}" id="fsRiteArc" viewBox="0 0 200 44" aria-label="炉腹护炉符（${charge}/${maxCharge}）">
        <path class="fs-rite-line" d="${pathD}" />
        ${pts.map(p => {
          const lit = p.idx < charge;
          const fresh = lit && p.idx === lastFreshPinIdx;
          const cls = `fs-rite-pin ${lit ? (isRush ? 'is-rush' : 'is-lit') : ''} ${fresh ? 'is-fresh' : ''}`;
          if (p.idx === midIdx) {
            return `<polygon class="${cls}" points="${p.x},${p.y - 5.2} ${p.x + 5.2},${p.y} ${p.x},${p.y + 5.2} ${p.x - 5.2},${p.y}" />`;
          }
          return `<circle class="${cls}" cx="${p.x}" cy="${p.y}" r="${lit ? 4.2 : 3.4}" />`;
        }).join('')}
      </svg>
    `;
  }

  function toolShortLabel(name) {
    if (!name) return '';
    return name.length <= 3 ? name : name.slice(0, 2);
  }

  function toolLiveStatus(tid, pill = state.furnace) {
    if (tid === 'material_pouch') {
      const parts = [];
      if (state.pouchRiskStacks) parts.push(`炸炉降幅 ${state.pouchRiskStacks}/5 层`);
      const charges = state.regularDiscountCharges || 0;
      parts.push(`常规主引减免券 ${charges}/2`);
      return parts.join(' · ');
    }
    if (tid === 'stock_talisman') {
      const parts = [];
      if (state.talismanPotencyStacks) parts.push(`药力加成 ${state.talismanPotencyStacks}/5 层`);
      const charges = state.heavyDiscountCharges || 0;
      parts.push(`灵材减免券 ${charges}/2`);
      return parts.join(' · ');
    }
    if (tid === 'client_contract' && state.clientContractStacks) {
      return `已叠 ${state.clientContractStacks}/4 层（整局炸炉率降低，装备期间生效）`;
    }
    if (tid === 'market_tag' && (state.marketTagSales || 0) > 0) {
      return `已累计售丹 ${state.marketTagSales}/6 笔${state.marketTagSales >= 6 ? '（催炼 +6 已生效）' : ''}`;
    }
    if (tid === 'consign_plate') {
      if (state.scentSaleDay === state.day) return '今日首枚隔夜留香 +25% 已用';
      const hasOvernightScent = (state.rack || []).some(p => p && p.scented && p.collectedDay < state.day);
      return hasOvernightScent ? '展架有隔夜留香丹 · 售出享 +25%' : '今日首枚隔夜留香 +25% 待用';
    }
    if (tid === 'pattern_tray') {
      if (pill && !pill.ended && (pill.safeBuffer || 0) > 0) return `护炉免炸生效中 · 剩 ${pill.safeBuffer} 步`;
      if ((state.nextRiskBuffer || 0) > 0) return `下炉前 ${state.nextRiskBuffer} 次催炼不炸炉已就绪`;
    }
    if (tid === 'ash_box' && ((state.ashCarry || 0) > 0 || state.ashTurnCarry)) {
      const parts = [];
      if ((state.ashCarry || 0) > 0) parts.push(`余火 ${state.ashCarry}`);
      if (state.ashTurnCarry) parts.push(`继承 ${state.ashTurnCarry} 转`);
      return `下炉待继承：${parts.join(' · ')}`;
    }
    if (pill && !pill.ended) {
      const used = pill.toolUses || {};
      if (tid === 'seal' || tid === 'phoenix' || tid === 'guard_casket') {
        return `本炉剩余 ${Math.max(0, 2 - (used[tid] || 0))}/2 次`;
      }
      if (tid === 'hearth_pin') {
        const left = Math.max(0, 5 - (pill.refineCount || 0));
        return left > 0 ? `强稳火（-40%）剩 ${left} 步，之后常驻 -15%` : '常驻稳火中 · 炸炉率 -15%';
      }
      if (tid === 'pulse_ring') {
        return (pill.turn || 1) < 20 ? '20 转前强稳火 · 炸炉率 -40%（之后常驻 -16%）' : '常驻稳火中 · 炸炉率 -16%';
      }
      if (tid === 'repair' && (pill.repairSteps || 0) > 0) return `护炉生效中 · 剩 ${pill.repairSteps} 步`;
      if (tid === 'chain') {
        return (pill.successChain || 0) % 2 === 1 ? '已连成 1 次 · 下次成功/大成额外 +2转、药力+6%' : '连成 0/2（需连续两次成功或大成）';
      }
      if (tid === 'still_incense' && pill.stillDamp) return '已蓄势 · 下次有险催炼炸炉率减半';
      if (tid === 'reverse_fire' && pill.pendingReverseFire) return '已蓄势 · 下次成功或大成额外 +2 转';
      if (tid === 'broken_link' && pill.brokenLinkBoost) return '已蓄势 · 下一步催炼更容易成功 (+10)';
      if (tid === 'scorch_seal' && (pill.scars || 0) > 0) {
        const s = Math.min(4, pill.scars);
        return `伤痕 ${s}/4 层 · 余火+${s * 24}% · 炸炉率-${s * 9}%`;
      }
      if (tid === 'fissure_cone') {
        const p = computeProbs(pill);
        const pct = p.available && !p.safeRun ? Math.round((p.risk.explode || 0) * 100) : 0;
        return pct > 0
          ? `下次有险成功/大成药力 +${pct}%（不限次数）`
          : '免炸中不加药力，有炸炉风险时按炸炉率等比加药力';
      }
      if (tid === 'risk_ruler') {
        const count = used.ruler || 0;
        return `${pill.yuanNode >= 1 && (pill.yuanPool || 0) >= 400 ? '余火已满 400，跨节即发 +4 转' : '18 转起跨节且余火满 400 触发'}${count > 0 ? `（本炉已发 ${count} 次）` : ''}`;
      }
      if (tid === 'ignite_pearl') {
        const count = used.ignite || 0;
        return `${canUseRitual() && !pill.ritualSafe && pill.turn >= 9 ? '护炉符满 · 可燃符赌炼（成功/大成 +7 转）' : '9 转后满符且炸炉率满 30% 可燃符赌炼'}${count > 0 ? `（本炉已发 ${count} 次）` : ''}`;
      }
      if (tid === 'ember_scale' && (pill.emberScaleStacks || 0) > 0) {
        const s = Math.min(2, pill.emberScaleStacks);
        return `已蓄势 ${s}/2 层（下次成功/大成药力 +${s * 22}%）`;
      }
      if (tid === 'talisman_bell' && (pill.ritualCharge || 0) > 0) {
        const rMax = getRitualChargeMax(state);
        const c = Math.min(rMax, pill.ritualCharge);
        return `护炉符 ${c}/${rMax} 格 · 炸炉率 -${c * 2}%`;
      }
      if (tid === 'spark_seal' && pill.sparkShield) return '余温护盾就绪 · 下次有险催炼炸炉率减半';
      if (tid === 'yin_yang_fan') {
        if (pill.yinYangFlipped) return '本炉已翻药性（限 1 次）';
        if (pill.nature === 'warm' || pill.nature === 'cool') return '可手动翻转药性并提药力 +15%';
        return '平性丹不可翻转';
      }
      if (tid === 'frost_core' && pill.nature === 'cool') {
        return `已触发 ${pill.frostCoreCount || 0}/5 次 · 连稳 ${pill.frostCoreStreak || 0}/2 步`;
      }
      if (tid === 'spirit_mold' && pill.craftKind) {
        return `器灵 ${pill.spiritMoldStacks || 0}/4 层${(pill.spiritMoldStacks || 0) >= 3 ? '（收丹药力+25%·免1伤痕）' : ''}`;
      }
    }
    if (tid === 'broker_scale' && state.tomorrowMarket) {
      return `明日预告：${state.tomorrowMarket.text}`;
    }
    if (tid === 'vip_token') {
      return state.vipTokenRepDay === state.day ? '每日多 1 豪客（+15%）· 今日额外名望已领' : '每日多 1 豪客（+15%）· 热/寒/丹器成交 +1 名望待领';
    }
    if (tid === 'seal_ledger') {
      const cnt = (state.rack || []).filter(p => p && (p.turn || 1) >= 18).length;
      return `展架 18 转+ 共 ${cnt} 枚 · 切日茶水费 ${Math.min(1200, cnt * 300)} 文`;
    }
    if (tid === 'gold_plaque') {
      return state.goldPlaqueRepDay === state.day ? '今日 18 转+ 额外名望已领' : '今日首笔 18 转+ 成交额外 +1 名望待领';
    }
    if (tid === 'guest_ledger') {
      return state.guestLedgerRerollDay === state.day ? '普通客门槛 -2 转 · 今日免费刷新已用' : '普通客门槛 -2 转 · 今日免费刷新货单待用';
    }
    return '';
  }

  function toolBadgeCount(tid, pill = state.furnace) {
    if (pill && !pill.ended) {
      const used = pill.toolUses || {};
      if (tid === 'seal' || tid === 'phoenix' || tid === 'guard_casket') return Math.max(0, 2 - (used[tid] || 0));
      if (tid === 'hearth_pin') return (pill.refineCount || 0) < 5 ? (5 - (pill.refineCount || 0)) : '-15%';
      if (tid === 'pulse_ring') return (pill.turn || 1) < 20 ? '-40%' : '-16%';
      if (tid === 'repair') return Math.max(0, pill.repairSteps || 0);
      if (tid === 'chain' && (pill.successChain || 0) % 2 === 1) return '1/2';
      if (tid === 'still_incense' && pill.stillDamp) return '蓄';
      if (tid === 'reverse_fire' && pill.pendingReverseFire) return '蓄';
      if (tid === 'broken_link' && pill.brokenLinkBoost) return '蓄';
      if (tid === 'scorch_seal' && (pill.scars || 0) > 0) return `${Math.min(4, pill.scars)}/4`;
      if (tid === 'fissure_cone') {
        const p = computeProbs(pill);
        const pct = p.available && !p.safeRun ? Math.round((p.risk.explode || 0) * 100) : 0;
        return pct > 0 ? `+${pct}%` : null;
      }
      if (tid === 'risk_ruler' && pill.yuanNode >= 1 && (pill.yuanPool || 0) >= 400) return '就绪';
      if (tid === 'ignite_pearl' && canUseRitual() && !pill.ritualSafe && pill.turn >= 9) return '赌';
      if (tid === 'pattern_tray' && (pill.safeBuffer || 0) > 0) return pill.safeBuffer;
      if (tid === 'ember_scale' && (pill.emberScaleStacks || 0) > 0) return `${Math.min(2, pill.emberScaleStacks)}/2`;
      if (tid === 'talisman_bell' && (pill.ritualCharge || 0) > 0) return `-${Math.min(getRitualChargeMax(state), pill.ritualCharge) * 2}%`;
      if (tid === 'spark_seal' && pill.sparkShield) return '盾';
      if (tid === 'yin_yang_fan' && !pill.yinYangFlipped && (pill.nature === 'warm' || pill.nature === 'cool')) return '翻';
      if (tid === 'frost_core' && pill.nature === 'cool') return `${pill.frostCoreCount || 0}/5`;
      if (tid === 'spirit_mold' && pill.craftKind && (pill.spiritMoldStacks || 0) > 0) return `${pill.spiritMoldStacks}/4`;
    }
    if (tid === 'guest_ledger' && state.guestLedgerRerollDay !== state.day) return '免';
    if (tid === 'gold_plaque' && state.goldPlaqueRepDay !== state.day) return '望';
    if (tid === 'pattern_tray' && (state.nextRiskBuffer || 0) > 0) return '护';
    if (tid === 'ash_box' && ((state.ashCarry || 0) > 0 || state.ashTurnCarry)) return '蓄';
    if (tid === 'consign_plate' && state.scentSaleDay !== state.day && (state.rack || []).some(p => p && p.scented && p.collectedDay < state.day)) return '香';
    if (tid === 'material_pouch') {
      if ((state.pouchRiskStacks || 0) > 0) return `${state.pouchRiskStacks}/5`;
      if ((state.regularDiscountCharges || 0) > 0) return `券${state.regularDiscountCharges}`;
    }
    if (tid === 'stock_talisman') {
      if ((state.talismanPotencyStacks || 0) > 0) return `${state.talismanPotencyStacks}/5`;
      if ((state.heavyDiscountCharges || 0) > 0) return `券${state.heavyDiscountCharges}`;
    }
    if (tid === 'client_contract' && (state.clientContractStacks || 0) > 0) return `${state.clientContractStacks}/4`;
    if (tid === 'market_tag' && (state.marketTagSales || 0) > 0) return state.marketTagSales >= 6 ? '+6' : `${state.marketTagSales}/6`;
    return null;
  }

  function isToolReady(tid, pill = state.furnace) {
    if (pill && !pill.ended) {
      const used = pill.toolUses || {};
      if (tid === 'chain' && (pill.successChain || 0) % 2 === 1) return true;
      if (tid === 'still_incense' && pill.stillDamp) return true;
      if (tid === 'reverse_fire' && pill.pendingReverseFire) return true;
      if (tid === 'broken_link' && pill.brokenLinkBoost) return true;
      if (tid === 'repair' && (pill.repairSteps || 0) > 0) return true;
      if (tid === 'scorch_seal' && (pill.scars || 0) > 0) return true;
      if (tid === 'fissure_cone') {
        const p = computeProbs(pill);
        if (p.available && !p.safeRun && (p.risk.explode || 0) > 0) return true;
      }
      if (tid === 'risk_ruler' && pill.yuanNode >= 1 && (pill.yuanPool || 0) >= 400) return true;
      if (tid === 'ignite_pearl' && canUseRitual() && !pill.ritualSafe && pill.turn >= 9) return true;
      if (tid === 'pattern_tray' && (pill.safeBuffer || 0) > 0) return true;
      if (tid === 'ember_scale' && (pill.emberScaleStacks || 0) > 0) return true;
      if (tid === 'spark_seal' && pill.sparkShield) return true;
      if (tid === 'yin_yang_fan' && !pill.yinYangFlipped && (pill.nature === 'warm' || pill.nature === 'cool')) return true;
      if (tid === 'spirit_mold' && pill.craftKind && (pill.spiritMoldStacks || 0) >= 3) return true;
    }
    if (tid === 'guest_ledger' && state.guestLedgerRerollDay !== state.day) return true;
    if (tid === 'pattern_tray' && (state.nextRiskBuffer || 0) > 0) return true;
    if (tid === 'ash_box' && ((state.ashCarry || 0) > 0 || state.ashTurnCarry)) return true;
    if (tid === 'consign_plate' && state.scentSaleDay !== state.day && (state.rack || []).some(p => p && p.scented && p.collectedDay < state.day)) return true;
    if (tid === 'market_tag' && (state.marketTagSales || 0) >= 6) return true;
    return false;
  }

  function renderModalEquippedStripHtml(opts = {}) {
    const allowPawn = !!opts.allowPawn;
    const slotCount = Math.max(2, Math.min(6, state.slots || 3));
    const counterCap = getCounterToolSlots(state);
    const counter = getCounterTools();
    const reserve = getReserveTools();
    if ((!state.equipped || state.equipped.length === 0) && counter.length === 0 && reserve.length === 0) {
      return `<div class="fs-modal-owned-strip is-empty">携炉 ${0}/${slotCount} 槽 · 前堂 0/${counterCap} 槽 · 备匣 0/${RESERVE_SLOTS} 格</div>`;
    }
    const renderChip = (tid, zone = 'equipped') => {
      const isReserve = zone === 'reserve';
      const isCounter = zone === 'counter';
      const def = TOOL_DEFS.find(t => t.id === tid);
      const live = isReserve ? '备匣暂存（未生效）' : toolLiveStatus(tid);
      const badge = isReserve ? null : toolBadgeCount(tid);
      const pawnPrice = allowPawn ? getToolPawnPrice(tid) : 0;
      const tip = `${isCounter ? '[前堂] ' : ''}${def?.name || tid}${live ? `（${live}）` : ''}：${def?.description || ''}`;
      return `
        <span class="fs-modal-owned-chip ${isReserve ? 'is-reserve' : ''}" title="${esc(tip)}">
          <img src="${toolImagePath(tid)}" alt="" />
          <span>${isCounter ? '堂·' : ''}${esc(def?.name || tid)}</span>
          ${badge !== null ? `<em class="fs-num">${esc(String(badge))}</em>` : ''}
          ${allowPawn ? `<button type="button" class="fs-modal-owned-pawn fs-num" data-shop-pawn-tool="${tid}" title="典当换取 ${pawnPrice} 文">当+${pawnPrice}</button>` : ''}
        </span>
      `;
    };
    return `
      <div class="fs-modal-owned-strip" aria-label="当前携炉、前堂与备匣法器">
        <span class="fs-modal-owned-label fs-num">携炉 ${state.equipped.length}/${slotCount} · 前堂 ${counter.length}/${counterCap}${reserve.length > 0 ? ` · 备匣 ${reserve.length}/${RESERVE_SLOTS}` : ''}</span>
        <div class="fs-modal-owned-list">
          ${state.equipped.map(tid => renderChip(tid, 'equipped')).join('')}
          ${counter.map(tid => renderChip(tid, 'counter')).join('')}
          ${reserve.map(tid => renderChip(tid, 'reserve')).join('')}
        </div>
      </div>
    `;
  }

  function renderFurnaceToolRailHtml() {
    const reserve = getReserveTools();
    if ((!state.equipped || state.equipped.length === 0) && reserve.length === 0) return '';
    const slotCount = Math.max(2, Math.min(6, state.slots || 3));
    const isDense = slotCount >= 5;
    const triggeredSet = new Set(state.lastTriggeredTools || []);
    const activeEqIdx = selectedToolId ? state.equipped.indexOf(selectedToolId) : -1;
    const activeResIdx = selectedToolId && activeEqIdx < 0 ? reserve.indexOf(selectedToolId) : -1;
    const activeZone = activeEqIdx >= 0 ? 'equipped' : activeResIdx >= 0 ? 'reserve' : '';
    const activeDef = activeZone ? TOOL_DEFS.find(t => t.id === selectedToolId) : null;
    const activeLive = activeZone === 'equipped' ? toolLiveStatus(selectedToolId) : '';
    const schoolName = activeDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[activeDef.id]] || '通用') : '';
    const activeTierLabel = activeDef ? (TOOL_TIER_LABELS[activeDef.tier] || '普通') : '';
    const activePawnPrice = activeDef ? getToolPawnPrice(activeDef.id) : 0;

    let swapSectionHtml = '';
    if (activeDef && activeZone === 'reserve') {
      if (isCounterTool(activeDef.id)) {
        const counter = getCounterTools();
        swapSectionHtml = counter.length < getCounterToolSlots(state)
          ? `<div class="fs-tool-swap-box"><button type="button" class="fs-btn-sm fs-btn-gold" data-equip-reserve-idx="${activeResIdx}">安放至前堂（有空槽）</button></div>`
          : `<div class="fs-tool-swap-box"><div class="fs-tool-swap-title">此为前堂器械，请切至前堂更换摆件槽。</div></div>`;
      } else if (state.equipped.length < slotCount) {
        swapSectionHtml = `
          <div class="fs-tool-swap-box">
            <button type="button" class="fs-btn-sm fs-btn-gold" data-equip-reserve-idx="${activeResIdx}">直接安驻炉旁（有空槽）</button>
          </div>
        `;
      } else {
        const candidates = state.equipped.map((eqId, eqIdx) => ({
          eqId,
          eqIdx,
          def: TOOL_DEFS.find(t => t.id === eqId),
          impact: simulateFurnaceSwapImpact(eqIdx, activeDef.id)
        }));
        swapSectionHtml = `
          <div class="fs-tool-swap-box">
            <div class="fs-tool-swap-title">选择要换下的常驻法器（实时预演）：</div>
            <div class="fs-tool-swap-list">
              ${candidates.map(c => `
                <button type="button" class="fs-tool-swap-row is-${c.impact.tone} ${c.impact.recommended ? 'is-rec' : ''}" data-swap-eq-idx="${c.eqIdx}" data-swap-res-idx="${activeResIdx}">
                  <img src="${toolImagePath(c.eqId)}" alt="" />
                  <span class="fs-tool-swap-info">
                    <strong>${esc(c.def?.name || c.eqId)}${c.impact.recommended ? '<em class="fs-swap-rec-tag">推荐换下</em>' : ''}</strong>
                    <small class="fs-swap-impact is-${c.impact.tone}">${esc(c.impact.text)}</small>
                  </span>
                  <span class="fs-tool-swap-go">换下</span>
                </button>
              `).join('')}
            </div>
          </div>
        `;
      }
    } else if (activeDef && activeZone === 'equipped') {
      const storeBtn = reserve.length < RESERVE_SLOTS
        ? `<button type="button" class="fs-btn-xs" data-store-equipped-idx="${activeEqIdx}">收入备匣（${reserve.length}/${RESERVE_SLOTS}）</button>`
        : '';
      const resCandidates = reserve
        .map((resId, resIdx) => ({
          resId,
          resIdx,
          def: TOOL_DEFS.find(t => t.id === resId),
          impact: simulateFurnaceSwapImpact(activeEqIdx, resId)
        }))
        .filter(c => !isCounterTool(c.resId));
      swapSectionHtml = `
        <div class="fs-tool-swap-box">
          ${storeBtn ? `<div class="fs-tool-swap-quick">${storeBtn}</div>` : ''}
          ${resCandidates.length > 0 ? `
            <div class="fs-tool-swap-title">与备匣法器互换（实时预演）：</div>
            <div class="fs-tool-swap-list">
              ${resCandidates.map(c => `
                <button type="button" class="fs-tool-swap-row is-${c.impact.tone} ${c.impact.recommended ? 'is-rec' : ''}" data-swap-eq-idx="${activeEqIdx}" data-swap-res-idx="${c.resIdx}">
                  <img src="${toolImagePath(c.resId)}" alt="" />
                  <span class="fs-tool-swap-info">
                    <strong>换上：${esc(c.def?.name || c.resId)}</strong>
                    <small class="fs-swap-impact is-${c.impact.tone}">${esc(c.impact.text)}</small>
                  </span>
                  <span class="fs-tool-swap-go">互换</span>
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    return `
      <div class="fs-tool-rail-wrap" id="fsFurnaceToolRailWrap">
        <div class="fs-furnace-tool-rail ${isDense ? 'is-dense' : ''}" id="fsFurnaceToolRail" aria-label="炉前法器栏（常驻 ${state.equipped.length}/${slotCount}，备匣 ${reserve.length}/${RESERVE_SLOTS}）">
          ${Array.from({ length: slotCount }, (_, idx) => {
            const tid = state.equipped[idx];
            if (!tid) {
              return `<div class="fs-rail-slot is-empty" data-drop-zone="equipped" data-drop-idx="${idx}" title="空法器槽（可从备匣安驻，或前堂扩建增槽）"><span>空</span></div>`;
            }
            const def = TOOL_DEFS.find(t => t.id === tid);
            const left = toolBadgeCount(tid);
            const ready = isToolReady(tid);
            const selected = selectedToolId === tid;
            const live = toolLiveStatus(tid);
            const fullTitle = `${def?.name || tid}${live ? `（${live}）` : ''}：${def?.description || ''}`;
            return `
              <button type="button" draggable="true" data-drag-zone="equipped" data-drag-idx="${idx}" class="fs-rail-slot fs-mini-tool ${triggeredSet.has(tid) ? 'is-triggered' : ''} ${ready ? 'is-ready' : ''} ${selected ? 'is-selected' : ''}" data-tool-id="${tid}" title="${esc(fullTitle)}" aria-label="${esc(fullTitle)}" aria-expanded="${selected}">
                <img src="${toolImagePath(tid)}" alt="" draggable="false" />
                <span class="fs-rail-slot-name">${esc(toolShortLabel(def?.name || tid))}</span>
                ${left === null ? '' : `<em class="fs-mini-tool-count fs-num">${left}</em>`}
              </button>
            `;
          }).join('')}
          <div class="fs-rail-divider" aria-hidden="true"><span>备匣</span></div>
          ${Array.from({ length: RESERVE_SLOTS }, (_, rIdx) => {
            const tid = reserve[rIdx];
            if (!tid) {
              return `<div class="fs-rail-slot is-reserve is-empty" data-drop-zone="reserve" data-drop-idx="${rIdx}" title="空备匣格（暂存法器用，备匣内不生效）"><span>备</span></div>`;
            }
            const def = TOOL_DEFS.find(t => t.id === tid);
            const selected = selectedToolId === tid;
            const fullTitle = `[备匣·未生效] ${def?.name || tid}：${def?.description || ''}`;
            return `
              <button type="button" draggable="true" data-drag-zone="reserve" data-drag-idx="${rIdx}" class="fs-rail-slot fs-mini-tool is-reserve ${selected ? 'is-selected' : ''}" data-tool-id="${tid}" title="${esc(fullTitle)}" aria-label="${esc(fullTitle)}" aria-expanded="${selected}">
                <img src="${toolImagePath(tid)}" alt="" draggable="false" />
                <span class="fs-rail-slot-name">${esc(toolShortLabel(def?.name || tid))}</span>
                <em class="fs-rail-reserve-tag">备</em>
              </button>
            `;
          }).join('')}
          <span class="fs-rail-slot-count fs-num" aria-hidden="true">${state.equipped.length}/${slotCount}·备${reserve.length}</span>
        </div>
        <div class="fs-drag-preview" id="fsToolDragPreview" aria-live="polite" hidden></div>
        ${activeDef ? `
          <div class="fs-tool-popover" id="fsToolPopover" role="dialog" aria-label="法器说明与换阵">
            <header class="fs-tool-pop-head">
              <img src="${toolImagePath(activeDef.id)}" alt="" />
              <div>
                <strong>${esc(activeDef.name)}</strong>
                <em class="fs-note-seal ${activeZone === 'reserve' ? 'is-reserve-seal' : ''}">${activeZone === 'reserve' ? '备匣·未生效' : '常驻生效'}</em>
                <em class="fs-note-seal">${esc(schoolName)}</em>
                <em class="fs-note-seal fs-tier-${esc(activeDef.tier || 'common')}">${esc(activeTierLabel)}</em>
              </div>
              <button type="button" class="fs-btn-xs" id="btnCloseToolPopover" aria-label="关闭法器说明">×</button>
            </header>
            <p>${esc(activeDef.description)}</p>
            ${activeLive ? `<div class="fs-tool-pop-live">当前状态：${esc(activeLive)}</div>` : ''}
            ${swapSectionHtml}
            <div class="fs-tool-pop-foot">
              <span class="fs-num">估价 ${getToolBasePrice(activeDef.id)} 文</span>
              <button type="button" class="fs-btn-xs fs-pawn-btn" id="btnPawnTool" data-pawn-tool="${activeDef.id}">典当法器 (+${activePawnPrice}文)</button>
            </div>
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
            const req = getFinalRequirements(state);
            if (req.requireCraft && !pill.craftKind) {
              targetGapLine = '终考须交丹器（当前炉内为普通丹药）';
            } else if (req.requiredNature && pill.nature !== req.requiredNature) {
              targetGapLine = `终考须交${natureName(req.requiredNature)}丹药（当前为${natureName(pill.nature) || '平性'}）`;
            } else if (req.cleanOrPotency && (pill.scars || 0) > 0) {
              const cleanDiff = Math.max(0, req.cleanOrPotency - pillPotency(pill));
              targetGapLine = `带伤痕须宗师药力达标：药力差 ${cleanDiff}`;
            } else {
              const turnDiff = Math.max(0, req.minTurn - (pill.turn || 1));
              const potDiff = Math.max(0, req.minPotency - pillPotency(pill));
              targetGapLine = `距长生仙丹（任一达标）：差 ${turnDiff} 转 或 药力差 ${potDiff}`;
            }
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
    const availableCrafts = (state.furnaceType === 'artificer' || state.upgrades.channel >= 2 || state.day >= 5) ? (Crafts?.defs || []) : [];
    const selected = getPrimerDef(state.selectedPrimer);
    const heavyLocked = state.day < 4;
    const showMarket = stage2Plus;
    const activeTab = availableCrafts.length > 0 && state.primerTab === 'craft' ? 'craft' : 'pill';
    const regCost = effectivePrimerPrice(selected, 'regular');
    const grassUsed = state.freeGrassUsedDay === state.day;
    const isBroke = state.coins < regCost;
    const rankForHeavy = clampExamRank(state.examRank || 0);
    const heavyFlatLeft = Math.max(0, (rankForHeavy >= 2 ? 1 : 2) - (state.heavyStartsToday || 0));
    const heavySurchargePct = rankForHeavy >= 2
      ? 40 * Math.max(0, state.heavyStartsToday || 0)
      : 30 * Math.max(0, (state.heavyStartsToday || 0) - 1);
    const showDay1Gift = state.day === 2 && !state.day1AdToolClaimed && !state.finished;
    const activeDemands = state.customers.filter(c => !c.fulfilled && !c.breached && c.kind !== 'notice');
    const demandSummaryText = (() => {
      if (!showMarket || activeDemands.length === 0) return '';
      const tags = [];
      for (const c of activeDemands) {
        let tag = '';
        if (c.kind === 'final') tag = '终考仙丹';
        else if (c.kind === 'treasure') tag = c.isToolShop ? '法器行商' : ((c.minTurn || 1) > 1 ? `换宝 ${c.minTurn}转+` : '换宝');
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
              <button type="button" class="${tierForPrimer === 'heavy' ? 'is-active' : ''}" data-tier-pick="heavy" ${heavyLocked ? 'disabled' : ''}>${heavyLocked ? '灵材（第4天开放）' : `灵材 · 10转起${heavySurchargePct > 0 ? ` (+${heavySurchargePct}%)` : ''}`}</button>
            </div>
            <div class="fs-tier-note fs-num">${heavyLocked ? '第 4 天起开放灵材' : `提药力上限 · 今日余 ${heavyFlatLeft} 次平价`}</div>
          </div>
        ` : ''}
        ${activeTab === 'craft' ? '<div class="fs-stock-market-note">丹器可交 [收丹器] 掌柜、任意丹或高转客求</div>' : ''}
        ${(() => {
          const discHints = [];
          if (hasTool('material_scale')) discHints.push('工料秤 75折');
          if (activeTab === 'pill' && tierForPrimer === 'regular' && (state.regularDiscount || 0) > 0) {
            discHints.push(`余料囊 -${state.regularDiscount}钱（余${state.regularDiscountCharges || 1}次）`);
          }
          if (activeTab === 'pill' && tierForPrimer === 'heavy' && (state.heavyDiscount || 0) > 0) {
            discHints.push(`进货符 -${state.heavyDiscount}钱（余${state.heavyDiscountCharges || 1}次）`);
          }
          return discHints.length > 0 ? `<div class="fs-stock-market-note fs-num">法器折抵：${esc(discHints.join(' · '))}</div>` : '';
        })()}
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
                  <small class="fs-num">${cost === 0 ? '赠引 0钱' : `${cost}钱${disc ? `（券-${disc}）` : ''}`}${!isCraft && def.potencyMult > 1 ? ` · 药力+${Math.round((def.potencyMult - 1) * 100)}%` : ''}</small>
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
            <button type="button" class="fs-btn-sm ${heldPrimer?.useCredit ? 'is-held' : ''}" id="btnHoldCredit" ${(state.creditUsesToday || 0) >= 2 || isBrewing ? 'disabled' : ''}>
              ${(state.creditUsesToday || 0) >= 2 ? '今日赊账已达上限（2 次）' : '赊药材（记账 50 文）'}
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
              const rMax = getRitualChargeMax(state);
              const rCharge = Math.min(rMax, Math.max(0, item.ritualCharge || 0));
              return `
                <button type="button" class="fs-pill-slot ${idx === selIdx ? 'is-selected' : ''} ${isFinal ? 'is-final-pill' : ''}" data-select-rack="${idx}" ${isFinal ? 'title="长生仙丹 · 已护持（防误卖）"' : ''}>
                  <canvas class="fs-rack-thumb" data-pill-canvas="${idx}" width="64" height="64"></canvas>
                  <strong class="fs-num">${item.turn}转</strong>
                  <small class="fs-num">${pillPotency(item)}</small>
                  ${!item.craftKind ? `<small class="fs-ritual-tag fs-num ${rCharge >= rMax ? 'is-full' : ''}">符 ${rCharge}/${rMax}</small>` : ''}
                  ${isFinal ? '<small class="fs-final-tag">仙丹</small>' : ''}
                  ${hasMatch ? '<i class="fs-match-dot" title="匹配今日客求"></i>' : ''}
                </button>
              `;
            }).join('')}
          </div>
          ${selItem ? `
            <div class="fs-stock-selection">
              <div class="fs-sel-head">
                <strong>${esc(selItem.name)} · ${selItem.turn}转 · 药力 ${pillPotency(selItem)}${!selItem.craftKind ? ` · 符 ${Math.min(getRitualChargeMax(state), Math.max(0, selItem.ritualCharge || 0))}/${getRitualChargeMax(state)}` : ''}</strong>
                <button type="button" class="fs-btn-xs" id="btnClearRackSel" aria-label="取消选中">×</button>
              </div>
              ${isFinalQualified(selItem) ? `
                <div class="fs-match-line">长生仙丹 · 已护持（防误卖）</div>
                <button type="button" class="fs-btn-gold fs-btn-sm" id="btnEarlyFinalSubmitCard" style="width:100%;">${state.day < 21 ? '提前献丹通关' : '献丹通关'}</button>
              ` : ''}
              ${canReforgePill(selItem) ? `
                <button type="button" class="fs-btn-jade fs-btn-sm" id="btnReforgeRackPill" data-reforge-rack="${selIdx}" style="width:100%;margin-bottom:6px;">回炉续炼（保留当前转数与炉符）</button>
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
          ${showMarket ? `<div class="fs-stock-market" id="fsStockMarketBar" title="${esc(state.market.detail || state.market.text)}">今日行情：${esc(state.market.text)}${hasTool('broker_scale') && state.tomorrowMarket ? `<span class="fs-tomorrow-market" style="color:var(--muted);font-weight:600;"> · 明日预告：${esc(state.tomorrowMarket.text)}</span>` : ''}</div>` : ''}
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
      if ((state.furnace && !state.furnace.ended) || (state.creditUsesToday || 0) >= 2) return;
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

    document.getElementById('btnReforgeRackPill')?.addEventListener('click', () => {
      reforgePill(selectedRackIndex);
    });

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
        ${hasTool('yin_yang_fan') && !pill.yinYangFlipped && (pill.nature === 'warm' || pill.nature === 'cool') ? `<button type="button" class="fs-btn-sm" id="btnFlipNature">阴阳扇 · 翻药性（转${pill.nature === 'warm' ? '寒' : '热'}）</button>` : ''}
      ` : `
        <button type="button" class="${(pill.safeBuffer > 0 || (canUseRitual() && pill.ritualSafe === 0)) && pill.turn < 100 ? 'fs-btn-gold' : 'fs-btn-primary'} fs-fire-btn ${holdRefineActive ? 'is-holding' : ''} ${state.tutorial?.active && state.tutorial.step === '1B' ? 'is-tut-focus' : ''}" id="btnRefine" ${pill.turn >= 100 ? 'disabled' : ''}>
          ${pill.turn >= 100 ? '百转已成' : pill.safeBuffer > 0 ? `安全连催 · 剩${pill.safeBuffer}` : pill.ritualSafe > 0 ? `免炸冲刺 · 剩${pill.ritualSafe}` : canUseRitual() ? '开启免炸冲刺' : '催 炼'}
        </button>
        <div class="fs-empty-hearth-note" id="holdRefineHint" ${!holdRefineActive && (state.uiHints?.holdUses || 0) >= 3 ? 'hidden' : ''}>${holdRefineActive ? '连催中 · 遇变即停' : '按住可连催'}</div>
        ${hasTool('yin_yang_fan') && !pill.yinYangFlipped && (pill.nature === 'warm' || pill.nature === 'cool') ? `<button type="button" class="fs-btn-sm" id="btnFlipNature">阴阳扇 · 翻药性（转${pill.nature === 'warm' ? '寒' : '热'}）</button>` : ''}
        ${hasTool('ignite_pearl') && canUseRitual() && !pill.ritualSafe && pill.turn >= 9 && probs.available && riskExplode >= 0.3 ? '<button type="button" class="fs-btn-sm" id="btnWagerRefine">引爆珠 · 燃符赌炼</button>' : ''}
      `) : (() => {
        if (extremeBroke) {
          return `<button type="button" class="fs-broke-end-btn" id="btnBrokeEndDay">今日已无本钱起炉，请点「敲铃打烊」明日领免费草再战</button>`;
        }
        const ls = state.lastStart;
        const lsDef = ls && ls.tier !== 'free_grass' ? getPrimerDef(ls.primerId) : null;
        const canRepeat = !heldPrimer && ls && lsDef && isTutorialStageAtLeast2() &&
          (ls.tier !== 'heavy' || (!lsDef.isCraft && state.day >= 4));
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
    const hasToolRail = !!((state.equipped && state.equipped.length > 0) || getReserveTools().length > 0);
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
    document.getElementById('btnFlipNature')?.addEventListener('click', flipPillNature);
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
    const dragPreviewEl = document.getElementById('fsToolDragPreview');
    const hideDragPreview = () => {
      if (dragPreviewEl) {
        dragPreviewEl.hidden = true;
        dragPreviewEl.textContent = '';
      }
      main.querySelectorAll('#fsFurnaceToolRail .is-drop-target').forEach(el => el.classList.remove('is-drop-target'));
    };
    main.querySelectorAll('#fsFurnaceToolRail [data-drag-zone]').forEach(slotEl => {
      slotEl.addEventListener('dragstart', e => {
        const zone = slotEl.dataset.dragZone;
        const idx = Number(slotEl.dataset.dragIdx);
        const tid = slotEl.dataset.toolId;
        dragToolState = { zone, index: idx, id: tid };
        slotEl.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', `${zone}:${idx}`);
        }
      });
      slotEl.addEventListener('dragend', () => {
        slotEl.classList.remove('is-dragging');
        dragToolState = null;
        hideDragPreview();
      });
    });
    main.querySelectorAll('#fsFurnaceToolRail [data-drag-zone], #fsFurnaceToolRail [data-drop-zone]').forEach(targetEl => {
      targetEl.addEventListener('dragover', e => {
        if (!dragToolState) return;
        const tZone = targetEl.dataset.dragZone || targetEl.dataset.dropZone;
        const tIdx = Number(targetEl.dataset.dragIdx ?? targetEl.dataset.dropIdx);
        if (!tZone || tZone === dragToolState.zone) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        main.querySelectorAll('#fsFurnaceToolRail .is-drop-target').forEach(el => {
          if (el !== targetEl) el.classList.remove('is-drop-target');
        });
        targetEl.classList.add('is-drop-target');
        if (dragPreviewEl) {
          const reserve = getReserveTools();
          let previewText = '';
          if (dragToolState.zone === 'reserve' && tZone === 'equipped') {
            if (tIdx < state.equipped.length) {
              const outDef = TOOL_DEFS.find(t => t.id === state.equipped[tIdx]);
              const inDef = TOOL_DEFS.find(t => t.id === dragToolState.id);
              const imp = simulateFurnaceSwapImpact(tIdx, dragToolState.id);
              previewText = `松手互换：${inDef?.name || ''} 换下 ${outDef?.name || ''} · ${imp.text}`;
            } else {
              const inDef = TOOL_DEFS.find(t => t.id === dragToolState.id);
              previewText = `松手安驻：${inDef?.name || ''} 放入空炉槽`;
            }
          } else if (dragToolState.zone === 'equipped' && tZone === 'reserve') {
            if (tIdx < reserve.length) {
              const inDef = TOOL_DEFS.find(t => t.id === reserve[tIdx]);
              const outDef = TOOL_DEFS.find(t => t.id === dragToolState.id);
              const imp = simulateFurnaceSwapImpact(dragToolState.index, reserve[tIdx]);
              previewText = `松手互换：${inDef?.name || ''} 换下 ${outDef?.name || ''} · ${imp.text}`;
            } else {
              const outDef = TOOL_DEFS.find(t => t.id === dragToolState.id);
              previewText = `松手收入备匣：${outDef?.name || ''}（备匣内不生效）`;
            }
          }
          if (previewText) {
            dragPreviewEl.textContent = previewText;
            dragPreviewEl.hidden = false;
          }
        }
      });
      targetEl.addEventListener('dragleave', () => {
        targetEl.classList.remove('is-drop-target');
      });
      targetEl.addEventListener('drop', e => {
        if (!dragToolState) return;
        const tZone = targetEl.dataset.dragZone || targetEl.dataset.dropZone;
        const tIdx = Number(targetEl.dataset.dragIdx ?? targetEl.dataset.dropIdx);
        if (!tZone || tZone === dragToolState.zone) return;
        e.preventDefault();
        const src = dragToolState;
        dragToolState = null;
        hideDragPreview();
        const reserve = getReserveTools();
        if (src.zone === 'reserve' && tZone === 'equipped') {
          if (tIdx < state.equipped.length) swapEquippedWithReserve(tIdx, src.index);
          else equipFromReserve(src.index);
        } else if (src.zone === 'equipped' && tZone === 'reserve') {
          if (tIdx < reserve.length) swapEquippedWithReserve(src.index, tIdx);
          else storeToReserve(src.index);
        }
      });
    });
    document.getElementById('btnCloseToolPopover')?.addEventListener('click', () => {
      selectedToolId = null;
      render();
    });
    main.querySelectorAll('[data-equip-reserve-idx]').forEach(btn => {
      btn.addEventListener('click', () => equipFromReserve(Number(btn.dataset.equipReserveIdx)));
    });
    main.querySelectorAll('[data-store-equipped-idx]').forEach(btn => {
      btn.addEventListener('click', () => storeToReserve(Number(btn.dataset.storeEquippedIdx)));
    });
    main.querySelectorAll('[data-swap-eq-idx][data-swap-res-idx]').forEach(btn => {
      btn.addEventListener('click', () => swapEquippedWithReserve(Number(btn.dataset.swapEqIdx), Number(btn.dataset.swapResIdx)));
    });
    document.getElementById('btnPawnTool')?.addEventListener('click', e => {
      const tid = e.currentTarget.dataset.pawnTool;
      if (!tid || !ownsTool(tid)) return;
      clearToast();
      modal = { type: 'confirm-pawn-tool', toolId: tid };
      renderModal();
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
    const showMarket = isTutorialStageAtLeast2();
    const upgradeAlert = hasAffordableUpgrade() || isStep5HintActive();
    if (selectedCounterPillIdx >= state.rack.length) selectedCounterPillIdx = -1;
    const selectedDeskPill = selectedCounterPillIdx >= 0 ? state.rack[selectedCounterPillIdx] : null;

    const focusGuest = state.tutorial?.active && !selectedGuestId && !selectedDeskPill
      ? unserved.find(c => (state.tutorial.step === '4' && c.kind === 'treasure') ||
          (state.tutorial.step === '6' && c.kind === 'milestone')) : null;

    let currentGuest = unserved.find(c => c.cid === focusedGuestId) || null;
    if (!currentGuest) {
      currentGuest = focusGuest || unserved[0] || null;
      focusedGuestId = currentGuest ? currentGuest.cid : null;
    }

    const activeGuest = selectedGuestId ? (unserved.find(c => c.cid === selectedGuestId) || null) : null;
    if (selectedGuestId && !activeGuest) selectedGuestId = null;

    const activeGuestMatches = activeGuest
      ? state.rack.map((item, i) => ({ item, i })).filter(x => matchCustomerForPill(activeGuest, x.item))
      : [];
    const currentGuestMatches = currentGuest
      ? state.rack.map((item, i) => ({ item, i })).filter(x => matchCustomerForPill(currentGuest, x.item))
      : [];
    let currentBestMatch = null;
    if (currentGuest && selectedDeskPill && matchCustomerForPill(currentGuest, selectedDeskPill)) {
      currentBestMatch = { item: selectedDeskPill, i: selectedCounterPillIdx };
    } else if (currentGuest && currentGuestMatches.length > 0) {
      currentBestMatch = currentGuestMatches.slice().sort((a, b) => pillMarketQuote(b.item, currentGuest) - pillMarketQuote(a.item, currentGuest))[0];
    }

    const banners = Array.isArray(state.banners) ? state.banners : [];
    const tutCounterBadge = currentTutorialBadge('demands');
    const isLeavingBeat = !!(counterDepartingGuest && counterTransitionPhase === 'leaving');
    const stageGuest = isLeavingBeat ? counterDepartingGuest : currentGuest;

    const queueChipText = (c, matchesDesk) => {
      if (!matchesDesk || !selectedDeskPill) return '';
      if (c.kind === 'final') return '可献丹';
      if (c.kind === 'treasure') return c.isToolShop ? '可抵价' : '换法器';
      return `+${pillMarketQuote(selectedDeskPill, c)}钱`;
    };

    const guestShortBadge = (c) => {
      if (c.kind === 'final') return '<em class="fs-queue-badge is-milestone">终</em>';
      if (c.kind === 'milestone') return '<em class="fs-queue-badge is-milestone">贵</em>';
      if (c.kind === 'treasure') return `<em class="fs-queue-badge is-treasure">${c.isToolShop ? '商' : '宝'}</em>`;
      if (c.isCraftBuyer || String(c.cid || '').startsWith('craft-buyer-')) return '<em class="fs-queue-badge is-craft">器</em>';
      return '';
    };

    const renderSingleDeskCard = () => {
      if (isLeavingBeat) {
        return '<div class="fs-empty-hearth-note is-beat">恭送来客，稍候下一位…</div>';
      }
      if (!currentGuest) {
        return '<div class="fs-empty-hearth-note">今日来客已悉数接待</div>';
      }
      const c = currentGuest;
      const hasRackMatch = currentGuestMatches.length > 0;
      const matchesDesk = !!(selectedDeskPill && matchCustomerForPill(c, selectedDeskPill));
      const isCraftBuyer = c.isCraftBuyer || String(c.cid || '').startsWith('craft-buyer-');
      const isTutTarget = c === focusGuest;
      const demandLine = c.kind === 'milestone'
        ? `${c.tag} · 贵客求丹`
        : c.kind === 'treasure'
          ? (c.isToolShop ? '现钱或好丹抵价选购法器' : `${c.minTurn}转+ · 以丹换法器`)
          : c.tag;

      let statusText = '药架暂无合意丹药';
      let ctaText = '';
      if (c.kind === 'treasure' && c.isToolShop) {
        statusText = selectedDeskPill ? `可抵 ${selectedDeskPill.turn}转丹 选购法器` : '现钱或好丹皆可抵价';
        ctaText = '查看货单';
      } else if (currentBestMatch) {
        const bonusTools = getSaleBonusToolNames(currentBestMatch.item, c);
        const bonusNote = bonusTools.length > 0
          ? ` · 含${bonusTools.slice(0, 2).join('·')}${bonusTools.length > 2 ? `等${bonusTools.length}器` : ''}加成`
          : '';
        statusText = `可接：${currentBestMatch.item.turn}转${currentBestMatch.item.craftKind ? '丹器' : '成丹'}${bonusNote}`;
        ctaText = c.kind === 'final'
          ? '献丹通关'
          : c.kind === 'treasure'
            ? `交${currentBestMatch.item.turn}转丹换法器`
            : `交${currentBestMatch.item.turn}转丹 +${pillMarketQuote(currentBestMatch.item, c)}钱`;
      }

      return `
        <div class="fs-counter-note-btn is-single-card ${c.kind === 'milestone' ? 'is-milestone' : c.kind === 'treasure' ? 'is-treasure' : c.kind === 'final' ? 'is-final-guest' : ''} ${hasRackMatch ? 'is-has-match' : ''} ${matchesDesk ? 'is-matches-desk-pill' : ''} ${selectedGuestId === c.cid ? 'is-selected' : ''} ${isTutTarget ? 'is-tut-focus' : ''}" data-guest-pick="${c.cid}" role="button" tabindex="0">
          <div class="fs-single-card-line1">
            <span class="fs-note-title-row">
              <strong>${esc(c.name)}</strong>
              ${c.kind === 'final' ? '<em class="fs-note-seal is-milestone">终考京使</em>' : c.kind === 'milestone' ? '<em class="fs-note-seal is-milestone">贵客</em>' : c.kind === 'treasure' ? `<em class="fs-note-seal is-treasure">${c.isToolShop ? '法器行商' : '换宝客'}</em>` : ''}
              ${isCraftBuyer ? '<em class="fs-note-seal is-craft">收丹器</em>' : ''}
            </span>
            <span class="fs-single-card-hint">${c.isToolShop ? '进店 ›' : '手书 ›'}</span>
          </div>
          <div class="fs-single-card-line2">${esc(demandLine)}</div>
          <div class="fs-single-card-line3">
            <span class="fs-single-card-status ${currentBestMatch || c.isToolShop ? 'is-ready' : ''}">${esc(statusText)}</span>
            ${ctaText ? `<button type="button" class="fs-single-quick-cta ${c.kind === 'treasure' ? 'is-gold' : ''}" data-quick-deal="${c.cid}" data-quick-pill-idx="${currentBestMatch ? currentBestMatch.i : -1}">${esc(ctaText)}</button>` : ''}
          </div>
        </div>
      `;
    };

    main.innerHTML = `
      <div class="fs-counter-shell">
        <img class="fs-counter-layer is-bg" src="assets/scene-entry/warm-cinnabar/counter-desktop-open.webp" alt="" draggable="false" />

        <div class="fs-counter-cast is-single">
          ${stageGuest ? `
            <button type="button" class="fs-cust-figure is-single ${selectedGuestId === stageGuest.cid ? 'is-selected' : ''} ${!isLeavingBeat && selectedDeskPill && matchCustomerForPill(stageGuest, selectedDeskPill) ? 'is-matches-desk-pill' : ''} ${isLeavingBeat ? 'is-leaving' : counterTransitionPhase === 'entering' ? 'is-entering' : ''}" data-guest-pick="${stageGuest.cid}" aria-label="查看来客：${esc(stageGuest.name)}">
              <img class="fs-cust-portrait" src="${esc(stageGuest.portrait)}" alt="${esc(stageGuest.name)}" draggable="false" />
            </button>
          ` : ''}
        </div>

        <img class="fs-counter-layer is-fg" src="assets/scene-entry/warm-cinnabar/counter-desktop-front.webp" alt="" draggable="false" />

        <div class="fs-counter-top">
          <div class="fs-counter-top-meta">
            ${showMarket ? `<div class="fs-market-line">今日行情：${esc(state.market.text)}${hasTool('broker_scale') && state.tomorrowMarket ? `<span class="fs-tomorrow-market" style="color:var(--muted);font-weight:600;"> · 明日预告：${esc(state.tomorrowMarket.text)}</span>` : ''}</div>` : ''}
            ${((state.equipped && state.equipped.length > 0) || getCounterTools().length > 0 || getReserveTools().length > 0) ? (() => {
              const slotCount = Math.max(2, Math.min(6, state.slots || 3));
              const counterCap = getCounterToolSlots(state);
              const counter = getCounterTools();
              const reserve = getReserveTools();
              const previewPill = selectedDeskPill || (currentGuest ? state.rack.find(item => matchCustomerForPill(currentGuest, item)) : null);
              return `
                <div class="fs-counter-tools-wrap" id="fsCounterToolsWrap">
                  <button type="button" class="fs-counter-tools-btn ${counterToolsOpen ? 'is-open' : ''}" id="btnCounterTools" aria-expanded="${counterToolsOpen}">
                    <span class="fs-num">前堂 ${counter.length}/${counterCap}</span>
                    <em class="fs-counter-tools-res fs-num">携炉 ${state.equipped.length}/${slotCount}</em>
                    ${reserve.length > 0 ? `<em class="fs-counter-tools-res fs-num">备匣${reserve.length}/${RESERVE_SLOTS}</em>` : ''}
                  </button>
                  ${counterToolsOpen ? `
                    <div class="fs-counter-tools-pop" id="fsCounterToolsPop" role="dialog" aria-label="前堂器械、携炉法器与备匣">
                      <header class="fs-counter-tools-head">
                        <strong class="fs-num">前堂器械（${counter.length}/${counterCap}）· 携炉（${state.equipped.length}/${slotCount}）· 备匣（${reserve.length}/${RESERVE_SLOTS}）</strong>
                        <button type="button" class="fs-btn-xs" id="btnCloseCounterTools" aria-label="关闭法器列表">×</button>
                      </header>
                      <div class="fs-counter-reserve-head fs-num">前堂摆件（${counter.length}/${counterCap} · 售丹与购料常驻生效，不占炼丹槽）</div>
                      ${counter.length === 0 ? `<div class="fs-counter-reserve-empty">暂无前堂器械，购得售丹或购料类器械时会自动安放于此。</div>` : `
                        <div class="fs-counter-tools-list">
                          ${counter.map((tid, idx) => {
                            const def = TOOL_DEFS.find(t => t.id === tid);
                            const live = toolLiveStatus(tid);
                            const pawnPrice = getToolPawnPrice(tid);
                            return `
                              <div class="fs-counter-tool-row is-sale-tool">
                                <img src="${toolImagePath(tid)}" alt="" />
                                <div class="fs-counter-tool-info">
                                  <strong>${esc(def?.name || tid)}<em class="fs-note-seal">前堂生效</em></strong>
                                  <small>${esc(live || def?.description || '')}</small>
                                </div>
                                <div class="fs-counter-tool-acts">
                                  ${reserve.length < RESERVE_SLOTS ? `<button type="button" class="fs-btn-xs" data-counter-store-counter-idx="${idx}">入备匣</button>` : ''}
                                  <button type="button" class="fs-btn-xs fs-pawn-btn fs-num" data-counter-pawn-tool="${tid}">典当+${pawnPrice}</button>
                                </div>
                              </div>
                            `;
                          }).join('')}
                        </div>
                      `}
                      ${state.equipped.length > 0 ? `
                        <div class="fs-counter-reserve-sec">
                          <div class="fs-counter-reserve-head fs-num">炉前法器（${state.equipped.length}/${slotCount}）</div>
                          <div class="fs-counter-tools-list">
                            ${state.equipped.map((tid, idx) => {
                              const def = TOOL_DEFS.find(t => t.id === tid);
                              const live = toolLiveStatus(tid);
                              const pawnPrice = getToolPawnPrice(tid);
                              return `
                                <div class="fs-counter-tool-row">
                                  <img src="${toolImagePath(tid)}" alt="" />
                                  <div class="fs-counter-tool-info">
                                    <strong>${esc(def?.name || tid)}</strong>
                                    <small>${esc(live || def?.description || '')}</small>
                                  </div>
                                  <div class="fs-counter-tool-acts">
                                    ${reserve.length < RESERVE_SLOTS ? `<button type="button" class="fs-btn-xs" data-counter-store-idx="${idx}">入备匣</button>` : ''}
                                    <button type="button" class="fs-btn-xs fs-pawn-btn fs-num" data-counter-pawn-tool="${tid}">典当+${pawnPrice}</button>
                                  </div>
                                </div>
                              `;
                            }).join('')}
                          </div>
                        </div>
                      ` : ''}
                      <div class="fs-counter-reserve-sec">
                        <div class="fs-counter-reserve-head fs-num">备匣暂存（${reserve.length}/${RESERVE_SLOTS} · 未生效）</div>
                        ${reserve.length === 0 ? `<div class="fs-counter-reserve-empty">备匣空置，对应槽满后再获法器会自动收入此处，也可把现有器械先收进备匣。</div>` : `
                          <div class="fs-counter-tools-list">
                            ${reserve.map((tid, rIdx) => {
                              const def = TOOL_DEFS.find(t => t.id === tid);
                              const isCounter = isCounterTool(tid);
                              const pawnPrice = getToolPawnPrice(tid);
                              const expanded = counterSwapToolId === tid;
                              const hasEmptyActive = isCounter ? counter.length < counterCap : state.equipped.length < slotCount;
                              return `
                                <div class="fs-counter-reserve-card ${isCounter ? 'is-sale-tool' : ''}">
                                  <div class="fs-counter-tool-row is-reserve-row">
                                    <img src="${toolImagePath(tid)}" alt="" />
                                    <div class="fs-counter-tool-info">
                                      <strong>${esc(def?.name || tid)}${isCounter ? '<em class="fs-note-seal">前堂器</em>' : ''}</strong>
                                      <small>${esc(def?.description || '')}</small>
                                    </div>
                                    <div class="fs-counter-tool-acts">
                                      ${hasEmptyActive
                                        ? `<button type="button" class="fs-btn-xs fs-btn-gold" data-counter-equip-res="${rIdx}">${isCounter ? '放前堂' : '装炉前'}</button>`
                                        : `<button type="button" class="fs-btn-xs ${expanded ? 'fs-btn-primary' : 'fs-btn-gold'}" data-counter-toggle-swap="${tid}">${expanded ? '收起' : '换上'}</button>`}
                                      <button type="button" class="fs-btn-xs fs-pawn-btn fs-num" data-counter-pawn-tool="${tid}">典当+${pawnPrice}</button>
                                    </div>
                                  </div>
                                  ${expanded && !hasEmptyActive ? `
                                    <div class="fs-tool-swap-list is-counter-swap">
                                      ${(isCounter ? counter : state.equipped).map((eqId, eqIdx) => {
                                        const eqDef = TOOL_DEFS.find(t => t.id === eqId);
                                        const imp = isCounter
                                          ? simulateCounterSwapImpact(eqIdx, tid, previewPill, currentGuest)
                                          : simulateFurnaceSwapImpact(eqIdx, tid);
                                        return `
                                          <button type="button" class="fs-tool-swap-row is-${imp.tone} ${imp.recommended ? 'is-rec' : ''}" ${isCounter ? `data-counter-swap-ct="${eqIdx}"` : `data-counter-swap-eq="${eqIdx}"`} data-counter-swap-res="${rIdx}">
                                            <img src="${toolImagePath(eqId)}" alt="" />
                                            <span class="fs-tool-swap-info">
                                              <strong>换下：${esc(eqDef?.name || eqId)}${imp.recommended ? '<em class="fs-swap-rec-tag">推荐</em>' : ''}</strong>
                                              <small class="fs-swap-impact is-${imp.tone}">${esc(imp.text)}</small>
                                            </span>
                                            <span class="fs-tool-swap-go">确认</span>
                                          </button>
                                        `;
                                      }).join('')}
                                    </div>
                                  ` : ''}
                                </div>
                              `;
                            }).join('')}
                          </div>
                        `}
                      </div>
                    </div>
                  ` : ''}
                </div>
              `;
            })() : ''}
            ${state.day < 21 && state.rack.some(isFinalQualified) ? `<button type="button" class="fs-btn-gold fs-btn-sm" id="btnEarlyFinalSubmit" style="pointer-events:auto;">提前献丹通关</button>` : ''}
          </div>
          ${unserved.length > 0 ? `
            <div class="fs-counter-queue" id="fsCounterQueue" role="tablist" aria-label="堂外候客">
              <span class="fs-queue-label">候客 ${unserved.length}</span>
              ${unserved.map(c => {
                const isFocused = !isLeavingBeat && currentGuest && currentGuest.cid === c.cid;
                const hasRackMatch = state.rack.some(item => matchCustomerForPill(c, item));
                const matchesDesk = !!(selectedDeskPill && matchCustomerForPill(c, selectedDeskPill));
                const dimmed = !!(selectedDeskPill && !matchesDesk);
                const quoteBadge = queueChipText(c, matchesDesk);
                const isTutTarget = c === focusGuest;
                return `
                  <button type="button" role="tab" aria-selected="${isFocused}" class="fs-queue-chip ${isFocused ? 'is-focused' : ''} ${matchesDesk ? 'is-matches-desk-pill' : ''} ${dimmed ? 'is-dimmed' : ''} ${isTutTarget ? 'is-tut-focus' : ''}" data-guest-chip="${c.cid}" data-guest-pick="${c.cid}">
                    ${guestShortBadge(c)}
                    <span class="fs-queue-name">${esc(c.name)}</span>
                    ${quoteBadge ? `<em class="fs-queue-quote">${esc(quoteBadge)}</em>` : (hasRackMatch ? '<i class="fs-queue-dot" aria-label="有现丹可交"></i>' : '')}
                  </button>
                `;
              }).join('')}
            </div>
          ` : ''}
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

        <div class="fs-counter-notes is-single">
          ${renderSingleDeskCard()}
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
              const matchesActive = !!(currentGuest && matchCustomerForPill(currentGuest, item));
              const matchesAny = !matchesActive && unserved.some(c => matchCustomerForPill(c, item));
              const isDeskSelected = selectedCounterPillIdx === idx;
              const rMax = getRitualChargeMax(state);
              const rCharge = Math.min(rMax, Math.max(0, item.ritualCharge || 0));
              return `
                <button type="button" class="fs-desk-pill-btn ${isDeskSelected ? 'is-desk-selected' : matchesActive ? 'is-matches-guest' : matchesAny ? 'is-matches-any' : ''}" data-desk-sell="${idx}" title="${esc(item.name)} · ${item.turn}转 · 药力 ${pillPotency(item)}${!item.craftKind ? ` · 符 ${rCharge}/${rMax}` : ''}（点击筛选可收客或回炉续炼）">
                  <canvas class="fs-desk-pill-canvas" data-pill-canvas="${idx}" width="64" height="64"></canvas>
                  <span class="fs-desk-pill-info fs-num">
                    <strong>${item.turn}转</strong>
                    <small>${isFinalQualified(item) ? '长生仙丹' : `${pillMarketQuote(item)}钱`}</small>
                    ${!item.craftKind ? `<em class="fs-desk-ritual ${rCharge >= rMax ? 'is-full' : ''}">符 ${rCharge}/${rMax}</em>` : ''}
                  </span>
                </button>
              `;
            }).join('')}
            ${selectedDeskPill ? (() => {
              const deskHasMatch = unserved.some(c => matchCustomerForPill(c, selectedDeskPill));
              const rMax = getRitualChargeMax(state);
              const rCharge = Math.min(rMax, Math.max(0, selectedDeskPill.ritualCharge || 0));
              return `
                <span class="fs-desk-pick-hint ${!deskHasMatch ? 'is-no-match' : ''}">${deskHasMatch ? `已选 ${selectedDeskPill.turn}转丹 · 已切至可收来客，点名帖成交` : `暂无客收此 ${selectedDeskPill.turn}转丹${!selectedDeskPill.craftKind ? `（符${rCharge}/${rMax}）` : ''}`}</span>
                ${canReforgePill(selectedDeskPill) ? `<button type="button" class="fs-btn-jade fs-btn-xs" id="btnReforgeDeskPill" data-reforge-desk="${selectedCounterPillIdx}">回炉续炼${!selectedDeskPill.craftKind ? `（符 ${rCharge}/${rMax}）` : ''}</button>` : ''}
              `;
            })() : ''}
          </div>
          <div class="fs-desk-right">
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
    document.getElementById('btnCounterTools')?.addEventListener('click', () => {
      playTone('paper');
      counterToolsOpen = !counterToolsOpen;
      if (!counterToolsOpen) counterSwapToolId = null;
      render();
    });
    document.getElementById('btnCloseCounterTools')?.addEventListener('click', () => {
      counterToolsOpen = false;
      counterSwapToolId = null;
      render();
    });
    main.querySelectorAll('[data-counter-store-idx]').forEach(btn => {
      btn.addEventListener('click', () => storeToReserve(Number(btn.dataset.counterStoreIdx)));
    });
    main.querySelectorAll('[data-counter-store-counter-idx]').forEach(btn => {
      btn.addEventListener('click', () => storeCounterToReserve(Number(btn.dataset.counterStoreCounterIdx)));
    });
    main.querySelectorAll('[data-counter-equip-res]').forEach(btn => {
      btn.addEventListener('click', () => equipFromReserve(Number(btn.dataset.counterEquipRes)));
    });
    main.querySelectorAll('[data-counter-toggle-swap]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.counterToggleSwap;
        counterSwapToolId = counterSwapToolId === tid ? null : tid;
        render();
      });
    });
    main.querySelectorAll('[data-counter-swap-eq][data-counter-swap-res]').forEach(btn => {
      btn.addEventListener('click', () => {
        swapEquippedWithReserve(Number(btn.dataset.counterSwapEq), Number(btn.dataset.counterSwapRes));
      });
    });
    main.querySelectorAll('[data-counter-swap-ct][data-counter-swap-res]').forEach(btn => {
      btn.addEventListener('click', () => {
        swapCounterWithReserve(Number(btn.dataset.counterSwapCt), Number(btn.dataset.counterSwapRes));
      });
    });
    main.querySelectorAll('[data-counter-pawn-tool]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.counterPawnTool;
        if (!tid || !ownsTool(tid)) return;
        counterToolsOpen = false;
        counterSwapToolId = null;
        clearToast();
        modal = { type: 'confirm-pawn-tool', toolId: tid };
        renderModal();
      });
    });
    document.getElementById('btnEarlyFinalSubmit')?.addEventListener('click', () => openEarlyFinalConfirm());
    main.querySelectorAll('[data-dismiss-banner]').forEach(btn => {
      btn.addEventListener('click', () => {
        playTone('paper');
        dismissBanner(btn.dataset.dismissBanner);
      });
    });

    // 顶部候客条：点选任意候客切上堂前（不送客）
    main.querySelectorAll('[data-guest-chip]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.guestChip;
        const guest = unserved.find(c => c.cid === cid);
        if (!guest) return;
        clearCounterTransition();
        playTone('paper');
        focusedGuestId = cid;
        selectedGuestId = null;
        if (guest.kind === 'treasure' && guest.isToolShop && selectedDeskPill) {
          openToolShopModal(guest, selectedCounterPillIdx);
          return;
        }
        render();
      });
    });

    // 名帖行内快捷成交/进店按钮
    main.querySelectorAll('[data-quick-deal]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cid = btn.dataset.quickDeal;
        const pillIdx = Number(btn.dataset.quickPillIdx);
        const guest = unserved.find(c => c.cid === cid);
        if (!guest) return;
        if (guest.kind === 'treasure' && guest.isToolShop) {
          openToolShopModal(guest, selectedCounterPillIdx >= 0 ? selectedCounterPillIdx : pillIdx);
          return;
        }
        if (pillIdx >= 0 && state.rack[pillIdx] && matchCustomerForPill(guest, state.rack[pillIdx])) {
          sellPillToCustomer(state.rack[pillIdx], guest.cid, pillIdx);
        }
      });
    });

    // 堂上单客立绘与三行名帖：选丹匹配时一键成交，否则展开/收起「来客手书」
    main.querySelectorAll('.fs-cust-figure[data-guest-pick], .fs-counter-note-btn[data-guest-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.guestPick;
        const guest = unserved.find(c => c.cid === cid);
        if (!guest) return;
        if (guest.kind === 'treasure' && guest.isToolShop) {
          openToolShopModal(guest, selectedCounterPillIdx);
          return;
        }
        if (selectedDeskPill && matchCustomerForPill(guest, selectedDeskPill)) {
          sellPillToCustomer(selectedDeskPill, guest.cid, selectedCounterPillIdx);
          return;
        }
        playTone('paper');
        selectedCounterPillIdx = -1;
        focusedGuestId = cid;
        selectedGuestId = selectedGuestId === cid ? null : cid;
        render();
      });
    });

    document.getElementById('btnReforgeDeskPill')?.addEventListener('click', () => {
      if (selectedCounterPillIdx >= 0) reforgePill(selectedCounterPillIdx);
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
        clearCounterTransition();
        selectedGuestId = null;
        if (selectedCounterPillIdx === idx) {
          selectedCounterPillIdx = -1;
          render();
          return;
        }
        selectedCounterPillIdx = idx;
        const matchingGuests = unserved.filter(c => matchCustomerForPill(c, pill));
        if (matchingGuests.length > 0) {
          // 自动切到最高价值匹配来客（终考/贵客/换宝优先，或报价最高）
          const bestGuest = matchingGuests.slice().sort((a, b) => {
            const pA = a.kind === 'final' ? 4 : a.kind === 'milestone' ? 3 : a.kind === 'treasure' ? 2 : 1;
            const pB = b.kind === 'final' ? 4 : b.kind === 'milestone' ? 3 : b.kind === 'treasure' ? 2 : 1;
            if (pB !== pA) return pB - pA;
            return pillMarketQuote(pill, b) - pillMarketQuote(pill, a);
          })[0];
          if (bestGuest) focusedGuestId = bestGuest.cid;
        } else {
          showToast(isFinalQualified(pill) && state.day < 21
            ? '长生仙丹已可点上方「提前献丹通关」，或留待第 21 天京使验丹'
            : '今日无匹配此丹的来客，可直接点「回炉续炼」或留待次日');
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
      const reserve = getReserveTools();
      const counter = getCounterTools();
      const discoveredSet = new Set([...(state.discoveredTools || []), ...(state.equipped || []), ...counter, ...reserve]);
      const equippedSet = new Set(state.equipped || []);
      const counterSet = new Set(counter);
      const reserveSet = new Set(reserve);
      const activeCustomers = state.customers.filter(c => c.kind !== 'notice');

      let bodyHtml = '';
      if (compendiumTab === 'demands') {
        bodyHtml = `
          ${isTutorialStageAtLeast2() ? `<div class="fs-market-line" style="margin-top:8px;">${esc(state.market.detail || state.market.text)}${hasTool('broker_scale') && state.tomorrowMarket ? `<span class="fs-tomorrow-market" style="color:var(--muted);font-weight:600;"> · 明日预告：${esc(state.tomorrowMarket.text)}</span>` : ''}</div>` : ''}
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
        const metaLockedTools = TOOL_DEFS.filter(t => !discoveredSet.has(t.id) && !isToolUnlocked(t.id));
        const undiscoveredTools = TOOL_DEFS.filter(t => !discoveredSet.has(t.id) && isToolUnlocked(t.id));
        bodyHtml = `
          <div class="fs-subtext" style="margin-top:6px;">本局已收录 ${discoveredSet.size} / ${TOOL_DEFS.length} 件法器（携炉 ${state.equipped.length}/${state.slots} 槽 · 前堂 ${counter.length}/${getCounterToolSlots(state)} 槽 · 备匣 ${reserve.length}/${RESERVE_SLOTS} 格）</div>
          ${discoveredTools.length > 0 ? `
            <div class="fs-choice-list">
              ${discoveredTools.map(t => {
                const eq = equippedSet.has(t.id);
                const inCt = counterSet.has(t.id);
                const inRes = reserveSet.has(t.id);
                const schoolName = SCHOOL_LABELS[TOOL_SCHOOL_MAP[t.id]] || '通用';
                const tierLabel = TOOL_TIER_LABELS[t.tier] || '普通';
                return `
                  <div class="fs-demand-item ${eq || inCt ? 'is-matched' : ''}">
                    <div class="fs-choice-left">
                      <img class="fs-tool-icon" src="${toolImagePath(t.id)}" alt="" />
                      <div class="fs-demand-meta">
                        <strong>${esc(t.name)} <em class="fs-note-seal">${esc(schoolName)}</em> <em class="fs-note-seal fs-tier-${esc(t.tier || 'common')}">${esc(tierLabel)}</em></strong>
                        <small>${esc(t.description)}</small>
                      </div>
                    </div>
                    <span class="fs-demand-right">${eq ? '已驻炉' : inCt ? '前堂安放' : inRes ? '备匣中' : '曾获得'}</span>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
          ${metaLockedTools.length > 0 ? (() => {
            const metaLockedFurnace = metaLockedTools.filter(t => !isCounterTool(t.id));
            const metaLockedCounter = metaLockedTools.filter(t => isCounterTool(t.id));
            const renderLockedItem = t => {
              const schoolName = SCHOOL_LABELS[TOOL_SCHOOL_MAP[t.id]] || '通用';
              const tierLabel = TOOL_TIER_LABELS[t.tier] || '普通';
              const rule = META_TOOL_UNLOCKS[t.id];
              return `
                <div class="fs-demand-item">
                  <div class="fs-choice-left">
                    <img class="fs-tool-icon is-locked" src="${toolImagePath(t.id)}" alt="" />
                    <div class="fs-demand-meta">
                      <strong>${esc(t.name)} <em class="fs-note-seal">${esc(schoolName)}</em> <em class="fs-note-seal fs-tier-${esc(t.tier || 'common')}">${esc(tierLabel)}</em></strong>
                      <small>解锁条件：${esc(rule?.hint || '完成局内挑战')}</small>
                    </div>
                  </div>
                  <span class="fs-demand-right">未解锁</span>
                </div>
              `;
            };
            return `
              <div class="fs-subtext" style="margin-top:10px;">待解锁奇器（共 ${metaLockedTools.length} 件，达成条件后加入换宝客货单）</div>
              ${metaLockedFurnace.length > 0 ? `
                <div class="fs-upgrade-group-title">炉前法器（待解锁 ${metaLockedFurnace.length} 件）</div>
                <div class="fs-choice-list">${metaLockedFurnace.map(renderLockedItem).join('')}</div>
              ` : ''}
              ${metaLockedCounter.length > 0 ? `
                <div class="fs-upgrade-group-title">前堂器械（待解锁 ${metaLockedCounter.length} 件）</div>
                <div class="fs-choice-list">${metaLockedCounter.map(renderLockedItem).join('')}</div>
              ` : ''}
            `;
          })() : ''}
          ${undiscoveredTools.length > 0 ? `
            <div class="fs-subtext" style="margin-top:10px;">尚有 ${undiscoveredTools.length} 件未收录（通过首日赠宝、换宝客或法器行商获取）</div>
            <div class="fs-tool-silhouette-grid" aria-label="未收录法器剪影">
              ${undiscoveredTools.map(t => `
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

    if (modal.type === 'furnace-info') {
      const fDef = getFurnaceDef(state.furnaceType);
      const examRank = clampExamRank(state.examRank || 0);
      const rankDef = getExamRankDef(examRank);
      const rankEffects = getActiveExamRankEffects(examRank);
      const finalReq = getFinalRequirements(state);
      el.innerHTML = `
        <div class="fs-dock-head">
          <h2>本局规则 · ${esc(fDef.name)}${examRank > 0 ? ` · ${examRank}阶` : ''}</h2>
          <button type="button" class="fs-btn-sm" id="btnCloseFurnaceInfo">合上 ×</button>
        </div>
        <div class="fs-receipt-box" style="margin-top:10px;text-align:left;line-height:1.6;">
          <div><strong>丹炉：</strong>${esc(fDef.name)} <em class="fs-note-seal">${esc(fDef.tag)}</em></div>
          <div style="margin-top:4px;"><strong>正面特性：</strong>${esc(fDef.pros)}</div>
          <div style="margin-top:4px;"><strong>对应代价：</strong>${esc(fDef.cons)}</div>
        </div>
        <div class="fs-receipt-box fs-rank-info-box" style="margin-top:8px;text-align:left;line-height:1.6;">
          <div><strong>当前考级：</strong>${examRank} 阶 · ${esc(rankDef.name)}${examRank > 0 ? `（传承点 +${examRank * 10}%）` : ''}</div>
          ${rankEffects.length > 0
            ? `<ul class="fs-rank-effect-list">${rankEffects.map(eff => `<li><strong>${eff.rank}阶 ${esc(eff.name)}：</strong>${esc(eff.summary)}</li>`).join('')}</ul>`
            : '<div style="margin-top:4px;">无额外考级压迫。</div>'}
          <div style="margin-top:6px;"><strong>终考要求：</strong>${esc(formatFinalRequirementText(finalReq))}</div>
        </div>
        <div class="fs-choice-list" style="margin-top:10px;">
          <button type="button" id="btnCloseFurnaceInfoBottom">知道了</button>
        </div>
      `;
      document.getElementById('btnCloseFurnaceInfo')?.addEventListener('click', closeModal);
      document.getElementById('btnCloseFurnaceInfoBottom')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'upgrades') {
      const repInfo = repTierInfo(state.rep, state.day);
      const slotCap = maxSlotsUnlocked();
      const slotCost = state.slots < slotCap ? SLOT_EXPANSION_COSTS[state.slots] : null;
      const slotLocked6 = getMetaLevel('slot6_unlock') < 1 && state.slots >= slotCap;
      const nextUnlockCap = slotCap + 1;
      const nextUnlockCostText = (SLOT_EXPANSION_COSTS[slotCap] || 12000).toLocaleString('en-US');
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
        <div class="fs-subtext fs-num" style="margin-top:4px;">名望 ${state.rep}/10（${repInfo.name}） · ${esc(repInfo.desc)}</div>
        <div class="fs-choice-list">
          <div class="fs-upgrade-group-title">一 · 丹炉与法器槽</div>
          <div class="fs-upgrade-row">
            <div><strong class="fs-num">常驻法器槽（${state.slots}/${slotCap}）</strong><small>${slotLocked6 ? `可在「丹坊传承」中解锁第 ${nextUnlockCap} 槽扩建许可（局内售价 ${nextUnlockCostText} 文）` : '多放一件法器在炉旁生效，无需来回换装'}</small></div>
            <button type="button" class="fs-upgrade-btn fs-num ${slotCost !== null && state.coins >= slotCost ? 'fs-btn-gold' : ''}" data-up="slot" ${slotCost === null || state.coins < slotCost ? 'disabled' : ''}>${slotCost === null ? (slotLocked6 ? `传承解锁${nextUnlockCap}槽` : `已满${slotCap}槽`) : `${slotCost} 文`}</button>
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

    if (modal.type === 'tool-shop') {
      const cust = state.customers.find(c => c.cid === modal.custCid && c.isToolShop && !c.fulfilled);
      if (!cust) {
        closeModal();
        return;
      }
      const picks = ensureToolShopPicks(cust);
      if (modal.pendingReplaceTool) {
        const { toolId, tradeRackIdx } = modal.pendingReplaceTool;
        const newDef = TOOL_DEFS.find(t => t.id === toolId);
        const newSchool = newDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[newDef.id]] || '通用') : '';
        const price = getToolBuyPrice(toolId);
        const tradePill = tradeRackIdx >= 0 ? state.rack[tradeRackIdx] : null;
        const credit = tradePill ? pillTradeInValue(tradePill) : 0;
        const cashNeeded = Math.max(0, price - credit);
        const reserve = getReserveTools();
        const counter = getCounterTools();
        const isCounter = isCounterTool(toolId);
        const activeList = isCounter ? counter : state.equipped;
        const activeCap = isCounter ? getCounterToolSlots(state) : state.slots;
        const activeZone = isCounter ? 'counter' : 'equipped';
        const activeLabel = isCounter ? '前堂' : '常驻';
        el.innerHTML = `
          <h2>${isCounter ? '前堂摆件槽' : '常驻槽'}与备匣均已满（${activeCap}/${activeCap} + 备匣 ${reserve.length}/${RESERVE_SLOTS}）</h2>
          <p class="fs-subtext">购入 <strong>${esc(newDef?.name)}</strong>${newSchool ? ` <em class="fs-note-seal">${esc(newSchool)}</em>` : ''}（应付 ${cashNeeded} 文${tradePill ? ` + 抵丹 ${esc(tradePill.name)}` : ''}），请选择要替换的旧法器：</p>
          ${newDef?.description ? `<div class="fs-receipt-box" style="margin:6px 0 10px;padding:7px 10px;font-size:12.5px;">新法器效果：${esc(newDef.description)}</div>` : ''}
          <div class="fs-choice-list">
            ${activeList.map((id, i) => {
              const oldDef = TOOL_DEFS.find(t => t.id === id);
              const oldSchool = oldDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[oldDef.id]] || '通用') : '';
              const live = toolLiveStatus(id);
              return `<button type="button" class="fs-choice-btn" data-shop-rep-idx="${i}" data-shop-rep-zone="${activeZone}">
                <span><strong>替换${activeLabel}：${esc(oldDef?.name || id)}${oldSchool ? ` <em class="fs-note-seal">${esc(oldSchool)}</em>` : ''}</strong>${live ? `<small style="color:var(--cinnabar-dark);font-weight:600;">当前进度：${esc(live)}</small>` : ''}<small>${esc(oldDef?.description || '')}</small></span>
                <span>确认购入</span>
              </button>`;
            }).join('')}
            ${reserve.map((id, i) => {
              const oldDef = TOOL_DEFS.find(t => t.id === id);
              const oldSchool = oldDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[oldDef.id]] || '通用') : '';
              return `<button type="button" class="fs-choice-btn" data-shop-rep-idx="${i}" data-shop-rep-zone="reserve">
                <span><strong>替换备匣：${esc(oldDef?.name || id)} <em class="fs-note-seal is-reserve-seal">备匣</em>${oldSchool ? ` <em class="fs-note-seal">${esc(oldSchool)}</em>` : ''}</strong><small>${esc(oldDef?.description || '')}</small></span>
                <span>放入备匣</span>
              </button>`;
            }).join('')}
            <button type="button" id="btnShopBackPick">返回货单</button>
          </div>
        `;
        el.querySelectorAll('[data-shop-rep-idx]').forEach(b => b.addEventListener('click', () => {
          buyToolFromShop(cust.cid, toolId, tradeRackIdx, Number(b.dataset.shopRepIdx), b.dataset.shopRepZone || 'equipped');
        }));
        document.getElementById('btnShopBackPick')?.addEventListener('click', () => {
          modal.pendingReplaceTool = null;
          renderModal();
        });
        return;
      }

      if (modal.selectedTradeIdx >= state.rack.length) modal.selectedTradeIdx = -1;
      const tradePill = modal.selectedTradeIdx >= 0 ? state.rack[modal.selectedTradeIdx] : null;
      const tradeCredit = tradePill ? pillTradeInValue(tradePill) : 0;
      const tradablePills = state.rack
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => !(isFinalQualified(item) && !item.unlockedForSale));
      const canReroll = canRerollToolShop();
      const rerollCost = canReroll ? getShopRerollCost(cust) : 0;

      el.innerHTML = `
        <div class="fs-dock-head">
          <h2>${esc(modal.title)}</h2>
          <button type="button" class="fs-btn-sm" id="btnCloseToolShop">暂不购买 ×</button>
        </div>
        <div class="fs-subtext fs-num">${esc(modal.subtitle)} · 现钱 <strong>${state.coins}</strong> 文${(state.toolsBoughtCount || 0) > 0 ? ` · 本局已购 ${state.toolsBoughtCount} 件` : ''}</div>
        ${renderModalEquippedStripHtml({ allowPawn: true })}
        ${tradablePills.length > 0 ? `
          <div class="fs-shop-trade-bar">
            <div class="fs-shop-trade-head">
              <strong>好丹全额抵价（可选 1 颗）</strong>
              ${tradePill ? `<button type="button" class="fs-btn-xs" id="btnClearShopTrade">取消抵丹</button>` : ''}
            </div>
            <div class="fs-shop-trade-list">
              ${tradablePills.map(({ item, idx }) => {
                const val = pillTradeInValue(item);
                const selected = modal.selectedTradeIdx === idx;
                return `<button type="button" class="fs-shop-trade-pill fs-num ${selected ? 'is-selected' : ''}" data-shop-trade="${idx}">
                  <span>${esc(item.name)} · ${item.turn}转</span>
                  <strong>可抵 ${val} 文</strong>
                </button>`;
              }).join('')}
            </div>
          </div>
        ` : '<div class="fs-subtext" style="margin-top:6px;">展架暂无可抵价成丹，可直接用铜钱购买。</div>'}
        <div class="fs-choice-list" style="margin-top:8px;">
          ${(() => {
            const allOwned = [...(state.equipped || []), ...getReserveTools()];
            const maxPawnAvailable = allOwned.reduce((sum, id) => sum + getToolPawnPrice(id), 0);
            return picks.map(t => {
              const roleLabel = toolRoleLabel(t.id);
              const isSaleRole = SALE_TOOL_IDS.has(t.id);
              const tierLabel = TOOL_TIER_LABELS[t.tier] || '普通';
              const price = getToolBuyPrice(t.id);
              const pawnVal = getToolPawnPrice(t.id);
              const cashNeeded = Math.max(0, price - tradeCredit);
              const owned = ownsTool(t.id);
              const shortage = owned ? 0 : Math.max(0, cashNeeded - state.coins);
              const canAfford = !owned && shortage === 0;
              const sameCount = countOwnedSameSchool(t.id);
              const expanded = modal.expandedToolId === t.id;
              const shortHook = t.summary || t.description;
              let priceHtml = '';
              if (owned) {
                priceHtml = `<strong class="fs-tool-card-price is-muted">已持有</strong>`;
              } else if (tradePill && cashNeeded === 0) {
                priceHtml = `<strong class="fs-tool-card-price is-free">抵丹直换</strong><small class="fs-tool-card-cue">${expanded ? '收起 ▲' : '点选确认 ▼'}</small>`;
              } else if (canAfford) {
                priceHtml = `<strong class="fs-tool-card-price">${tradePill ? `补 ${cashNeeded} 文` : `${cashNeeded} 文`}</strong><small class="fs-tool-card-cue">${expanded ? '收起 ▲' : '点选确认 ▼'}</small>`;
              } else {
                priceHtml = `<strong class="fs-tool-card-price is-short">差 ${shortage} 文</strong><small class="fs-tool-card-cue">${expanded ? '收起 ▲' : '看细则 ▼'}</small>`;
              }
              let confirmText = '确认购入';
              let confirmCls = '';
              if (owned) {
                confirmText = '已持有';
              } else if (tradePill && cashNeeded === 0) {
                confirmText = '确认抵丹直换';
                confirmCls = 'is-jade';
              } else if (canAfford) {
                confirmText = tradePill ? `确认补 ${cashNeeded} 文购入` : `确认 ${cashNeeded} 文购入`;
              } else {
                confirmText = maxPawnAvailable >= shortage ? `还差 ${shortage} 文（上方可典当凑齐）` : `铜钱不足（差 ${shortage} 文）`;
              }
              return `
                <div class="fs-tool-card tier-${esc(t.tier || 'common')} ${expanded ? 'is-expanded' : ''} ${!canAfford ? 'is-locked' : ''}">
                  <button type="button" class="fs-tool-card-head" data-toggle-tool-card="${t.id}" aria-expanded="${expanded}">
                    <span class="fs-tool-card-left">
                      <img class="fs-tool-icon" src="${toolImagePath(t.id)}" alt="" />
                      <span class="fs-tool-card-body">
                        <span class="fs-tool-card-title">
                          <strong>${esc(t.name)}</strong>
                          <em class="fs-tool-card-role ${isSaleRole ? 'is-sale' : ''}">${esc(roleLabel)}</em>
                          ${sameCount > 0 ? `<em class="fs-tool-card-synergy">同流派 · 已有 ${sameCount} 件</em>` : ''}
                        </span>
                        <span class="fs-tool-card-hook ${isSaleRole ? 'is-sale' : ''}">${esc(shortHook)}</span>
                      </span>
                    </span>
                    <span class="fs-tool-card-right fs-num">${priceHtml}</span>
                  </button>
                  ${expanded ? `
                    <div class="fs-tool-card-drawer">
                      <div class="fs-tool-card-detail"><strong>完整细则：</strong>${esc(t.description)}</div>
                      <div class="fs-tool-card-foot">
                        <span class="fs-tool-card-meta fs-num">${esc(tierLabel)}法器 · 原价 ${price} 文 · 可当 ${pawnVal} 文</span>
                        <button type="button" class="fs-tool-card-confirm fs-num ${confirmCls}" data-shop-buy="${t.id}" ${!canAfford ? 'disabled' : ''}>${esc(confirmText)}</button>
                      </div>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('');
          })()}
        </div>
        <div class="fs-shop-foot">
          ${canReroll ? `<button type="button" class="fs-btn-sm" id="btnRerollToolShop" ${rerollCost > 0 && state.coins < rerollCost ? 'disabled' : ''}>${rerollCost === 0 ? (hasGuestLedgerFreeReroll() ? '重随货单（招客簿今日免费）' : '重随货单（本局首次免费）') : `重随货单（${rerollCost} 文）`}</button>` : '<span class="fs-subtext">在「丹坊传承」解锁行商重随</span>'}
        </div>
      `;
      document.getElementById('btnCloseToolShop')?.addEventListener('click', closeModal);
      document.getElementById('btnClearShopTrade')?.addEventListener('click', () => {
        modal.selectedTradeIdx = -1;
        renderModal();
      });
      el.querySelectorAll('[data-shop-trade]').forEach(b => b.addEventListener('click', () => {
        const idx = Number(b.dataset.shopTrade);
        modal.selectedTradeIdx = modal.selectedTradeIdx === idx ? -1 : idx;
        renderModal();
      }));
      el.querySelectorAll('[data-toggle-tool-card]').forEach(b => b.addEventListener('click', () => {
        const tid = b.dataset.toggleToolCard;
        modal.expandedToolId = modal.expandedToolId === tid ? null : tid;
        playTone('paper');
        renderModal();
      }));
      el.querySelectorAll('[data-shop-buy]').forEach(b => b.addEventListener('click', () => {
        buyToolFromShop(cust.cid, b.dataset.shopBuy, modal.selectedTradeIdx);
      }));
      document.getElementById('btnRerollToolShop')?.addEventListener('click', () => {
        rerollToolShop(cust.cid);
      });
      el.querySelectorAll('[data-shop-pawn-tool]').forEach(b => b.addEventListener('click', () => {
        const tid = b.dataset.shopPawnTool;
        if (!tid || !ownsTool(tid)) return;
        const shopSnapshot = { ...modal };
        modal = { type: 'confirm-pawn-tool', toolId: tid, returnModal: shopSnapshot };
        renderModal();
      }));
      return;
    }

    if (modal.type === 'confirm-pawn-tool') {
      const def = TOOL_DEFS.find(t => t.id === modal.toolId);
      const basePrice = getToolBasePrice(modal.toolId);
      const refund = getToolPawnPrice(modal.toolId);
      const returnModal = modal.returnModal || null;
      el.innerHTML = `
        <h2>确认典当法器？</h2>
        <div class="fs-receipt-box fs-num">
          <div>法器：<strong>${esc(def?.name || modal.toolId)}</strong>（基础售价 ${basePrice} 文）</div>
          <div>按 ${def?.tier === 'common' ? 75 : 55}% 回收：<strong>+${refund} 文</strong>，典当后立即移出槽位或备匣。</div>
        </div>
        <div class="fs-choice-list" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="fs-btn-primary" id="btnConfirmPawnTool">确认典当 (+${refund}文)</button>
          <button type="button" id="btnCancelPawnTool">${returnModal ? '返回货单' : '暂不典当'}</button>
        </div>
      `;
      document.getElementById('btnConfirmPawnTool')?.addEventListener('click', () => pawnTool(modal.toolId));
      document.getElementById('btnCancelPawnTool')?.addEventListener('click', () => {
        if (returnModal) {
          modal = returnModal;
          renderModal();
        } else {
          closeModal();
        }
      });
      return;
    }

    if (modal.type === 'legacy') {
      const meta = loadMetaState();
      const groups = ['进阶机制解锁', '开局遗产', '保底底蕴'];
      el.innerHTML = `
        <div class="fs-dock-head">
          <h2 class="fs-num">丹坊传承 · 传承点 ${meta.legacyPoints}</h2>
          <button type="button" class="fs-btn-sm" id="btnCloseLegacy">合上 ×</button>
        </div>
        <div class="fs-subtext fs-num" style="margin-top:4px;">已历 ${meta.runsCompleted} 局 · 累计获得 ${meta.totalEarned} 传承点（开局遗产于新局生效，机制与底蕴即刻生效）</div>
        <div class="fs-choice-list">
          ${groups.map(groupName => {
            const items = META_UPGRADE_DEFS.filter(d => d.group === groupName);
            return `
              <div class="fs-upgrade-group-title">${esc(groupName)}</div>
              ${items.map(d => {
                const lv = meta.upgrades[d.id] || 0;
                const maxed = lv >= d.maxLevel;
                const cost = maxed ? null : d.costs[lv];
                const canBuy = !maxed && meta.legacyPoints >= cost;
                return `
                  <div class="fs-upgrade-row">
                    <div>
                      <strong class="fs-num">${esc(d.name)}（${lv}/${d.maxLevel}）</strong>
                      <small>${esc(d.desc)}</small>
                    </div>
                    <button type="button" class="fs-upgrade-btn fs-num ${canBuy ? 'fs-btn-gold' : ''}" data-meta-buy="${d.id}" ${!canBuy ? 'disabled' : ''}>${maxed ? '已满级' : `${cost} 点`}</button>
                  </div>
                `;
              }).join('')}
            `;
          }).join('')}
        </div>
      `;
      el.querySelectorAll('[data-meta-buy]').forEach(b => b.addEventListener('click', () => {
        const res = buyMetaUpgrade(b.dataset.metaBuy);
        if (res.ok) {
          playTone('upgrade');
          showToast(`已研习传承：${res.def.name}（${res.level}/${res.def.maxLevel}）`);
          renderModal();
        } else {
          playTone('ui_deny');
        }
      }));
      document.getElementById('btnCloseLegacy')?.addEventListener('click', closeModal);
      return;
    }

    if (modal.type === 'tool-pick') {
      if (modal.pendingReplaceTool) {
        const newDef = TOOL_DEFS.find(t => t.id === modal.pendingReplaceTool);
        const newSchool = newDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[newDef.id]] || '通用') : '';
        const reserve = getReserveTools();
        const counter = getCounterTools();
        const isCounter = isCounterTool(modal.pendingReplaceTool);
        const activeList = isCounter ? counter : state.equipped;
        const activeCap = isCounter ? getCounterToolSlots(state) : state.slots;
        const activeZone = isCounter ? 'counter' : 'equipped';
        const activeLabel = isCounter ? '前堂' : '常驻';
        el.innerHTML = `
          <h2>${isCounter ? '前堂摆件槽' : '常驻槽'}与备匣均已满（${activeCap}/${activeCap} + 备匣 ${reserve.length}/${RESERVE_SLOTS}）</h2>
          <p class="fs-subtext">请选择 1 个旧法器替换成 <strong>${esc(newDef?.name)}</strong>${newSchool ? ` <em class="fs-note-seal">${esc(newSchool)}</em>` : ''}：</p>
          ${newDef?.description ? `<div class="fs-receipt-box" style="margin:6px 0 10px;padding:7px 10px;font-size:12.5px;">新法器效果：${esc(newDef.description)}</div>` : ''}
          <div class="fs-choice-list">
            ${activeList.map((id, i) => {
              const oldDef = TOOL_DEFS.find(t => t.id === id);
              const oldSchool = oldDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[oldDef.id]] || '通用') : '';
              const live = toolLiveStatus(id);
              const note = oldDef?.description || '';
              return `<button type="button" class="fs-choice-btn" data-rep-idx="${i}" data-rep-zone="${activeZone}">
                <span><strong>替换${activeLabel}：${esc(oldDef?.name || id)}${oldSchool ? ` <em class="fs-note-seal">${esc(oldSchool)}</em>` : ''}</strong>${live ? `<small style="color:var(--cinnabar-dark);font-weight:600;">当前进度：${esc(live)}</small>` : ''}<small>${esc(note)}</small></span>
                <span>换入</span>
              </button>`;
            }).join('')}
            ${reserve.map((id, i) => {
              const oldDef = TOOL_DEFS.find(t => t.id === id);
              const oldSchool = oldDef ? (SCHOOL_LABELS[TOOL_SCHOOL_MAP[oldDef.id]] || '通用') : '';
              const note = oldDef?.description || '';
              return `<button type="button" class="fs-choice-btn" data-rep-idx="${i}" data-rep-zone="reserve">
                <span><strong>替换备匣：${esc(oldDef?.name || id)} <em class="fs-note-seal is-reserve-seal">备匣</em>${oldSchool ? ` <em class="fs-note-seal">${esc(oldSchool)}</em>` : ''}</strong><small>${esc(note)}</small></span>
                <span>放入备匣</span>
              </button>`;
            }).join('')}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px;">
              <button type="button" data-act="back-pick">返回重选</button>
              <button type="button" data-act="skip-tool">放弃新法器</button>
            </div>
          </div>
        `;
        el.querySelectorAll('[data-rep-idx]').forEach(b => b.addEventListener('click', () => replaceToolSlot(Number(b.dataset.repIdx), modal.pendingReplaceTool, b.dataset.repZone || 'equipped')));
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
        ${renderModalEquippedStripHtml({ allowPawn: false })}
        <div class="fs-choice-list">
          ${modal.picks.map(t => {
            const roleLabel = toolRoleLabel(t.id);
            const isSaleRole = SALE_TOOL_IDS.has(t.id);
            const tierLabel = TOOL_TIER_LABELS[t.tier] || '普通';
            const basePrice = getToolBasePrice(t.id);
            const pawnVal = getToolPawnPrice(t.id);
            const sameCount = countOwnedSameSchool(t.id);
            const expanded = modal.expandedToolId === t.id;
            const shortHook = t.summary || t.description;
            return `
              <div class="fs-tool-card tier-${esc(t.tier || 'common')} ${expanded ? 'is-expanded' : ''}">
                <button type="button" class="fs-tool-card-head" data-toggle-tool-card="${t.id}" aria-expanded="${expanded}">
                  <span class="fs-tool-card-left">
                    <img class="fs-tool-icon" src="${toolImagePath(t.id)}" alt="" />
                    <span class="fs-tool-card-body">
                      <span class="fs-tool-card-title">
                        <strong>${esc(t.name)}</strong>
                        <em class="fs-tool-card-role ${isSaleRole ? 'is-sale' : ''}">${esc(roleLabel)}</em>
                        ${sameCount > 0 ? `<em class="fs-tool-card-synergy">同流派 · 已有 ${sameCount} 件</em>` : ''}
                      </span>
                      <span class="fs-tool-card-hook ${isSaleRole ? 'is-sale' : ''}">${esc(shortHook)}</span>
                    </span>
                  </span>
                  <span class="fs-tool-card-right">
                    <small class="fs-tool-card-cue">${expanded ? '收起 ▲' : '看细则 ▼'}</small>
                  </span>
                </button>
                ${expanded ? `
                  <div class="fs-tool-card-drawer">
                    <div class="fs-tool-card-detail"><strong>完整细则：</strong>${esc(t.description)}</div>
                    <div class="fs-tool-card-foot">
                      <span class="fs-tool-card-meta fs-num">${esc(tierLabel)}法器 · 估价 ${basePrice} 文 · 可当 ${pawnVal} 文</span>
                      <button type="button" class="fs-tool-card-confirm" data-pick-tool="${t.id}">确认选取</button>
                    </div>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
      el.querySelectorAll('[data-toggle-tool-card]').forEach(b => b.addEventListener('click', () => {
        const tid = b.dataset.toggleToolCard;
        modal.expandedToolId = modal.expandedToolId === tid ? null : tid;
        playTone('paper');
        renderModal();
      }));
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
          <br>名望 ${s.openingRep} → ${s.rep}${s.partial ? '（从读档时算起）' : ''}
          ${s.rentNotice ? `<br><span class="${s.rentTone === 'bad' ? 'fs-danger-hint' : ''}">${esc(s.rentNotice)}</span>` : ''}
        </div>
        ${s.sealLedgerNotice ? `<div class="fs-chronicle-item"><header>镇店账展柜入账</header><div>${esc(s.sealLedgerNotice)}</div></div>` : ''}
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
          <button type="button" class="fs-choice-btn" id="btnForceEndDay"><span>${(state.misses || 0) >= 1 ? '暂不急售 · 再欠铺租将直接关张' : '暂不急售 · 记欠租并打烊（差额记账，再欠一次将封灶关张）'}</span><span></span></button>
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
    const legacyInfo = settleRunLegacyPoints();
    const epilogues = buildCharacterEpilogues();
    const hasEntry = !!document.getElementById('spotEntry');
    const unlockedNow = Array.isArray(state.newlyUnlockedFurnaces) ? state.newlyUnlockedFurnaces : [];
    const unlockedNames = unlockedNow.map(id => getFurnaceDef(id).name);
    const runRank = clampExamRank(state.examRank || 0);
    const unlockedRankNow = Number.isFinite(state.newlyUnlockedRank) && state.newlyUnlockedRank > 0 ? state.newlyUnlockedRank : null;

    main.innerHTML = `
      <div class="fs-modal fs-finish-card" style="margin:28px auto;text-align:center;">
        <h2>${esc(heading)}</h2>
        ${subline ? `<p class="fs-subtext" style="margin-top:4px;font-weight:700;color:var(--cinnabar-dark);">${esc(subline)}</p>` : ''}
        <div class="fs-receipt-box fs-num">
          存活 <strong>第 ${state.day}/21 天</strong> · 最高转数 <strong>${maxTurn} 转</strong> · 累计售丹 <strong>${state.stats.sold} 枚</strong>
          <br>常驻法器 <strong>${state.equipped.length}/${state.slots} 件</strong> · 最终名望 <strong>${state.rep}/10</strong> · 结余铜钱 <strong>${state.coins} 文</strong>
          <br>本局获得传承点 <strong>+${legacyInfo.earned}</strong>${runRank > 0 ? `（${runRank}阶 +${runRank * 10}%）` : ''} · 当前总传承点 <strong>${legacyInfo.total}</strong>
        </div>
        ${unlockedRankNow !== null ? `<div class="fs-furnace-unlock-banner fs-rank-unlock-banner">进阶解锁：已开启 <strong>${unlockedRankNow} 阶考级</strong>（${esc(getExamRankDef(unlockedRankNow).name)}）</div>` : ''}
        ${unlockedNames.length > 0 ? `<div class="fs-furnace-unlock-banner">解锁新丹炉：<strong>${esc(unlockedNames.join('、'))}</strong> · 下局开炉可选用</div>` : ''}
        ${state.equipped.length > 0 ? `<p class="fs-subtext">携炉法器：${state.equipped.map(id => TOOL_DEFS.find(t => t.id === id)?.name || id).join('、')}${getReserveTools().length > 0 ? ` · 备匣：${getReserveTools().map(id => TOOL_DEFS.find(t => t.id === id)?.name || id).join('、')}` : ''}</p>` : ''}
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
          <button type="button" class="fs-btn-gold" id="btnOpenLegacyFinish">丹坊传承（当前 ${legacyInfo.total} 点）</button>
          <button type="button" class="fs-btn-primary" id="btnFinishRestart">再来一局</button>
          ${hasEntry ? '<button type="button" id="btnReturnToEntryFinish">返回标题页</button>' : ''}
          <button type="button" id="btnExportPlaytestSummary">导出本局记录 (JSON)</button>
        </div>
      </div>
    `;
    document.getElementById('btnOpenLegacyFinish')?.addEventListener('click', openLegacyModal);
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
    if (counterToolsOpen && !e.target.closest('#fsCounterToolsWrap')) {
      counterToolsOpen = false;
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
    if (selectedToolId || counterToolsOpen) {
      selectedToolId = null;
      counterToolsOpen = false;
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
    flipPillNature,
    activateSafeBuffer,
    claimDay1AdTool,
    collectPill,
    reforgePill,
    quickSellBest,
    earlyFinalSubmit,
    startPill,
    commitHeldPrimer,
    endDay: (force = true) => endDay(force),
    buyUpgrade,
    pawnTool,
    buyToolFromShop,
    rerollToolShop,
    openToolShopModal,
    getToolBuyPrice,
    getToolPawnPrice,
    ensureToolShopPicks,
    canRerollToolShop,
    isToolUnlocked,
    toolImagePath,
    pillTradeInValue,
    calcRepMilestoneGift,
    checkRepToolMilestone,
    repTierInfo,
    getMeta: loadMetaState,
    getFurnaceDefs: () => FURNACE_TYPE_DEFS.map(d => ({ ...d })),
    getExamRankDefs: () => EXAM_RANK_DEFS.map(d => ({ ...d })),
    selectMetaRank,
    getFinalRequirements,
    nextRentInfo,
    isFinalQualified,
    isFurnaceUnlocked,
    unlockMetaFurnace,
    selectMetaFurnace,
    getCounterToolSlots: () => getCounterToolSlots(state),
    getRitualChargeMax: () => getRitualChargeMax(state),
    maxSlotsUnlocked: () => maxSlotsUnlocked(state),
    buyMetaUpgrade,
    openLegacyModal,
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
    reset: (skip = true, furnaceType = 'standard', examRank = 0) => {
      cancelPendingRefine();
      stopHoldRefine();
      resetJuiceEffects();
      lastRefineAppreciationMs = 0;
      clearToast();
      state = newGameState(skip, furnaceType, examRank);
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
        const rep = Number.isFinite(data.rep) ? data.rep : 1;
        return { kind: 'valid', summary: `第 ${data.day} 天 · ${coins} 铜钱 · ${rep} 名望` };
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
        const furnaceNavBtn = document.getElementById('spotFurnaceButton');
        if (furnaceNavBtn) {
          const meta = loadMetaState();
          const selDef = getFurnaceDef(meta.selectedFurnaceId);
          furnaceNavBtn.textContent = meta.selectedRank > 0
            ? `择炉·${selDef.name}·${meta.selectedRank}阶`
            : `择炉·${selDef.name}`;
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

    // 主菜单动态挂载「择炉」与「丹坊传承」入口与弹窗（不改 index.html）
    const entryNav = entry.querySelector('.spot-menu nav');
    let openFurnaceDialog = null;
    if (entryNav && !document.getElementById('spotFurnaceButton')) {
      const sepF = document.createElement('i');
      sepF.setAttribute('aria-hidden', 'true');
      const furnaceBtn = document.createElement('button');
      furnaceBtn.type = 'button';
      furnaceBtn.id = 'spotFurnaceButton';
      {
        const initMeta = loadMetaState();
        const initName = getFurnaceDef(initMeta.selectedFurnaceId).name;
        furnaceBtn.textContent = initMeta.selectedRank > 0 ? `择炉·${initName}·${initMeta.selectedRank}阶` : `择炉·${initName}`;
      }
      entryNav.appendChild(sepF);
      entryNav.appendChild(furnaceBtn);

      const furnaceDialog = document.createElement('dialog');
      furnaceDialog.id = 'spotFurnaceDialog';
      furnaceDialog.setAttribute('aria-label', '择炉开坊');
      entry.appendChild(furnaceDialog);

      let furnaceConfirmCallback = null;
      const renderEntryFurnaceDialog = (confirmMode = false) => {
        const meta = loadMetaState();
        const selectedId = meta.selectedFurnaceId || 'standard';
        const selectedRank = clampExamRank(meta.selectedRank, meta.maxUnlockedRank);
        const rankDef = getExamRankDef(selectedRank);
        const activeEffects = getActiveExamRankEffects(selectedRank);
        furnaceDialog.innerHTML = `
          <header>
            <h2>${confirmMode ? '择炉开坊' : '丹炉图册'}</h2>
            <button type="button" data-close>合上 ×</button>
          </header>
          <p class="spot-legacy-sub">已解锁 ${meta.unlockedFurnaces.length}/${FURNACE_TYPE_DEFS.length} 座 · 当前选用：<strong>${esc(getFurnaceDef(selectedId).name)}</strong>${meta.maxUnlockedRank > 0 ? ` · 考级：<strong>${selectedRank}阶 ${esc(rankDef.name)}</strong>` : ''}</p>
          <div class="spot-furnace-list">
            ${FURNACE_TYPE_DEFS.map(f => {
              const unlocked = f.id === 'standard' || meta.unlockedFurnaces.includes(f.id);
              const selected = unlocked && selectedId === f.id;
              const wins = meta.furnaceWins?.[f.id] || 0;
              const maxRank = meta.furnaceMaxRank?.[f.id] || 0;
              return `
                <button type="button" class="spot-furnace-card ${selected ? 'is-selected' : ''} ${!unlocked ? 'is-locked' : ''}" data-select-furnace="${f.id}" ${!unlocked ? 'disabled' : ''}>
                  <div class="spot-furnace-head">
                    <strong>${esc(f.name)}</strong>
                    <span class="spot-furnace-meta">
                      <em class="fs-note-seal">${esc(f.tag)}</em>
                      ${maxRank > 0 ? `<em class="spot-furnace-rank fs-num">最高 ${maxRank} 阶</em>` : ''}
                      ${wins > 0 ? `<em class="spot-furnace-win fs-num">通关 ${wins}</em>` : ''}
                      ${selected ? '<em class="spot-furnace-cur">已选用</em>' : !unlocked ? '<em class="spot-furnace-lock">未解锁</em>' : ''}
                    </span>
                  </div>
                  <div class="spot-furnace-pros">利：${esc(f.pros)}</div>
                  <div class="spot-furnace-cons">弊：${esc(f.cons)}</div>
                  ${!unlocked ? `<div class="spot-furnace-unlock">解锁：${esc(f.unlockHint)}</div>` : ''}
                </button>
              `;
            }).join('')}
          </div>
          ${meta.maxUnlockedRank > 0 ? `
            <div class="spot-rank-panel">
              <div class="spot-rank-head">
                <strong>进阶考级</strong>
                <span class="spot-rank-bonus fs-num">传承点 +${selectedRank * 10}%</span>
              </div>
              <div class="spot-rank-stepper">
                <button type="button" class="spot-rank-step-btn" id="btnRankPrev" aria-label="降低考级" ${selectedRank <= 0 ? 'disabled' : ''}>◀</button>
                <div class="spot-rank-current">
                  <strong class="fs-num">${selectedRank} 阶 · ${esc(rankDef.name)}</strong>
                  <small class="fs-num">已解锁 0～${meta.maxUnlockedRank} 阶</small>
                </div>
                <button type="button" class="spot-rank-step-btn" id="btnRankNext" aria-label="提高考级" ${selectedRank >= meta.maxUnlockedRank ? 'disabled' : ''}>▶</button>
              </div>
              ${activeEffects.length > 0
                ? `<ul class="spot-rank-effects">${activeEffects.map(eff => `<li><strong>${eff.rank}阶 ${esc(eff.name)}：</strong>${esc(eff.summary)}</li>`).join('')}</ul>`
                : '<p class="spot-rank-none">常规规则，无额外考级压迫。</p>'}
            </div>
          ` : ''}
          ${confirmMode ? `
            <div class="spot-furnace-confirm-bar">
              <button type="button" class="fs-btn-primary" id="btnConfirmStartFurnace">确认开炉 · ${esc(getFurnaceDef(selectedId).name)}${selectedRank > 0 ? ` · ${selectedRank}阶` : ''}</button>
            </div>
          ` : ''}
        `;
        furnaceDialog.querySelector('[data-close]')?.addEventListener('click', () => {
          furnaceConfirmCallback = null;
          furnaceDialog.close();
        });
        furnaceDialog.querySelectorAll('[data-select-furnace]').forEach(btn => {
          btn.addEventListener('click', () => {
            if (selectMetaFurnace(btn.dataset.selectFurnace)) {
              playTone('ui_click');
              updateEntry();
              renderEntryFurnaceDialog(confirmMode);
            } else {
              playTone('ui_deny');
            }
          });
        });
        furnaceDialog.querySelector('#btnRankPrev')?.addEventListener('click', () => {
          if (selectMetaRank(selectedRank - 1)) {
            playTone('ui_click');
            updateEntry();
            renderEntryFurnaceDialog(confirmMode);
          } else {
            playTone('ui_deny');
          }
        });
        furnaceDialog.querySelector('#btnRankNext')?.addEventListener('click', () => {
          if (selectMetaRank(selectedRank + 1)) {
            playTone('ui_click');
            updateEntry();
            renderEntryFurnaceDialog(confirmMode);
          } else {
            playTone('ui_deny');
          }
        });
        furnaceDialog.querySelector('#btnConfirmStartFurnace')?.addEventListener('click', () => {
          const cb = furnaceConfirmCallback;
          furnaceConfirmCallback = null;
          furnaceDialog.close();
          if (typeof cb === 'function') cb();
        });
      };

      openFurnaceDialog = (onConfirm = null) => {
        furnaceConfirmCallback = onConfirm;
        renderEntryFurnaceDialog(typeof onConfirm === 'function');
        if (!furnaceDialog.open) furnaceDialog.showModal();
      };
      furnaceBtn.addEventListener('click', () => openFurnaceDialog(null));
    }

    if (entryNav && !document.getElementById('spotLegacyButton')) {
      const sep = document.createElement('i');
      sep.setAttribute('aria-hidden', 'true');
      const legacyBtn = document.createElement('button');
      legacyBtn.type = 'button';
      legacyBtn.id = 'spotLegacyButton';
      legacyBtn.textContent = '丹坊传承';
      entryNav.appendChild(sep);
      entryNav.appendChild(legacyBtn);

      const legacyDialog = document.createElement('dialog');
      legacyDialog.id = 'spotLegacyDialog';
      legacyDialog.setAttribute('aria-label', '丹坊传承');
      entry.appendChild(legacyDialog);

      const renderEntryLegacyDialog = () => {
        const meta = loadMetaState();
        const groups = ['进阶机制解锁', '开局遗产', '保底底蕴'];
        legacyDialog.innerHTML = `
          <header>
            <h2>丹坊传承 · ${meta.legacyPoints} 点</h2>
            <button type="button" data-close>合上 ×</button>
          </header>
          <p class="spot-legacy-sub fs-num">已历 ${meta.runsCompleted} 局 · 累计传承点 ${meta.totalEarned}</p>
          <div class="spot-legacy-list">
            ${groups.map(groupName => {
              const items = META_UPGRADE_DEFS.filter(d => d.group === groupName);
              return `
                <div class="fs-upgrade-group-title">${esc(groupName)}</div>
                ${items.map(d => {
                  const lv = meta.upgrades[d.id] || 0;
                  const maxed = lv >= d.maxLevel;
                  const cost = maxed ? null : d.costs[lv];
                  const canBuy = !maxed && meta.legacyPoints >= cost;
                  return `
                    <div class="fs-upgrade-row">
                      <div>
                        <strong class="fs-num">${esc(d.name)}（${lv}/${d.maxLevel}）</strong>
                        <small>${esc(d.desc)}</small>
                      </div>
                      <button type="button" class="fs-upgrade-btn fs-num ${canBuy ? 'fs-btn-gold' : ''}" data-entry-meta-buy="${d.id}" ${!canBuy ? 'disabled' : ''}>${maxed ? '已满级' : `${cost} 点`}</button>
                    </div>
                  `;
                }).join('')}
              `;
            }).join('')}
          </div>
        `;
        legacyDialog.querySelector('[data-close]')?.addEventListener('click', () => legacyDialog.close());
        legacyDialog.querySelectorAll('[data-entry-meta-buy]').forEach(btn => {
          btn.addEventListener('click', () => {
            const res = buyMetaUpgrade(btn.dataset.entryMetaBuy);
            if (res.ok) {
              playTone('upgrade');
              renderEntryLegacyDialog();
            } else {
              playTone('ui_deny');
            }
          });
        });
      };

      legacyBtn.addEventListener('click', () => {
        renderEntryLegacyDialog();
        legacyDialog.showModal();
      });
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
      focusedGuestId = null;
      clearCounterTransition();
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
    const launchEmptyNewRun = () => {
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
    };
    startButton.addEventListener('click', () => {
      if (selectedSlotState === 'corrupt') {
        wipeCurrentSlot();
        return;
      }
      if (selectedSlotState === 'empty') {
        const meta = loadMetaState();
        if ((meta.unlockedFurnaces.length >= 2 || (meta.maxUnlockedRank || 0) >= 1) && typeof openFurnaceDialog === 'function') {
          openFurnaceDialog(launchEmptyNewRun);
          return;
        }
        launchEmptyNewRun();
        return;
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
