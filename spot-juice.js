/* =========================================================
   《九转丹坊》现货版独立表现层：常驻视听特效模块 (SpotJuice)
   纯表现层解耦：不修改任何数值、概率、随机流或核心状态机。
   ========================================================= */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  const PENTATONIC = [
    523.25, 587.33, 659.25, 783.99, 880.0,
    1046.5, 1174.66, 1318.51, 1567.98
  ];

  // 外置采样激活登记表：仅对登记存在的文件发起 fetch；
  // 放入 assets/audio/ 后可在此登记或通过 window.AlchemyAudioFiles 覆写，如 { start: 'furnace_start.ogg' } 或 { start: true }
  // 当前已启用 21 条正式 .ogg（8 条原创高光 SFX + 9 条 Sonniss GDC 2026 实录 + 4 条物理建模非弦类成品；仅 bgm 待补）
  const AVAILABLE_AUDIO_FILES = {
    start: true,
    damage: true,
    explode: true,
    protect: true,
    ritual_ready: true,
    immortal_pill: true,
    inspector_warn: true,
    stamp: true,
    collect: true,
    sell: true,
    equip_tool: true,
    paper: true,
    rush_start: true,
    day_turn: true,
    upgrade: true,
    artifact_offer: true,
    ui_deny: true,
    ui_click: true,
    guqin_note: true,
    jade_qing_note: true,
    ambience: true
  };
  const AUDIO_FILE_DEFAULTS = {
    start: 'furnace_start.ogg',
    damage: 'pill_crack.ogg',
    explode: 'furnace_explode.ogg',
    protect: 'bronze_protect.ogg',
    ritual_ready: 'bell_ritual.ogg',
    immortal_pill: 'immortal_pill.ogg',
    inspector_warn: 'drum_inspector.ogg',
    sell: 'coins_sell.ogg',
    stamp: 'seal_stamp.ogg',
    collect: 'pill_jar.ogg',
    equip_tool: 'equip_tool.ogg',
    paper: 'paper_turn.ogg',
    rush_start: 'rush_start.ogg',
    day_turn: 'day_turn.ogg',
    upgrade: 'upgrade.ogg',
    artifact_offer: 'artifact_offer.ogg',
    ui_deny: 'ui_deny.ogg',
    ui_click: 'ui_click.ogg',
    guqin_note: 'guqin_note.ogg',
    jade_qing_note: 'jade_qing_note.ogg',
    ambience: 'amb_hearth_loop.ogg',
    bgm: 'bgm_daily.ogg'
  };
  // 分层混音增益表：轻交互(-30~-27dB) < 高频常规动作(-26~-24.8dB) < 中高光(-24~-23dB) < 仪式与危机高光(-22.8~-21.8dB)
  const SAMPLE_PLAYBACK_GAIN = {
    start: 0.23,
    damage: 0.22,
    explode: 0.34,
    protect: 0.28,
    ritual_ready: 0.28,
    immortal_pill: 0.34,
    inspector_warn: 0.19,
    stamp: 0.18,
    collect: 0.29,
    sell: 0.48,
    equip_tool: 0.25,
    paper: 0.18,
    rush_start: 0.25,
    day_turn: 0.30,
    upgrade: 0.34,
    artifact_offer: 0.25,
    ui_deny: 0.21,
    ui_click: 0.15,
    guqin_note: 0.28,
    jade_qing_note: 0.38
  };
  // 旋律/钟磬类音效保持原音高，不叠加随机微变调
  const FIXED_PITCH_KINDS = {
    upgrade: true,
    artifact_offer: true,
    immortal_pill: true,
    day_turn: true,
    ritual_ready: true,
    inspector_warn: true
  };
  const GUQIN_ROOT_HZ = 1320.3;     // guqin_note.ogg 实录硬木琴条单音（E6=1320.3Hz）
  const JADE_QING_ROOT_HZ = 392.0;  // jade_qing_note.ogg 物理青玉磬单音（G4=392Hz）
  const STEP_MOTIF_SAFE = [587.33, 523.25, 587.33, 659.25];  // 稳火期：D5-C5-D5-E5 锚点微摆
  const STEP_MOTIF_WARM = [587.33, 659.25, 698.46, 659.25];  // 升温期：D5-E5-F5-E5 羽调微紧
  const STEP_MOTIF_HIGH = [659.25, 698.46, 783.99, 698.46];  // 高险期：E5-F5-G5-F5 悬留蓄势
  const RELAY_ANCHOR_NOTES = [587.33, 523.25, 659.25, 587.33, 880.0];
  const DEFAULT_SAMPLE_GAIN = 0.24;
  const AMBIENCE_SAMPLE_GAIN = 0.13;
  const BGM_BUS_GAIN = 0.12;

  const SFX_THROTTLE_MS = {
    fan_whoosh: 80,
    hearth_roar: 100,
    relay: 55,
    ui_click: 45,
    ui_deny: 60,
    paper: 50,
    step: 40,
    fan: 40
  };
  const SAMPLE_PITCH_TABLE = [0.96, 1.0, 0.98, 1.03, 0.97, 1.04, 0.99, 1.02];
  const WHOOSH_FREQ_MOD = [0.94, 1.02, 0.97, 1.06, 0.96, 1.04];
  const CRACKLE_DELAY_MS = [1080, 1490, 960, 1740, 1260, 1580];
  const CRACKLE_FREQ_OFF = [0.15, 0.62, 0.34, 0.88, 0.48, 0.75];

  let audioCtx = null;
  let audioGraph = null;
  let noiseBuffer = null;
  let pinkNoiseBuffer = null;
  const audioPrefs = { sfx: true, ambience: true, bgm: true };
  let soundEnabled = true;
  let audioUnlocked = false;
  let preloadStarted = false;
  const sampleBuffers = Object.create(null);
  const sampleStates = Object.create(null); // 'loading' | 'ready' | 'missing'
  const lastSfxAt = Object.create(null);
  const activeSfxNodes = new Set();
  let samplePitchIdx = 0;
  let stepPhraseIdx = 0;
  let whooshModIdx = 0;
  let crackleIdx = 0;

  let ambNode = null;
  let ambActive = false;
  let ambScene = 'furnace';
  let ambRisk = 0;
  let crackleTimer = 0;
  let visibilityBound = false;
  let hearthRoarCounter = 0;
  let bgmNode = null;
  let bgmLoadPending = false;

  const HEARTH_ROAR_OFFSETS = [
    [0.14, 0.22, 0.18, 0.31],
    [0.68, 0.45, 0.72, 0.54],
    [0.39, 0.76, 0.29, 0.83],
    [0.87, 0.19, 0.61, 0.41],
    [0.52, 0.63, 0.88, 0.17],
    [0.26, 0.91, 0.44, 0.69]
  ];

  let fxLayer = null;
  let fxCanvas = null;
  let fxDom = null;
  let ctx = null;
  let dpr = 1;
  let viewW = 0;
  let viewH = 0;

  const particles = [];
  const rings = [];
  const windArcs = [];
  const relayBeams = [];
  const yuanBeads = [];
  const convergeDots = [];
  const craftStats = {
    runeSweeps: 0,
    crackGlows: 0,
    shieldArcs: 0,
    toolRelays: 0,
    nineTurnRituals: 0,
    lastEventAt: 0
  };
  let rafId = 0;
  let lastFrameAt = 0;
  let resizeBound = false;
  const activeTimers = new Set();
  const windupTimers = new Set();
  let windupState = { active: false, whooshed: false };

  function isFeelPreview() {
    try {
      return typeof window !== 'undefined' && window.location && /[?&]feelPreview=1(?:&|$)/.test(window.location.search || '');
    } catch (_) {
      return false;
    }
  }

  function isAutomatedSkip() {
    try {
      return typeof navigator !== 'undefined' && !!navigator.webdriver && !isFeelPreview();
    } catch (_) {
      return false;
    }
  }

  function isReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function safeRect(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return null;
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }

  function ensureLayer() {
    if (fxLayer && fxCanvas && fxDom && document.body && document.body.contains(fxLayer)) {
      return true;
    }
    if (!document.body) return false;

    fxLayer = document.getElementById('fsFxLayer');
    if (!fxLayer) {
      fxLayer = document.createElement('div');
      fxLayer.className = 'fs-fx-layer';
      fxLayer.id = 'fsFxLayer';
      fxLayer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(fxLayer);
    }

    fxCanvas = document.getElementById('fsFxCanvas');
    if (!fxCanvas) {
      fxCanvas = document.createElement('canvas');
      fxCanvas.className = 'fs-fx-canvas';
      fxCanvas.id = 'fsFxCanvas';
      fxLayer.appendChild(fxCanvas);
    }

    fxDom = document.getElementById('fsFxDom');
    if (!fxDom) {
      fxDom = document.createElement('div');
      fxDom.className = 'fs-fx-dom';
      fxDom.id = 'fsFxDom';
      fxLayer.appendChild(fxDom);
    }

    ctx = fxCanvas.getContext ? fxCanvas.getContext('2d') : null;
    syncCanvasSize();

    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener('resize', syncCanvasSize, { passive: true });
    }
    return true;
  }

  function syncCanvasSize() {
    if (!fxCanvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1280);
    viewH = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 720);
    fxCanvas.width = Math.round(viewW * dpr);
    fxCanvas.height = Math.round(viewH * dpr);
    fxCanvas.style.width = viewW + 'px';
    fxCanvas.style.height = viewH + 'px';
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function canFetchAudioFiles() {
    try {
      return !(typeof window !== 'undefined' && window.location && window.location.protocol === 'file:');
    } catch (_) {
      return false;
    }
  }

  function resolveSampleUrls(kind) {
    let custom = null;
    try {
      if (typeof window !== 'undefined' && window.AlchemyAudioFiles && typeof window.AlchemyAudioFiles === 'object') {
        custom = window.AlchemyAudioFiles;
      }
    } catch (_) {}
    const hasCustom = !!(custom && Object.prototype.hasOwnProperty.call(custom, kind));
    const entry = hasCustom ? custom[kind] : AVAILABLE_AUDIO_FILES[kind];
    if (!entry) return [];
    const list = Array.isArray(entry)
      ? entry
      : entry === true
        ? [AUDIO_FILE_DEFAULTS[kind]]
        : [String(entry)];
    return list
      .filter(v => typeof v === 'string' && v.trim())
      .map(name => {
        const clean = name.trim();
        return clean.startsWith('assets/audio/') ? clean : 'assets/audio/' + clean;
      });
  }

  function createStoneRoomImpulse(ac) {
    const dur = 0.22;
    const len = Math.max(64, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x51a9c37d;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      const t = i / ac.sampleRate;
      // 极轻木石腔室短反射：快速指数衰减并随时间略微变暗
      const env = Math.exp(-t / 0.056) * (1 - i / len);
      lp = lp * 0.48 + white * 0.52;
      data[i] = lp * env;
    }
    return buf;
  }

  function ensureAudioGraph(ac) {
    if (audioGraph && audioGraph.ac === ac) return audioGraph;
    try {
      const compressor = ac.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ac.currentTime);
      compressor.knee.setValueAtTime(12, ac.currentTime);
      compressor.ratio.setValueAtTime(6, ac.currentTime);
      compressor.attack.setValueAtTime(0.004, ac.currentTime);
      compressor.release.setValueAtTime(0.14, ac.currentTime);
      compressor.connect(ac.destination);

      const masterGain = ac.createGain();
      masterGain.gain.setValueAtTime(0.95, ac.currentTime);
      masterGain.connect(compressor);

      const sfxBus = ac.createGain();
      sfxBus.gain.setValueAtTime(audioPrefs.sfx ? 1 : 0.0001, ac.currentTime);
      sfxBus.connect(masterGain);

      // 木石房间短反射湿声支路（并联，创建失败静默直连）
      try {
        const convolver = ac.createConvolver();
        convolver.buffer = createStoneRoomImpulse(ac);
        const wetGain = ac.createGain();
        wetGain.gain.setValueAtTime(0.14, ac.currentTime);
        sfxBus.connect(wetGain);
        wetGain.connect(convolver);
        convolver.connect(masterGain);
      } catch (_) {}

      const ambBus = ac.createGain();
      ambBus.gain.setValueAtTime(audioPrefs.ambience ? 1 : 0.0001, ac.currentTime);
      ambBus.connect(masterGain);

      const bgmBus = ac.createGain();
      bgmBus.gain.setValueAtTime(audioPrefs.bgm ? BGM_BUS_GAIN : 0.0001, ac.currentTime);
      bgmBus.connect(masterGain);

      audioGraph = { ac, masterGain, compressor, sfxBus, ambBus, bgmBus };
      return audioGraph;
    } catch (_) {
      return null;
    }
  }

  function decodeBufferSafe(ac, arrBuf) {
    return new Promise((resolve, reject) => {
      try {
        const maybePromise = ac.decodeAudioData(
          arrBuf,
          decoded => resolve(decoded),
          err => reject(err)
        );
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve, reject);
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  function loadRegisteredSample(ac, kind) {
    if (sampleBuffers[kind]) return Promise.resolve(sampleBuffers[kind]);
    if (sampleStates[kind] === 'loading' || sampleStates[kind] === 'missing') return Promise.resolve(null);
    if (!canFetchAudioFiles() || typeof fetch !== 'function') {
      sampleStates[kind] = 'missing';
      return Promise.resolve(null);
    }
    const urls = resolveSampleUrls(kind);
    if (!urls.length) {
      sampleStates[kind] = 'missing';
      return Promise.resolve(null);
    }
    sampleStates[kind] = 'loading';
    let idx = 0;
    function tryNext() {
      if (idx >= urls.length) {
        sampleStates[kind] = 'missing';
        return Promise.resolve(null);
      }
      const url = urls[idx++];
      return fetch(url)
        .then(res => {
          if (!res || !res.ok) throw new Error('status');
          return res.arrayBuffer();
        })
        .then(arr => decodeBufferSafe(ac, arr))
        .then(decoded => {
          if (!decoded) throw new Error('decode');
          sampleBuffers[kind] = decoded;
          sampleStates[kind] = 'ready';
          if (kind === 'ambience' && ambActive && audioPrefs.ambience && audioUnlocked && !document.hidden && !isReducedMotion() && (!ambNode || !ambNode.usingSample)) {
            stopAmbience();
            syncAmbience({ active: ambActive, scene: ambScene, riskExplode: ambRisk });
          }
          return decoded;
        })
        .catch(() => tryNext());
    }
    return tryNext();
  }

  function preloadRegisteredSamples(ac) {
    if (preloadStarted || !ac) return;
    preloadStarted = true;
    if (!canFetchAudioFiles()) return;
    Object.keys(AUDIO_FILE_DEFAULTS).forEach(kind => {
      if (resolveSampleUrls(kind).length > 0) {
        loadRegisteredSample(ac, kind).catch(() => {});
      }
    });
  }

  function bindAudioVisibility() {
    if (visibilityBound || typeof document === 'undefined') return;
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopAmbience();
        pauseBgm();
      } else {
        if (ambActive && audioPrefs.ambience && audioUnlocked) {
          syncAmbience({ active: ambActive, scene: ambScene, riskExplode: ambRisk });
        }
        if (audioPrefs.bgm && audioUnlocked) {
          playBgm();
        }
      }
    });
  }

  function getAudioCtx(allowWhileSfxMuted) {
    if (!allowWhileSfxMuted && !audioPrefs.sfx) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      audioUnlocked = true;
      ensureAudioGraph(audioCtx);
      bindAudioVisibility();
      preloadRegisteredSamples(audioCtx);
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function trackSfxNode(node) {
    activeSfxNodes.add(node);
    const cleanup = () => activeSfxNodes.delete(node);
    try {
      node.addEventListener('ended', cleanup, { once: true });
    } catch (_) {
      node.onended = cleanup;
    }
  }

  function stopActiveSfxNodes() {
    activeSfxNodes.forEach(node => {
      try { node.stop(); } catch (_) {}
      try { node.disconnect(); } catch (_) {}
    });
    activeSfxNodes.clear();
  }

  function getNoiseBuffer(ac) {
    if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer;
    const len = Math.floor(ac.sampleRate * 0.8);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x13579bdf;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
  }

  function getPinkNoiseBuffer(ac) {
    if (pinkNoiseBuffer && pinkNoiseBuffer.sampleRate === ac.sampleRate) return pinkNoiseBuffer;
    const len = Math.floor(ac.sampleRate * 2.5);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x2468ace1;
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    // 120ms 首尾等功率交叉淡化，消除 2.5s 循环接缝
    const fadeLen = Math.min(Math.floor(len * 0.25), Math.floor(ac.sampleRate * 0.12));
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      const fadeIn = Math.sin(t * Math.PI * 0.5);
      const fadeOut = Math.cos(t * Math.PI * 0.5);
      const head = data[i];
      const tail = data[len - fadeLen + i];
      data[i] = head * fadeIn + tail * fadeOut;
      data[len - fadeLen + i] = tail * fadeIn + head * fadeOut;
    }
    pinkNoiseBuffer = buf;
    return buf;
  }

  function getSfxOut(ac, opts) {
    if (opts && opts.dest) return opts.dest;
    return (audioGraph && audioGraph.ac === ac && audioGraph.sfxBus) || ac.destination;
  }

  function playToneNode(ac, opts) {
    const now = opts.time != null ? opts.time : ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freq, now);
    if (opts.freqEnd != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), now + opts.dur);
    }
    const peak = opts.gain || 0.06;
    const attack = opts.attack || 0.008;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur);
    osc.connect(gain);
    gain.connect(getSfxOut(ac, opts));
    if (!opts.untracked) trackSfxNode(osc);
    osc.start(now);
    osc.stop(now + opts.dur + 0.025);
  }

  function playNoiseNode(ac, opts) {
    const now = opts.time != null ? opts.time : ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = opts.pink ? getPinkNoiseBuffer(ac) : getNoiseBuffer(ac);
    const filter = ac.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.freq || 800, now);
    if (opts.freqMid != null) {
      const midAt = now + opts.dur * (opts.midRatio != null ? opts.midRatio : 0.42);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqMid), midAt);
      if (opts.freqEnd != null) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), now + opts.dur);
      }
    } else if (opts.freqEnd != null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), now + opts.dur);
    }
    if (opts.q != null) {
      filter.Q.setValueAtTime(opts.q, now);
      if (opts.qEnd != null) {
        filter.Q.linearRampToValueAtTime(opts.qEnd, now + opts.dur);
      }
    }

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(opts.gain || 0.05, now + (opts.attack || 0.01));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getSfxOut(ac, opts));
    if (!opts.untracked) trackSfxNode(src);
    src.start(now);
    src.stop(now + opts.dur + 0.025);
  }

  function playGuqingStrike(ac, baseFreq, time, opts) {
    const o = opts || {};
    const scale = o.scale || 1;
    const dur = o.dur || 0.36;
    const instKey = (o.instrument === 'jade_qing' && sampleBuffers.jade_qing_note)
      ? 'jade_qing_note'
      : (sampleBuffers.guqin_note ? 'guqin_note' : null);
    if (instKey && sampleBuffers[instKey]) {
      const startAt = time != null ? time : ac.currentTime;
      const src = ac.createBufferSource();
      src.buffer = sampleBuffers[instKey];
      // 支持直接指定目标 Hz（rawFreq: true）或按既有高八度基频映射
      let rate;
      if (o.rawFreq) {
        rate = Math.max(160, baseFreq) / (instKey === 'jade_qing_note' ? JADE_QING_ROOT_HZ : GUQIN_ROOT_HZ);
      } else {
        rate = instKey === 'jade_qing_note'
          ? Math.max(196, baseFreq * 0.5) / JADE_QING_ROOT_HZ
          : Math.max(260, baseFreq) / GUQIN_ROOT_HZ;
      }
      src.playbackRate.setValueAtTime(rate, startAt);
      const gain = ac.createGain();
      const baseGain = (SAMPLE_PLAYBACK_GAIN[instKey] != null ? SAMPLE_PLAYBACK_GAIN[instKey] : DEFAULT_SAMPLE_GAIN) * scale;
      gain.gain.setValueAtTime(baseGain, startAt);
      if (o.lpHz) {
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(o.lpHz, startAt);
        lp.Q.setValueAtTime(0.707, startAt);
        src.connect(lp);
        lp.connect(gain);
      } else {
        src.connect(gain);
      }
      gain.connect(getSfxOut(ac, o));
      trackSfxNode(src);
      src.start(startAt);
      return;
    }
    const fallbackFreq = o.rawFreq ? baseFreq : baseFreq;
    playNoiseNode(ac, { filterType: 'bandpass', freq: 940, freqEnd: 460, q: 2.3, dur: 0.016, attack: 0.002, gain: 0.032 * scale, time });
    playToneNode(ac, { type: 'triangle', freq: Math.max(90, fallbackFreq * 0.48), freqEnd: Math.max(60, fallbackFreq * 0.28), dur: 0.028, attack: 0.002, gain: 0.022 * scale, time });
    playToneNode(ac, { type: 'sine', freq: fallbackFreq, dur, attack: 0.004, gain: 0.054 * scale, time });
    playToneNode(ac, { type: 'sine', freq: fallbackFreq * 2.76, dur: dur * 0.46, attack: 0.003, gain: 0.019 * scale, time });
    playToneNode(ac, { type: 'sine', freq: fallbackFreq * 5.4, dur: dur * 0.2, attack: 0.002, gain: 0.004 * scale, time });
  }

  function playSfx(kind, extra) {
    if (extra && extra.soundEnabled === false) return;
    if (!audioPrefs.sfx) return;

    const minGap = SFX_THROTTLE_MS[kind] || 0;
    if (minGap > 0 && typeof performance !== 'undefined') {
      const pNow = performance.now();
      if (lastSfxAt[kind] != null && (pNow - lastSfxAt[kind]) < minGap) {
        return;
      }
      lastSfxAt[kind] = pNow;
    }

    const ac = getAudioCtx(false);
    if (!ac) return;
    try {
      const now = ac.currentTime;
      if (kind === 'start' || kind === 'explode' || kind === 'collect') {
        stepPhraseIdx = 0;
      }
      const cached = sampleBuffers[kind];
      if (cached) {
        const src = ac.createBufferSource();
        src.buffer = cached;
        const rate = FIXED_PITCH_KINDS[kind]
          ? 1.0
          : SAMPLE_PITCH_TABLE[samplePitchIdx % SAMPLE_PITCH_TABLE.length];
        if (!FIXED_PITCH_KINDS[kind]) {
          samplePitchIdx = (samplePitchIdx + 1) % SAMPLE_PITCH_TABLE.length;
        }
        src.playbackRate.setValueAtTime(rate, now);
        const gain = ac.createGain();
        const sampleGain = SAMPLE_PLAYBACK_GAIN[kind] != null ? SAMPLE_PLAYBACK_GAIN[kind] : DEFAULT_SAMPLE_GAIN;
        gain.gain.setValueAtTime(sampleGain, now);
        src.connect(gain);
        gain.connect(getSfxOut(ac));
        trackSfxNode(src);
        src.start(now);
        // 大额卖出（>= 500 钱）叠加第二枚略高音硬币轻碰，拉开收益层级
        if (kind === 'sell' && extra && Number(extra.earned || 0) >= 500) {
          const src2 = ac.createBufferSource();
          src2.buffer = cached;
          src2.playbackRate.setValueAtTime(rate * 1.08, now + 0.072);
          const g2 = ac.createGain();
          g2.gain.setValueAtTime(sampleGain * 0.78, now + 0.072);
          src2.connect(g2);
          g2.connect(getSfxOut(ac));
          trackSfxNode(src2);
          src2.start(now + 0.072);
        }
        return;
      }

      if (kind === 'start') {
        playToneNode(ac, { type: 'triangle', freq: 142, freqEnd: 62, dur: 0.22, gain: 0.088, time: now });
        playNoiseNode(ac, { filterType: 'bandpass', freq: 520, freqEnd: 240, q: 1.5, dur: 0.16, gain: 0.036, time: now + 0.02 });
        playToneNode(ac, { type: 'sine', freq: 392, dur: 0.24, attack: 0.005, gain: 0.022, time: now + 0.04 });
      } else if (kind === 'door') {
        // 木门吱呀推开 + 轻木栓声
        playNoiseNode(ac, { filterType: 'bandpass', freq: 420, freqMid: 680, freqEnd: 310, midRatio: 0.45, q: 3.2, dur: 0.24, attack: 0.02, gain: 0.038, time: now });
        playToneNode(ac, { type: 'triangle', freq: 196, freqEnd: 262, dur: 0.19, attack: 0.015, gain: 0.032, time: now + 0.01 });
        playToneNode(ac, { type: 'sine', freq: 118, freqEnd: 82, dur: 0.08, attack: 0.003, gain: 0.045, time: now + 0.18 });
      } else if (kind === 'ignite') {
        // 打火石迸火星 + 灶口旺火腾起
        playNoiseNode(ac, { filterType: 'highpass', freq: 2600, freqEnd: 1200, q: 1.6, dur: 0.045, attack: 0.002, gain: 0.055, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 180, freqMid: 620, freqEnd: 240, midRatio: 0.38, q: 1.1, dur: 0.34, attack: 0.03, gain: 0.072, time: now + 0.03 });
        playToneNode(ac, { type: 'triangle', freq: 130, freqEnd: 210, dur: 0.22, attack: 0.02, gain: 0.04, time: now + 0.04 });
      } else if (kind === 'fan_whoosh') {
        const mod = WHOOSH_FREQ_MOD[whooshModIdx % WHOOSH_FREQ_MOD.length];
        whooshModIdx = (whooshModIdx + 1) % WHOOSH_FREQ_MOD.length;
        const highRisk = Number(extra?.riskExplode || 0) >= 0.3;
        const riskMul = highRisk ? 1.14 : 1;
        playNoiseNode(ac, {
          filterType: 'bandpass',
          freq: 300 * mod * riskMul,
          freqMid: 1100 * mod * riskMul,
          freqEnd: 380 * mod,
          midRatio: 0.4,
          q: highRisk ? 1.85 : 1.35,
          dur: 0.19,
          attack: 0.024,
          gain: 0.046,
          time: now
        });
        playNoiseNode(ac, {
          filterType: 'lowpass',
          freq: 420 * mod,
          freqMid: 920 * mod,
          freqEnd: 320 * mod,
          midRatio: 0.4,
          q: 0.85,
          dur: 0.2,
          attack: 0.022,
          gain: 0.028,
          time: now
        });
      } else if (kind === 'hearth_roar') {
        const mod = WHOOSH_FREQ_MOD[(whooshModIdx + 2) % WHOOSH_FREQ_MOD.length];
        const highRisk = Number(extra?.riskExplode || 0) >= 0.3;
        playNoiseNode(ac, {
          filterType: 'lowpass',
          freq: 165 * mod,
          freqMid: (highRisk ? 480 : 420) * mod,
          freqEnd: 180 * mod,
          midRatio: 0.36,
          q: highRisk ? 1.25 : 0.9,
          dur: 0.27,
          attack: 0.028,
          gain: 0.052,
          time: now
        });
        playNoiseNode(ac, {
          filterType: 'bandpass',
          freq: 205 * mod,
          freqMid: 430 * mod,
          freqEnd: 180 * mod,
          midRatio: 0.38,
          q: 1.2,
          dur: 0.24,
          attack: 0.025,
          gain: 0.032,
          time: now + 0.01
        });
        const ro = HEARTH_ROAR_OFFSETS[hearthRoarCounter % HEARTH_ROAR_OFFSETS.length];
        hearthRoarCounter = (hearthRoarCounter + 1) % HEARTH_ROAR_OFFSETS.length;
        playNoiseNode(ac, {
          filterType: 'highpass',
          freq: (highRisk ? 3100 : 2700) + ro[0] * 900,
          freqEnd: 1100,
          q: 1.4,
          dur: 0.018,
          attack: 0.002,
          gain: highRisk ? 0.032 : 0.024,
          time: now + 0.025 + ro[1] * 0.05
        });
        playNoiseNode(ac, {
          filterType: 'highpass',
          freq: 2900 + ro[2] * 1100,
          freqEnd: 1200,
          q: 1.5,
          dur: 0.016,
          attack: 0.002,
          gain: highRisk ? 0.028 : 0.019,
          time: now + 0.085 + ro[3] * 0.06
        });
      } else if (kind === 'fan' || kind === 'step') {
        // 方案 B（悬留归元 + 动态风险调式）：围绕 D 羽/徵锚点克制微摆，随炸炉风险收紧调式与明暗，不再一路爬音阶
        const risk = (extra && extra.riskExplode != null) ? Number(extra.riskExplode) : ambRisk;
        const motif = risk >= 0.28 ? STEP_MOTIF_HIGH : risk >= 0.16 ? STEP_MOTIF_WARM : STEP_MOTIF_SAFE;
        const idx = stepPhraseIdx % motif.length;
        stepPhraseIdx = (stepPhraseIdx + 1) % 4096;
        const noteHz = motif[idx];
        const lpHz = Math.round(2700 + Math.min(0.45, Math.max(0, risk)) * 2100);
        const stepScale = kind === 'fan' ? 0.72 : 0.84;
        playGuqingStrike(ac, noteHz, now, { dur: 0.30, scale: stepScale, rawFreq: true, lpHz });
        // 升温/高险期在悬留音上叠极轻低音 E4 青玉暗影，传达火候收紧
        if (risk >= 0.18 && (idx === 2 || idx === 3) && sampleBuffers.jade_qing_note) {
          const shadowScale = risk >= 0.28 ? 0.24 : 0.15;
          playGuqingStrike(ac, 329.63, now + 0.006, { dur: 0.36, scale: shadowScale, instrument: 'jade_qing', rawFreq: true, lpHz: 1450 });
        }
      } else if (kind === 'big') {
        // 方案 B：D5 + A5 宽厚纯五度同时合击 + 低音 D4 青玉磬托底（非上行琶音），和声瞬间撑开
        playGuqingStrike(ac, 587.33, now, { dur: 0.46, scale: 0.90, rawFreq: true, lpHz: 3300 });
        playGuqingStrike(ac, 880.00, now + 0.008, { dur: 0.44, scale: 0.56, rawFreq: true, lpHz: 2900 });
        if (sampleBuffers.jade_qing_note) {
          playGuqingStrike(ac, 293.66, now + 0.005, { dur: 0.62, scale: 0.62, instrument: 'jade_qing', rawFreq: true, lpHz: 2000 });
        } else {
          playGuqingStrike(ac, 293.66, now + 0.005, { dur: 0.48, scale: 0.46, rawFreq: true });
        }
      } else if (kind === 'hold') {
        playToneNode(ac, { type: 'triangle', freq: 168, freqEnd: 142, dur: 0.11, gain: 0.02, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 320, freqEnd: 185, q: 0.9, dur: 0.09, gain: 0.018, time: now });
      } else if (kind === 'damage') {
        // 彻底移除锯齿波：瓷胎细裂双脉冲瞬态 + 低闷瓷震
        playNoiseNode(ac, { filterType: 'highpass', freq: 2800, freqEnd: 1400, q: 2.8, dur: 0.055, attack: 0.001, gain: 0.058, time: now });
        playNoiseNode(ac, { filterType: 'bandpass', freq: 2300, freqEnd: 1350, q: 4.5, dur: 0.028, attack: 0.001, gain: 0.048, time: now + 0.022 });
        playToneNode(ac, { type: 'triangle', freq: 148, freqEnd: 68, dur: 0.14, attack: 0.003, gain: 0.055, time: now });
      } else if (kind === 'protect') {
        playToneNode(ac, { type: 'sine', freq: 220, dur: 0.6, attack: 0.005, gain: 0.064, time: now });
        playToneNode(ac, { type: 'sine', freq: 222.8, dur: 0.58, attack: 0.005, gain: 0.048, time: now });
        playToneNode(ac, { type: 'sine', freq: 220 * 2.76, dur: 0.3, attack: 0.003, gain: 0.022, time: now });
        playNoiseNode(ac, { filterType: 'bandpass', freq: 860, q: 2.0, dur: 0.018, attack: 0.002, gain: 0.026, time: now });
      } else if (kind === 'explode') {
        // 彻底移除锯齿波：低频三角波闷雷 + 低通气浪 + 延迟 90ms 铜盖磕碰 + 炭灰散落
        playToneNode(ac, { type: 'triangle', freq: 95, freqEnd: 30, dur: 0.38, attack: 0.003, gain: 0.135, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 920, freqEnd: 120, q: 0.85, dur: 0.52, attack: 0.004, gain: 0.095, time: now });
        [418, 704, 1146].forEach((cf, idx) => {
          playToneNode(ac, { type: 'sine', freq: cf, freqEnd: cf * 0.94, dur: 0.24 - idx * 0.04, attack: 0.002, gain: 0.026 - idx * 0.006, time: now + 0.09 + idx * 0.025 });
        });
        playNoiseNode(ac, { filterType: 'highpass', freq: 2200, freqEnd: 900, q: 1.2, dur: 0.22, attack: 0.01, gain: 0.032, time: now + 0.14 });
      } else if (kind === 'node') {
        // 方案 B（慢拍下行归元）：A4 -> E4 -> D4 依次沉稳落回主音，渐强收束
        playGuqingStrike(ac, 440.00, now, { dur: 0.56, scale: 0.62, instrument: 'jade_qing', rawFreq: true, lpHz: 2600 });
        playGuqingStrike(ac, 329.63, now + 0.195, { dur: 0.62, scale: 0.72, instrument: 'jade_qing', rawFreq: true, lpHz: 2300 });
        playGuqingStrike(ac, 293.66, now + 0.405, { dur: 0.92, scale: 0.96, instrument: 'jade_qing', rawFreq: true, lpHz: 2100 });
        if (sampleBuffers.guqin_note) {
          playGuqingStrike(ac, 587.33, now + 0.405, { dur: 0.32, scale: 0.26, rawFreq: true, lpHz: 2200 });
        }
      } else if (kind === 'ritual_ready') {
        // 护炉符满 9/9：三组高频金铃摇响 + 暖火轻腾
        [0, 0.068, 0.138].forEach((offset, idx) => {
          const base = 1480 + idx * 180;
          playToneNode(ac, { type: 'sine', freq: base, dur: 0.28, attack: 0.002, gain: 0.038, time: now + offset });
          playToneNode(ac, { type: 'sine', freq: base * 2.18, dur: 0.18, attack: 0.002, gain: 0.018, time: now + offset });
          playToneNode(ac, { type: 'sine', freq: base * 3.12, dur: 0.12, attack: 0.002, gain: 0.009, time: now + offset });
        });
        playNoiseNode(ac, { filterType: 'bandpass', freq: 620, freqEnd: 1180, q: 1.1, dur: 0.26, attack: 0.03, gain: 0.028, time: now });
      } else if (kind === 'immortal_pill') {
        // 深沉古钟长鸣（196Hz + 微拍频 198.2Hz + 2.76 倍泛音）+ 清越五声玉磬上行
        playToneNode(ac, { type: 'sine', freq: 196, dur: 1.4, attack: 0.006, gain: 0.068, time: now });
        playToneNode(ac, { type: 'sine', freq: 198.2, dur: 1.35, attack: 0.006, gain: 0.052, time: now });
        playToneNode(ac, { type: 'sine', freq: 196 * 2.76, dur: 0.72, attack: 0.004, gain: 0.024, time: now });
        playNoiseNode(ac, { filterType: 'bandpass', freq: 720, q: 1.8, dur: 0.024, attack: 0.002, gain: 0.03, time: now });
        [PENTATONIC[2], PENTATONIC[4], PENTATONIC[5], PENTATONIC[7], PENTATONIC[8]].forEach((f, i) => {
          playGuqingStrike(ac, f, now + 0.09 + i * 0.082, { dur: 0.56, scale: 0.82 });
        });
      } else if (kind === 'inspector_warn') {
        // 两声低沉堂鼓（110->52Hz）配清脆木鱼轻叩
        [0, 0.25].forEach(dt => {
          playToneNode(ac, { type: 'triangle', freq: 110, freqEnd: 52, dur: 0.22, attack: 0.003, gain: 0.088, time: now + dt });
          playNoiseNode(ac, { filterType: 'lowpass', freq: 280, freqEnd: 95, q: 1.0, dur: 0.14, attack: 0.003, gain: 0.044, time: now + dt });
        });
        [0.125, 0.375].forEach(dt => {
          playNoiseNode(ac, { filterType: 'bandpass', freq: 860, q: 7.5, dur: 0.045, attack: 0.002, gain: 0.052, time: now + dt });
          playToneNode(ac, { type: 'sine', freq: 760, freqEnd: 610, dur: 0.055, attack: 0.002, gain: 0.034, time: now + dt });
        });
      } else if (kind === 'collect') {
        // 丹丸落入青瓷瓶的两连清脆瓷响（高 Q 窄带谐振 + 短回弹）
        [0, 0.075].forEach((dt, i) => {
          const cf = i === 0 ? 1960 : 2440;
          playNoiseNode(ac, { filterType: 'bandpass', freq: cf, q: 10, dur: 0.045, attack: 0.001, gain: 0.042, time: now + dt });
          playToneNode(ac, { type: 'sine', freq: cf, freqEnd: cf * 1.03, dur: 0.09, attack: 0.002, gain: 0.028, time: now + dt });
        });
      } else if (kind === 'sell') {
        // 多组铜钱非谐波金属碰撞泛音（2 / 3 / 5 枚），大额 >= 800 补钱袋落桌闷响
        const earned = (extra && Number(extra.earned)) || 0;
        const count = earned >= 800 ? 5 : earned >= 200 ? 3 : 2;
        const coinRoots = [1640, 2110, 1890, 2360, 2580];
        const ratios = [1, 2.32, 3.87, 5.14];
        const gains = [0.028, 0.015, 0.009, 0.005];
        for (let i = 0; i < count; i++) {
          const t = now + i * 0.052;
          const root = coinRoots[i % coinRoots.length];
          playNoiseNode(ac, { filterType: 'highpass', freq: 3200, q: 2.0, dur: 0.009, attack: 0.001, gain: 0.024, time: t });
          ratios.forEach((r, ri) => {
            playToneNode(ac, { type: 'sine', freq: root * r, dur: 0.14 - ri * 0.024, attack: 0.002, gain: gains[ri], time: t });
          });
        }
        if (earned >= 800) {
          const pouchTime = now + count * 0.052 + 0.03;
          playToneNode(ac, { type: 'triangle', freq: 112, freqEnd: 46, dur: 0.16, attack: 0.003, gain: 0.072, time: pouchTime });
          playNoiseNode(ac, { filterType: 'lowpass', freq: 420, freqEnd: 140, q: 0.9, dur: 0.12, attack: 0.003, gain: 0.034, time: pouchTime });
        }
      } else if (kind === 'relay') {
        const rawIdx = Math.max(0, Math.floor(Number((extra && extra.index) || 0)));
        if (rawIdx >= 5) return;
        playGuqingStrike(ac, RELAY_ANCHOR_NOTES[rawIdx], now, { dur: 0.20, scale: 0.44, rawFreq: true, lpHz: 2500 });
      } else if (kind === 'equip_tool') {
        playToneNode(ac, { type: 'triangle', freq: 148, freqEnd: 64, dur: 0.1, attack: 0.003, gain: 0.062, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 460, freqEnd: 180, q: 1.0, dur: 0.05, attack: 0.002, gain: 0.024, time: now });
        playToneNode(ac, { type: 'sine', freq: PENTATONIC[5], dur: 0.24, attack: 0.004, gain: 0.026, time: now + 0.035 });
      } else if (kind === 'ui_click') {
        playNoiseNode(ac, { filterType: 'bandpass', freq: 1380, freqEnd: 820, q: 3.2, dur: 0.018, attack: 0.001, gain: 0.022, time: now });
        playToneNode(ac, { type: 'triangle', freq: 310, freqEnd: 190, dur: 0.018, attack: 0.001, gain: 0.018, time: now });
      } else if (kind === 'paper') {
        playNoiseNode(ac, { filterType: 'bandpass', freq: 1580, freqEnd: 920, q: 1.15, dur: 0.12, attack: 0.014, gain: 0.022, time: now });
      } else if (kind === 'ending_win') {
        // 庄重沉稳的四拍落定收束（D5 -> E5 -> A5 -> D4+A4+D5 宽厚归元），不急促爬音阶
        playGuqingStrike(ac, 587.33, now, { dur: 0.56, scale: 0.78, rawFreq: true, lpHz: 3000 });
        playGuqingStrike(ac, 659.25, now + 0.19, { dur: 0.56, scale: 0.80, rawFreq: true, lpHz: 3000 });
        playGuqingStrike(ac, 440.00, now + 0.38, { dur: 0.72, scale: 0.76, instrument: 'jade_qing', rawFreq: true, lpHz: 2600 });
        playGuqingStrike(ac, 293.66, now + 0.62, { dur: 1.05, scale: 1.0, instrument: 'jade_qing', rawFreq: true, lpHz: 2200 });
        playGuqingStrike(ac, 587.33, now + 0.63, { dur: 0.72, scale: 0.72, rawFreq: true, lpHz: 2800 });
        playGuqingStrike(ac, 880.00, now + 0.64, { dur: 0.68, scale: 0.46, rawFreq: true, lpHz: 2600 });
      } else if (kind === 'ending_lose') {
        playNoiseNode(ac, { filterType: 'lowpass', freq: 520, freqEnd: 130, q: 0.85, dur: 0.85, attack: 0.06, gain: 0.042, time: now });
        playToneNode(ac, { type: 'sine', freq: 220, freqEnd: 196, dur: 1.1, attack: 0.012, gain: 0.048, time: now + 0.08 });
        playToneNode(ac, { type: 'sine', freq: 220 * 2.76, dur: 0.45, attack: 0.008, gain: 0.012, time: now + 0.08 });
      } else if (kind === 'charge') {
        const durSec = Math.max(0.14, Math.min(0.45, ((extra && Number(extra.durationMs)) || 340) / 1000));
        playNoiseNode(ac, {
          filterType: 'bandpass',
          freq: 250,
          freqEnd: 980,
          q: 0.9,
          qEnd: 3.4,
          dur: durSec,
          attack: Math.max(0.08, durSec * 0.84),
          gain: 0.046,
          time: now
        });
        playToneNode(ac, { type: 'sine', freq: 68, freqEnd: 42, dur: 0.11, attack: 0.008, gain: 0.055, time: now + 0.02 });
        if (durSec >= 0.24) {
          playToneNode(ac, { type: 'sine', freq: 74, freqEnd: 44, dur: 0.12, attack: 0.008, gain: 0.068, time: now + Math.min(durSec * 0.54, 0.18) });
        }
      } else if (kind === 'milestone') {
        // 沉稳两拍五度归元（A4 -> D4 + A5 轻合），不爬四音阶
        playGuqingStrike(ac, 440.00, now, { dur: 0.48, scale: 0.56, instrument: 'jade_qing', rawFreq: true, lpHz: 2500 });
        playGuqingStrike(ac, 293.66, now + 0.165, { dur: 0.70, scale: 0.76, instrument: 'jade_qing', rawFreq: true, lpHz: 2200 });
        playGuqingStrike(ac, 587.33, now + 0.17, { dur: 0.45, scale: 0.50, rawFreq: true, lpHz: 2800 });
      } else if (kind === 'stamp') {
        playToneNode(ac, { type: 'triangle', freq: 148, freqEnd: 62, dur: 0.14, gain: 0.085, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 620, freqEnd: 220, q: 0.9, dur: 0.09, gain: 0.038, time: now });
      } else if (kind === 'upgrade') {
        // 铺面升级与扩槽：轻微木石落定 + 清亮五声双音上扬 (<= 0.45s)
        playToneNode(ac, { type: 'triangle', freq: 156, freqEnd: 78, dur: 0.085, attack: 0.002, gain: 0.052, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 480, freqEnd: 190, q: 1.0, dur: 0.055, attack: 0.002, gain: 0.022, time: now });
        playGuqingStrike(ac, PENTATONIC[3], now + 0.035, { dur: 0.24, scale: 0.85 });
        playGuqingStrike(ac, PENTATONIC[5], now + 0.115, { dur: 0.32, scale: 0.96 });
        playToneNode(ac, { type: 'sine', freq: PENTATONIC[8], dur: 0.18, attack: 0.004, gain: 0.011, time: now + 0.145 });
      } else if (kind === 'rush_start') {
        // 护炉冲刺激活：短促金铃双振 + 暖风起势上扫 (<= 0.35s)
        [0, 0.052].forEach((dt, idx) => {
          const base = idx === 0 ? PENTATONIC[5] : PENTATONIC[7];
          playToneNode(ac, { type: 'sine', freq: base, dur: 0.22 - idx * 0.02, attack: 0.002, gain: 0.042, time: now + dt });
          playToneNode(ac, { type: 'sine', freq: base * 2.18, dur: 0.13, attack: 0.002, gain: 0.016, time: now + dt });
        });
        playNoiseNode(ac, { filterType: 'bandpass', freq: 380, freqMid: 1320, freqEnd: 780, midRatio: 0.58, q: 1.35, dur: 0.28, attack: 0.022, gain: 0.046, time: now + 0.015 });
        playToneNode(ac, { type: 'triangle', freq: 140, freqEnd: 245, dur: 0.22, attack: 0.015, gain: 0.036, time: now + 0.02 });
      } else if (kind === 'ui_deny') {
        // 操作受阻与钱不够：极轻的低闷双顿音，克制不刺耳 (<= 0.15s)
        playToneNode(ac, { type: 'triangle', freq: 196, freqEnd: 162, dur: 0.052, attack: 0.002, gain: 0.032, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 420, freqEnd: 220, q: 1.0, dur: 0.036, attack: 0.002, gain: 0.014, time: now });
        playToneNode(ac, { type: 'triangle', freq: 158, freqEnd: 126, dur: 0.068, attack: 0.002, gain: 0.030, time: now + 0.068 });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 340, freqEnd: 180, q: 1.0, dur: 0.042, attack: 0.002, gain: 0.012, time: now + 0.068 });
      } else if (kind === 'day_turn') {
        // 日结与新一天：轻柔木梆轻叩 + 暖晨钟短余韵 (<= 0.60s)
        playNoiseNode(ac, { filterType: 'bandpass', freq: 920, q: 6.2, dur: 0.038, attack: 0.002, gain: 0.036, time: now });
        playToneNode(ac, { type: 'triangle', freq: 680, freqEnd: 540, dur: 0.062, attack: 0.002, gain: 0.026, time: now });
        playToneNode(ac, { type: 'sine', freq: 392, dur: 0.52, attack: 0.008, gain: 0.034, time: now + 0.055 });
        playToneNode(ac, { type: 'sine', freq: 394.1, dur: 0.48, attack: 0.008, gain: 0.022, time: now + 0.055 });
        playToneNode(ac, { type: 'sine', freq: 783.99, dur: 0.28, attack: 0.006, gain: 0.011, time: now + 0.06 });
      } else if (kind === 'artifact_offer') {
        // 法器三选一弹出：轻脆开匣瞬态 + 清亮五声双音上行泛音 (<= 0.50s)
        playNoiseNode(ac, { filterType: 'bandpass', freq: 1680, freqEnd: 940, q: 3.4, dur: 0.024, attack: 0.001, gain: 0.032, time: now });
        playToneNode(ac, { type: 'triangle', freq: 420, freqEnd: 260, dur: 0.032, attack: 0.001, gain: 0.022, time: now });
        playGuqingStrike(ac, PENTATONIC[4], now + 0.038, { dur: 0.30, scale: 0.88 });
        playGuqingStrike(ac, PENTATONIC[6], now + 0.118, { dur: 0.36, scale: 0.96 });
        playToneNode(ac, { type: 'sine', freq: PENTATONIC[6] * 2, dur: 0.24, attack: 0.004, gain: 0.012, time: now + 0.135 });
      }
    } catch (_) {}
  }

  function stopAmbience() {
    if (crackleTimer) {
      clearTimeout(crackleTimer);
      crackleTimer = 0;
    }
    if (!ambNode) return;
    const node = ambNode;
    ambNode = null;
    try {
      const now = node.ac.currentTime;
      node.master.gain.cancelScheduledValues(now);
      node.master.gain.setValueAtTime(Math.max(0.0001, node.master.gain.value), now);
      node.master.gain.linearRampToValueAtTime(0.0001, now + 0.28);
      setTimeout(() => {
        try { node.noiseSrc.stop(); } catch (_) {}
        try { node.humOsc.stop(); } catch (_) {}
        try { node.lfoOsc.stop(); } catch (_) {}
      }, 320);
    } catch (_) {}
  }

  function scheduleCrackle() {
    if (crackleTimer) clearTimeout(crackleTimer);
    if (!ambActive || !audioPrefs.ambience || !ambNode || document.hidden) return;
    const delayMs = CRACKLE_DELAY_MS[crackleIdx % CRACKLE_DELAY_MS.length];
    const freqOff = CRACKLE_FREQ_OFF[crackleIdx % CRACKLE_FREQ_OFF.length];
    crackleIdx = (crackleIdx + 1) % CRACKLE_DELAY_MS.length;
    crackleTimer = setTimeout(() => {
      crackleTimer = 0;
      if (!ambActive || !audioPrefs.ambience || !ambNode || document.hidden) return;
      try {
        const sceneScale = ambScene === 'counter' ? 0.25 : 1;
        playNoiseNode(ambNode.ac, {
          filterType: 'highpass',
          freq: 2200 + freqOff * 1400,
          freqEnd: 900,
          q: 1.2,
          dur: 0.032,
          gain: 0.013 * sceneScale,
          dest: ambNode.master,
          untracked: true
        });
      } catch (_) {}
      scheduleCrackle();
    }, delayMs);
  }

  function syncAmbience(opts) {
    const o = opts || {};
    ambActive = !!o.active;
    ambScene = o.scene === 'counter' ? 'counter' : 'furnace';
    ambRisk = Number(o.riskExplode || 0);
    bindAudioVisibility();

    if (!ambActive || !audioPrefs.ambience || !audioUnlocked || document.hidden || isReducedMotion()) {
      stopAmbience();
      return;
    }
    const ac = getAudioCtx(true);
    if (!ac) return;
    const graph = ensureAudioGraph(ac);
    const ambOut = (graph && graph.ambBus) || ac.destination;

    if (!ambNode) {
      try {
        const now = ac.currentTime;
        const master = ac.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(1, now + 0.35);
        master.connect(ambOut);

        const sceneGain = ac.createGain();
        sceneGain.gain.setValueAtTime(ambScene === 'counter' ? 0.25 : 1, now);
        sceneGain.connect(master);

        const useRealAmbience = !!sampleBuffers.ambience;
        const noiseSrc = ac.createBufferSource();
        noiseSrc.buffer = useRealAmbience ? sampleBuffers.ambience : getPinkNoiseBuffer(ac);
        noiseSrc.loop = true;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(useRealAmbience ? 3600 : 320, now);
        const bedGain = ac.createGain();
        bedGain.gain.setValueAtTime(useRealAmbience ? AMBIENCE_SAMPLE_GAIN : 0.038, now);
        noiseSrc.connect(lp);
        lp.connect(bedGain);
        bedGain.connect(sceneGain);
        noiseSrc.start(now);

        // 高险度低频心跳压力脉冲（替代 92Hz 刺耳连续嗡鸣）
        const humOsc = ac.createOscillator();
        humOsc.type = 'triangle';
        humOsc.frequency.setValueAtTime(56, now);
        const humLp = ac.createBiquadFilter();
        humLp.type = 'lowpass';
        humLp.frequency.setValueAtTime(140, now);
        const humBaseGain = ac.createGain();
        humBaseGain.gain.setValueAtTime(0.0001, now);
        const humDepthGain = ac.createGain();
        humDepthGain.gain.setValueAtTime(0.0001, now);
        const lfoOsc = ac.createOscillator();
        lfoOsc.type = 'sine';
        lfoOsc.frequency.setValueAtTime(1.35, now);
        lfoOsc.connect(humDepthGain);
        humDepthGain.connect(humBaseGain.gain);
        humOsc.connect(humLp);
        humLp.connect(humBaseGain);
        humBaseGain.connect(sceneGain);
        humOsc.start(now);
        lfoOsc.start(now);

        ambNode = { ac, master, sceneGain, noiseSrc, humOsc, lfoOsc, humBaseGain, humDepthGain, lp, usingSample: useRealAmbience };
        if (!useRealAmbience) scheduleCrackle();
      } catch (_) {
        ambNode = null;
        return;
      }
    }
    if (ambNode) {
      try {
        const now = ambNode.ac.currentTime;
        const targetSceneGain = ambScene === 'counter' ? 0.25 : 1;
        const highRisk = ambRisk >= 0.3;
        const baseThrob = highRisk ? Math.min(0.022, 0.009 + (ambRisk - 0.3) * 0.025) : 0.0001;
        ambNode.sceneGain.gain.setTargetAtTime(targetSceneGain, now, 0.22);
        ambNode.humBaseGain.gain.setTargetAtTime(baseThrob, now, 0.18);
        ambNode.humDepthGain.gain.setTargetAtTime(highRisk ? baseThrob * 0.55 : 0.0001, now, 0.18);
        const targetLp = ambNode.usingSample ? (highRisk ? 5200 : 3600) : (highRisk ? 410 : 320);
        ambNode.lp.frequency.setTargetAtTime(targetLp, now, 0.18);
      } catch (_) {}
    }
  }

  function pauseBgm() {
    if (!bgmNode) return;
    const node = bgmNode;
    bgmNode = null;
    try {
      const now = node.ac.currentTime;
      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setValueAtTime(Math.max(0.0001, node.gain.gain.value), now);
      node.gain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      setTimeout(() => {
        try { node.src.stop(); } catch (_) {}
      }, 280);
    } catch (_) {}
  }

  function playBgm() {
    if (!audioPrefs.bgm || !audioUnlocked || isReducedMotion() || (typeof document !== 'undefined' && document.hidden)) {
      pauseBgm();
      return;
    }
    if (bgmNode || bgmLoadPending) return;
    if (!resolveSampleUrls('bgm').length || !canFetchAudioFiles()) return;
    const ac = getAudioCtx(true);
    if (!ac) return;
    if (sampleBuffers.bgm) {
      try {
        const graph = ensureAudioGraph(ac);
        const out = (graph && graph.bgmBus) || ac.destination;
        const now = ac.currentTime;
        const src = ac.createBufferSource();
        src.buffer = sampleBuffers.bgm;
        src.loop = true;
        const gain = ac.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(1, now + 0.45);
        src.connect(gain);
        gain.connect(out);
        src.start(now);
        bgmNode = { ac, src, gain };
      } catch (_) {}
      return;
    }
    bgmLoadPending = true;
    loadRegisteredSample(ac, 'bgm')
      .then(buf => {
        bgmLoadPending = false;
        if (buf && audioPrefs.bgm && audioUnlocked && !document.hidden) {
          playBgm();
        }
      })
      .catch(() => {
        bgmLoadPending = false;
      });
  }

  function getFurnaceAnchor(anchorRect) {
    if (anchorRect && typeof anchorRect.left === 'number') {
      return {
        x: anchorRect.left + anchorRect.width * 0.5,
        y: anchorRect.top + anchorRect.height * 0.5,
        rect: anchorRect
      };
    }
    const pillEl = document.getElementById('fsPillAnchor');
    const fireEl = document.getElementById('fsLivingFire');
    const stageEl = document.getElementById('fsSceneStage');
    const r = safeRect(pillEl) || safeRect(fireEl) || safeRect(stageEl);
    if (r) {
      return {
        x: r.left + r.width * 0.5,
        y: r.top + r.height * (pillEl ? 0.52 : 0.45),
        rect: r
      };
    }
    return { x: viewW * 0.5, y: viewH * 0.44, rect: null };
  }

  function startLoop() {
    if (rafId || isReducedMotion()) return;
    lastFrameAt = performance.now();
    rafId = window.requestAnimationFrame(tickFrame);
  }

  function evalQuadBezier(p0, ctrl, p1, t) {
    const mt = 1 - t;
    return {
      x: mt * mt * p0.x + 2 * mt * t * ctrl.x + t * t * p1.x,
      y: mt * mt * p0.y + 2 * mt * t * ctrl.y + t * t * p1.y,
      tx: 2 * mt * (ctrl.x - p0.x) + 2 * t * (p1.x - ctrl.x),
      ty: 2 * mt * (ctrl.y - p0.y) + 2 * t * (p1.y - ctrl.y)
    };
  }

  function tickFrame(now) {
    const dt = Math.min(0.05, Math.max(0.008, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    if (!ctx || !fxCanvas) {
      rafId = 0;
      return;
    }

    ctx.clearRect(0, 0, viewW, viewH);

    // 1. 弧形气流风纹 (贝塞尔渐细弧)
    for (let i = windArcs.length - 1; i >= 0; i--) {
      const arc = windArcs[i];
      arc.age += dt;
      const elapsed = arc.age - (arc.delay || 0);
      if (elapsed < 0) continue;
      const p = elapsed / arc.life;
      if (p >= 1) {
        windArcs.splice(i, 1);
        continue;
      }
      const headT = Math.min(1, 1 - Math.pow(1 - Math.min(1, p * 1.42), 2));
      const tailT = Math.max(0, Math.min(headT - 0.04, (p - 0.18) * 1.24));
      if (headT - tailT <= 0.02) continue;

      const steps = 14;
      const leftPts = [];
      const rightPts = [];
      for (let s = 0; s <= steps; s++) {
        const localFrac = s / steps;
        const u = tailT + (headT - tailT) * localFrac;
        const sample = evalQuadBezier(arc.p0, arc.ctrl, arc.p1, u);
        const len = Math.hypot(sample.tx, sample.ty) || 1;
        const nx = -sample.ty / len;
        const ny = sample.tx / len;
        const halfW = arc.maxWidth * 0.5 * Math.sin(localFrac * Math.PI);
        leftPts.push({ x: sample.x + nx * halfW, y: sample.y + ny * halfW });
        rightPts.push({ x: sample.x - nx * halfW, y: sample.y - ny * halfW });
      }
      const tailPt = leftPts[0];
      const headPt = leftPts[leftPts.length - 1];
      const fade = p < 0.2 ? p / 0.2 : 1 - Math.pow((p - 0.2) / 0.8, 1.35);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade * arc.alpha);
      const grad = ctx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
      grad.addColorStop(0, 'rgba(255, 246, 224, 0.05)');
      grad.addColorStop(0.55, arc.color || 'rgba(255, 246, 222, 0.82)');
      grad.addColorStop(1, 'rgba(255, 252, 242, 0.95)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(leftPts[0].x, leftPts[0].y);
      for (let s = 1; s < leftPts.length; s++) {
        ctx.lineTo(leftPts[s].x, leftPts[s].y);
      }
      for (let s = rightPts.length - 1; s >= 0; s--) {
        ctx.lineTo(rightPts[s].x, rightPts[s].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. 光环
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.age += dt;
      const p = ring.age / ring.life;
      if (p >= 1) {
        rings.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - p, 3);
      const radius = ring.r0 + (ring.r1 - ring.r0) * ease;
      const alpha = (1 - p) * ring.alpha;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(1, ring.width * (1 - p * 0.65));
      ctx.stroke();
      ctx.restore();
    }

    // 3. 粒子（圆点 / 拉伸火星 / 热气丝带 / 宣纸金箔）
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.age += dt;
      if (pt.age >= pt.life) {
        particles.splice(i, 1);
        continue;
      }
      const p = pt.age / pt.life;
      const prevX = pt.x;
      const prevY = pt.y;
      pt.vx *= Math.pow(pt.drag || 0.96, dt * 60);
      pt.vy = pt.vy * Math.pow(pt.drag || 0.96, dt * 60) + (pt.gravity || 0) * dt;
      const spiral = pt.spiralAmp ? Math.sin(pt.age * (pt.spiralFreq || 13) + pt.seed) * pt.spiralAmp * dt : 0;
      pt.x += pt.vx * dt + Math.sin(pt.age * 9 + pt.seed) * (pt.wobble || 0) * dt + spiral;
      pt.y += pt.vy * dt;

      const alpha = (1 - p) * (pt.alpha != null ? pt.alpha : 0.95);
      if (pt.shape === 'streak') {
        const dx = pt.x - prevX;
        const dy = pt.y - prevY;
        const ang = (dx || dy) ? Math.atan2(dy, dx) : Math.atan2(pt.vy, pt.vx);
        const speed = Math.hypot(pt.vx, pt.vy);
        const tailLen = Math.max(9, Math.min(30, speed * 0.085)) * (1 - p * 0.38);
        const headR = Math.max(1.1, pt.size * (1 - p * 0.35));
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(ang);
        ctx.globalAlpha = Math.max(0, alpha);
        const grad = ctx.createLinearGradient(-tailLen, 0, headR, 0);
        grad.addColorStop(0, 'rgba(255, 148, 56, 0)');
        grad.addColorStop(0.55, pt.color);
        grad.addColorStop(1, '#fff6d6');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(headR * 1.4, 0);
        ctx.quadraticCurveTo(0, -headR, -tailLen, 0);
        ctx.quadraticCurveTo(0, headR, headR * 1.4, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (pt.shape === 'wisp') {
        if (!pt.trail) pt.trail = [];
        pt.trail.push({ x: pt.x, y: pt.y });
        if (pt.trail.length > 9) pt.trail.shift();
        if (pt.trail.length >= 2) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, (p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8) * (pt.alpha || 0.48));
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = Math.max(1.2, pt.size * (1 - p * 0.45));
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.trail[0].x, pt.trail[0].y);
          for (let k = 1; k < pt.trail.length - 1; k++) {
            const mx = (pt.trail[k].x + pt.trail[k + 1].x) * 0.5;
            const my = (pt.trail[k].y + pt.trail[k + 1].y) * 0.5;
            ctx.quadraticCurveTo(pt.trail[k].x, pt.trail[k].y, mx, my);
          }
          const last = pt.trail[pt.trail.length - 1];
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
          ctx.restore();
        }
      } else if (pt.shape === 'foil') {
        pt.angle = (pt.angle || 0) + (pt.spinSpeed || 4) * dt;
        const flip = Math.cos((pt.flipPhase || 0) + pt.age * (pt.flipSpeed || 9));
        const scaleY = Math.max(0.18, Math.abs(flip));
        const w = (pt.w || 4.8) * (1 - p * 0.22);
        const h = (pt.h || 6.4) * (1 - p * 0.22);
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.angle);
        ctx.scale(1, scaleY);
        ctx.globalAlpha = Math.max(0, p > 0.72 ? (1 - p) / 0.28 : 0.96);
        ctx.fillStyle = Math.abs(flip) < 0.3 ? '#fff7d4' : pt.color;
        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.lineTo(w, 0);
        ctx.lineTo(0, h);
        ctx.lineTo(-w, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(104, 56, 10, 0.58)';
        ctx.lineWidth = 1.05;
        ctx.stroke();
        ctx.restore();
      } else {
        const size = pt.size * (pt.grow ? 1 + p * pt.grow : 1 - p * 0.35);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(0.8, size), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 4. 聚灵回吸金点（弧线收束至丹心）
    for (let i = convergeDots.length - 1; i >= 0; i--) {
      const dot = convergeDots[i];
      dot.age += dt;
      const p = dot.age / dot.life;
      if (p >= 1) {
        convergeDots.splice(i, 1);
        continue;
      }
      const ease = p * p * (3 - 2 * p);
      const ang = dot.startAngle + dot.swirl * (1 - ease);
      const r = dot.startRadius * (1 - ease);
      const x = dot.tx + Math.cos(ang) * r;
      const y = dot.ty + Math.sin(ang) * r;
      const alpha = p < 0.25 ? (p / 0.25) : (1 - Math.max(0, (p - 0.72) / 0.28));
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha * 0.92);
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(x, y, dot.size * (1 - p * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. 法器实景发力灵气丝线
    for (let i = relayBeams.length - 1; i >= 0; i--) {
      const b = relayBeams[i];
      b.age += dt;
      const p = b.age / b.life;
      if (p >= 1) {
        relayBeams.splice(i, 1);
        continue;
      }
      const headT = Math.min(1, 1 - Math.pow(1 - p, 1.8));
      const tailT = Math.max(0, headT - 0.44);
      const steps = 12;
      const pts = [];
      for (let s = 0; s <= steps; s++) {
        const u = tailT + (headT - tailT) * (s / steps);
        pts.push(evalQuadBezier(b.p0, b.ctrl, b.p1, u));
      }
      if (pts.length >= 2) {
        const fade = p > 0.78 ? (1 - p) / 0.22 : 1;
        const tailPt = pts[0];
        const headPt = pts[pts.length - 1];
        const isJade = b.tone === 'jade';
        ctx.save();
        ctx.globalAlpha = Math.max(0, fade * 0.92);
        const grad = ctx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
        grad.addColorStop(0, isJade ? 'rgba(75, 115, 89, 0.04)' : 'rgba(232, 174, 72, 0.04)');
        grad.addColorStop(0.65, isJade ? 'rgba(126, 168, 146, 0.76)' : 'rgba(248, 206, 108, 0.78)');
        grad.addColorStop(1, isJade ? 'rgba(224, 234, 217, 0.98)' : 'rgba(255, 246, 210, 0.98)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = isJade ? 2.1 : 2.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) {
          ctx.lineTo(pts[k].x, pts[k].y);
        }
        ctx.stroke();

        // 高亮前导光点
        ctx.fillStyle = isJade ? 'rgba(126, 168, 146, 0.42)' : 'rgba(255, 214, 118, 0.44)';
        ctx.beginPath();
        ctx.arc(headPt.x, headPt.y, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isJade ? '#e0ead9' : '#fff9df';
        ctx.beginPath();
        ctx.arc(headPt.x, headPt.y, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 6. 九转凝元飞珠
    for (let i = yuanBeads.length - 1; i >= 0; i--) {
      const bead = yuanBeads[i];
      bead.age += dt;
      if (bead.age < (bead.delay || 0)) continue;
      const elapsed = bead.age - (bead.delay || 0);
      const p = elapsed / bead.life;
      if (p >= 1) {
        if (typeof bead.onArrive === 'function') {
          const cb = bead.onArrive;
          bead.onArrive = null;
          cb(bead.p1);
        }
        yuanBeads.splice(i, 1);
        continue;
      }
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const pos = evalQuadBezier(bead.p0, bead.ctrl, bead.p1, ease);
      if (!bead.trail) bead.trail = [];
      bead.trail.push({ x: pos.x, y: pos.y });
      if (bead.trail.length > 8) bead.trail.shift();

      ctx.save();
      if (bead.trail.length >= 2) {
        ctx.strokeStyle = 'rgba(246, 202, 102, 0.72)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bead.trail[0].x, bead.trail[0].y);
        for (let k = 1; k < bead.trail.length; k++) {
          ctx.lineTo(bead.trail[k].x, bead.trail[k].y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255, 214, 114, 0.48)';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 8.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff6d4';
      ctx.strokeStyle = 'rgba(176, 106, 24, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (particles.length > 0 || rings.length > 0 || windArcs.length > 0 || relayBeams.length > 0 || yuanBeads.length > 0 || convergeDots.length > 0) {
      rafId = window.requestAnimationFrame(tickFrame);
    } else {
      ctx.clearRect(0, 0, viewW, viewH);
      rafId = 0;
    }
  }

  function spawnEmbers(x, y, count, opts) {
    if (isReducedMotion()) return;
    if (!ensureLayer()) return;
    const o = opts || {};
    const palette = o.colors || ['#ffcf70', '#ff9642', '#ff6d2e', '#ffe9a6'];
    for (let i = 0; i < count; i++) {
      const angle = (o.baseAngle != null ? o.baseAngle : -Math.PI / 2) + (Math.random() - 0.5) * (o.spread != null ? o.spread : 1.35);
      const speed = (o.minSpeed || 65) + Math.random() * ((o.maxSpeed || 175) - (o.minSpeed || 65));
      particles.push({
        shape: o.shape || 'circle',
        x: x + (Math.random() - 0.5) * (o.jitterX || 26),
        y: y + (Math.random() - 0.5) * (o.jitterY || 14),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: o.gravity != null ? o.gravity : -26,
        drag: o.drag || 0.95,
        wobble: o.wobble != null ? o.wobble : 18,
        spiralAmp: o.spiralAmp || 0,
        spiralFreq: o.spiralFreq || 13,
        seed: Math.random() * 6.28,
        size: (o.minSize || 2.1) + Math.random() * ((o.maxSize || 4.8) - (o.minSize || 2.1)),
        grow: o.grow || 0,
        life: (o.minLife || 0.38) + Math.random() * ((o.maxLife || 0.78) - (o.minLife || 0.38)),
        age: 0,
        alpha: o.alpha != null ? o.alpha : 0.95,
        color: palette[i % palette.length]
      });
    }
    startLoop();
  }

  function spawnWindArcs() {
    if (isReducedMotion() || !ensureLayer()) return;
    const fireRect = safeRect(document.getElementById('fsLivingFire'));
    const fanRect = safeRect(document.getElementById('fsFanProp'));
    if (!fireRect && !fanRect) return;
    const fx = fireRect ? fireRect.left + fireRect.width * 0.5 : (fanRect.left - 24);
    const fy = fireRect ? fireRect.top + fireRect.height * 0.52 : (fanRect.top + 12);
    const sx = fanRect ? fanRect.left + fanRect.width * 0.62 : (fx + 74);
    const sy = fanRect ? fanRect.top + fanRect.height * 0.34 : (fy - 28);

    const colors = [
      'rgba(255, 250, 234, 0.88)',
      'rgba(255, 236, 198, 0.78)',
      'rgba(248, 222, 174, 0.68)'
    ];
    for (let i = 0; i < 3; i++) {
      const offsetY = (i - 1) * 14;
      const offsetX = (i - 1) * 8;
      windArcs.push({
        p0: { x: sx + offsetX, y: sy + offsetY },
        ctrl: { x: (sx + fx) * 0.5 + 16 - i * 7, y: (sy + fy) * 0.5 - 38 + offsetY * 0.7 },
        p1: { x: fx - 12 + i * 7, y: fy + 4 + offsetY * 0.45 },
        delay: i * 0.04,
        age: 0,
        life: 0.36 + i * 0.03,
        maxWidth: 7.6 - i * 1.2,
        alpha: 0.92 - i * 0.08,
        color: colors[i % colors.length]
      });
    }
    startLoop();
  }

  function spawnHeatWisps(x, y, count) {
    if (isReducedMotion() || !ensureLayer()) return;
    const colors = ['rgba(255, 226, 168, 0.68)', 'rgba(246, 230, 198, 0.56)', 'rgba(255, 206, 134, 0.62)'];
    for (let i = 0; i < count; i++) {
      particles.push({
        shape: 'wisp',
        x: x + (i - 1) * 16 + (Math.random() - 0.5) * 10,
        y: y + 8 + (Math.random() - 0.5) * 10,
        vx: (i - 1) * 18 + (Math.random() - 0.5) * 14,
        vy: -95 - Math.random() * 45,
        gravity: -22,
        drag: 0.96,
        wobble: 38,
        seed: Math.random() * 6.28,
        size: 3.4 + Math.random() * 2.2,
        life: 0.42 + Math.random() * 0.16,
        age: 0,
        alpha: 0.54,
        color: colors[i % colors.length],
        trail: []
      });
    }
    startLoop();
  }

  function spawnGoldFoil(x, y, count) {
    if (isReducedMotion() || !ensureLayer()) return;
    const palette = ['#ffe082', '#f3c150', '#d89b32', '#c87d28', '#fff1b8'];
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.5;
      const speed = 55 + Math.random() * 105;
      particles.push({
        shape: 'foil',
        x: x + (Math.random() - 0.5) * 44,
        y: y + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        gravity: 78,
        drag: 0.955,
        wobble: 32,
        seed: Math.random() * 6.28,
        angle: Math.random() * Math.PI,
        spinSpeed: (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 5),
        flipPhase: Math.random() * Math.PI * 2,
        flipSpeed: 8 + Math.random() * 6,
        w: 5.0 + Math.random() * 2.4,
        h: 7.4 + Math.random() * 3.0,
        size: 5.5,
        life: 0.72 + Math.random() * 0.36,
        age: 0,
        alpha: 0.98,
        color: palette[i % palette.length]
      });
    }
    startLoop();
  }

  function spawnRing(x, y, opts) {
    if (isReducedMotion()) return;
    if (!ensureLayer()) return;
    const o = opts || {};
    rings.push({
      x,
      y,
      r0: o.r0 != null ? o.r0 : 14,
      r1: o.r1 != null ? o.r1 : 96,
      life: o.life != null ? o.life : 0.36,
      age: 0,
      alpha: o.alpha != null ? o.alpha : 0.85,
      width: o.width != null ? o.width : 3,
      color: o.color || '#f4c65c'
    });
    startLoop();
  }

  function scheduleCleanup(fn, ms) {
    const id = setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, ms);
    activeTimers.add(id);
    return id;
  }

  function spawnFloatText(x, y, text, variant, delayMs) {
    if (!ensureLayer() || !fxDom) return;
    const run = () => {
      if (!fxDom) return;
      const el = document.createElement('div');
      el.className = 'fs-fx-float' + (variant ? ' is-' + variant : '');
      el.textContent = text;
      const clampedX = Math.max(72, Math.min(viewW - 72, x));
      const clampedY = Math.max(64, Math.min(viewH - 80, y));
      el.style.left = clampedX + 'px';
      el.style.top = clampedY + 'px';
      fxDom.appendChild(el);
      scheduleCleanup(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, isReducedMotion() ? 900 : 1050);
    };
    if (delayMs > 0) scheduleCleanup(run, delayMs);
    else run();
  }

  function spawnBannerText(text, variant) {
    if (!ensureLayer() || !fxDom) return;
    fxDom.querySelectorAll('.fs-fx-banner').forEach(old => old.remove());
    const anchor = getFurnaceAnchor();
    const isMobile = viewW <= 650;
    let minTop = 76;
    if (isMobile) {
      const stageRect = safeRect(document.getElementById('fsSceneStage'));
      const fbEl = document.getElementById('fsFloatFeedback');
      const fbRect = fbEl && !fbEl.hidden && fbEl.textContent ? safeRect(fbEl) : null;
      const toastEl = document.getElementById('fsToast');
      const toastRect = toastEl && !toastEl.hidden && toastEl.textContent ? safeRect(toastEl) : null;
      const trayEl = document.getElementById('fsFxToolTray');
      const trayRect = trayEl && trayEl.children.length ? safeRect(trayEl) : null;
      minTop = Math.max(
        stageRect ? stageRect.top + 108 : 172,
        fbRect ? fbRect.bottom + 30 : 0,
        toastRect ? toastRect.bottom + 30 : 0,
        trayRect ? trayRect.bottom + 26 : 0
      );
    }
    const el = document.createElement('div');
    el.className = 'fs-fx-banner' + (variant ? ' is-' + variant : '');
    el.textContent = text;
    el.style.left = Math.max(120, Math.min(viewW - 120, anchor.x)) + 'px';
    el.style.top = Math.max(minTop, anchor.y - 76) + 'px';
    fxDom.appendChild(el);
    scheduleCleanup(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, isReducedMotion() ? 1300 : 1550);
  }

  function triggerHitFlash(variant) {
    if (isReducedMotion() || !ensureLayer() || !fxDom) return;
    const anchor = getFurnaceAnchor();
    const el = document.createElement('div');
    el.className = 'fs-fx-flash' + (variant ? ' is-' + variant : '');
    el.style.left = anchor.x + 'px';
    el.style.top = anchor.y + 'px';
    fxDom.appendChild(el);
    scheduleCleanup(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, variant === 'explode' ? 140 : 100);
  }

  function pulseRiteLine() {
    if (isReducedMotion()) return;
    const lineEl = document.querySelector('#fsRiteArc .fs-rite-line');
    if (!lineEl) return;
    lineEl.classList.remove('is-pulse');
    void lineEl.getBoundingClientRect();
    lineEl.classList.add('is-pulse');
    scheduleCleanup(() => {
      lineEl.classList.remove('is-pulse');
    }, 360);
  }

  function pulseFireSurge() {
    if (isReducedMotion()) return;
    const fireEl = document.getElementById('fsLivingFire');
    if (fireEl) {
      fireEl.classList.remove('is-charge', 'is-surge');
      void fireEl.offsetWidth;
      fireEl.classList.add('is-surge');
      scheduleCleanup(() => {
        fireEl.classList.remove('is-surge');
      }, 340);

      if (ensureLayer() && fxDom) {
        const fireRect = safeRect(fireEl);
        if (fireRect) {
          const glow = document.createElement('div');
          glow.className = 'fs-fx-hearth-glow';
          glow.style.left = (fireRect.left + fireRect.width * 0.5) + 'px';
          glow.style.top = (fireRect.top + fireRect.height * 0.52) + 'px';
          fxDom.appendChild(glow);
          scheduleCleanup(() => {
            if (glow.parentNode) glow.parentNode.removeChild(glow);
          }, 340);
        }
      }
    }
    const fanEl = document.getElementById('fsFanProp');
    if (fanEl) {
      fanEl.classList.remove('is-windup', 'is-windup-heavy', 'is-fan-stroke');
      void fanEl.offsetWidth;
      fanEl.classList.add('is-fan-stroke');
      scheduleCleanup(() => {
        fanEl.classList.remove('is-fan-stroke');
      }, 320);
    }
    spawnWindArcs();
  }

  function spawnHeatDraft(pillAnchor) {
    if (isReducedMotion() || !ensureLayer()) return;
    const fireRect = safeRect(document.getElementById('fsLivingFire'));
    if (!fireRect) return;
    const fx = fireRect.left + fireRect.width * 0.5;
    const fy = fireRect.top + fireRect.height * 0.48;
    const tx = pillAnchor ? pillAnchor.x : fx;
    const ty = pillAnchor ? pillAnchor.y : fy - 120;
    const dy = ty - fy;
    const dx = tx - fx;
    const dist = Math.max(60, Math.hypot(dx, dy));
    const baseAngle = Math.atan2(dy, dx);

    spawnEmbers(fx, fy, 14, {
      shape: 'streak',
      baseAngle,
      spread: 0.46,
      minSpeed: dist * 1.45,
      maxSpeed: dist * 2.15,
      gravity: -65,
      drag: 0.94,
      spiralAmp: 46,
      spiralFreq: 14,
      minSize: 2.8,
      maxSize: 4.8,
      minLife: 0.38,
      maxLife: 0.56,
      colors: ['#fff2ba', '#ffbe55', '#ff8730', '#ffe399']
    });
    spawnHeatWisps(tx, ty, 3);
    spawnRing(fx, fy, { r0: 12, r1: 58, life: 0.28, width: 2.8, color: '#ffb954', alpha: 0.78 });
    if (fxDom) {
      const wrap = document.createElement('div');
      wrap.className = 'fs-fx-pill-heat';
      wrap.style.left = tx + 'px';
      wrap.style.top = ty + 'px';
      fxDom.appendChild(wrap);
      scheduleCleanup(() => {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }, 280);
    }
    scheduleCleanup(pulseRiteLine, 85);
  }

  function triggerStageMotion(cls, duration) {
    if (isReducedMotion()) return;
    const stage = document.getElementById('fsSceneStage');
    if (!stage) return;
    stage.classList.remove('is-fx-shake-light', 'is-fx-shake-damage', 'is-fx-shake-heavy');
    void stage.offsetWidth;
    stage.classList.add(cls);
    scheduleCleanup(() => {
      stage.classList.remove(cls);
    }, duration || 280);
  }

  function popJudgeNumbers(opts) {
    if (isReducedMotion()) return;
    const o = opts || {};
    const turnEl = document.querySelector('#fsFurnaceJudgment [data-judge-turn]');
    const powerEl = document.querySelector('#fsFurnaceJudgment [data-judge-power]');
    if (o.turnChanged && turnEl) {
      turnEl.classList.remove('is-num-pop');
      void turnEl.offsetWidth;
      turnEl.classList.add('is-num-pop');
      scheduleCleanup(() => turnEl.classList.remove('is-num-pop'), 300);
    }
    if (o.crossedNode && powerEl && o.nextPower > o.prevPower) {
      const startVal = Number(o.prevPower || 0);
      const endVal = Number(o.nextPower || 0);
      if (!o.rollNow) {
        powerEl.textContent = String(Math.round(startVal));
        return;
      }
      const startAt = performance.now();
      const dur = 240;
      function step(now) {
        if (!document.body.contains(powerEl)) return;
        const t = Math.min(1, (now - startAt) / dur);
        powerEl.textContent = String(Math.round(startVal + (endVal - startVal) * (1 - Math.pow(1 - t, 2))));
        if (t < 1) window.requestAnimationFrame(step);
        else {
          powerEl.textContent = String(endVal);
          pulsePowerTargetGlow();
        }
      }
      window.requestAnimationFrame(step);
    } else if (o.powerChanged && powerEl) {
      powerEl.classList.remove('is-num-pop');
      void powerEl.offsetWidth;
      powerEl.classList.add('is-num-pop');
      scheduleCleanup(() => powerEl.classList.remove('is-num-pop'), 300);
    }
  }

  const TOOL_POWER_IDS = new Set([
    'chain', 'phoenix', 'breath_pearl', 'steady_talisman', 'pressure_plate',
    'red_nail', 'fissure_cone', 'reverse_lamp', 'scorch_seal', 'crack_bowl',
    'scar_ruler', 'ash_box', 'failed_contract', 'stock_talisman', 'market_tag',
    'cooling_tag', 'ash_contract', 'medicine_seal', 'ember_tray',
    'consign_plate', 'craft_mold', 'material_scale', 'material_pouch', 'client_contract'
  ]);

  const TOOL_JADE_IDS = new Set([
    'seal', 'ward', 'repair', 'guard_casket', 'still_incense', 'hearth_pin',
    'quiet_lamp', 'pulse_ring', 'slow_plate', 'pattern_tray', 'cooling_tag',
    'consign_plate', 'phoenix'
  ]);

  function crackAssetByQuality(q) {
    const map = {
      1: 'common',
      2: 'fine',
      3: 'superior',
      4: 'premium',
      5: 'perfect'
    };
    const key = map[Number(q)] || 'perfect';
    return `assets/alchemy/pill-cracks-${key}-v3.svg`;
  }

  function triggerPillSurfaceFx(payload) {
    if (!payload) return;
    const pillAnchor = document.getElementById('fsPillAnchor');
    if (!pillAnchor) return;
    const outcome = payload.outcome || 'success';
    const reduced = isReducedMotion();

    if (outcome === 'success' || outcome === 'big' || payload.protectedBy) {
      const sweepEl = pillAnchor.querySelector('.fs-pill-rune-sweep');
      if (sweepEl) {
        const isProtectTone = !!payload.protectedBy && outcome !== 'big';
        const runeSrc = isProtectTone
          ? 'assets/alchemy/rune-azure-surface-v2.svg'
          : (outcome === 'big' ? 'assets/alchemy/rune-star-surface-v2.svg' : 'assets/alchemy/rune-gold-surface-v2.svg');
        const isBigSweep = outcome === 'big';
        sweepEl.dataset.tone = isProtectTone ? 'jade' : 'gold';
        sweepEl.style.backgroundImage = `url("${runeSrc}")`;
        sweepEl.classList.remove('is-sweeping', 'is-big-sweep', 'is-reduced-flash');
        void sweepEl.offsetWidth;
        sweepEl.classList.add(reduced ? 'is-reduced-flash' : 'is-sweeping');
        if (!reduced && isBigSweep) sweepEl.classList.add('is-big-sweep');
        craftStats.runeSweeps++;
        craftStats.lastEventAt = Date.now();
        scheduleCleanup(() => {
          sweepEl.classList.remove('is-sweeping', 'is-big-sweep', 'is-reduced-flash');
          sweepEl.style.backgroundImage = '';
        }, reduced ? 180 : (isBigSweep ? 400 : 320));
      }
    }

    if (outcome === 'damage') {
      const crackEl = pillAnchor.querySelector('.fs-pill-crack-glow');
      if (crackEl) {
        const src = crackAssetByQuality(payload.pillQuality);
        crackEl.innerHTML = `<img class="fs-pill-crack-img" src="${src}" alt="" draggable="false" />`;
        crackEl.classList.remove('is-crack-glow', 'is-reduced-flash');
        void crackEl.offsetWidth;
        crackEl.classList.add(reduced ? 'is-reduced-flash' : 'is-crack-glow');
        craftStats.crackGlows++;
        craftStats.lastEventAt = Date.now();
        scheduleCleanup(() => {
          crackEl.classList.remove('is-crack-glow', 'is-reduced-flash');
          crackEl.innerHTML = '';
        }, reduced ? 160 : 440);
      }
    }

    if (payload.protectedBy) {
      const shieldEl = pillAnchor.querySelector('.fs-pill-shield-arc');
      if (shieldEl) {
        shieldEl.classList.remove('is-shield-pop', 'is-reduced-flash');
        void shieldEl.offsetWidth;
        shieldEl.classList.add(reduced ? 'is-reduced-flash' : 'is-shield-pop');
        craftStats.shieldArcs++;
        craftStats.lastEventAt = Date.now();
        scheduleCleanup(() => {
          shieldEl.classList.remove('is-shield-pop', 'is-reduced-flash');
        }, reduced ? 200 : 540);
      }
    }
  }

  function resolvePowerTargetPoint(anchor) {
    const powerEl = document.querySelector('#fsFurnaceJudgment [data-judge-power]');
    const pRect = safeRect(powerEl);
    if (pRect && pRect.bottom > 4 && pRect.top < viewH - 4 && pRect.right > 4 && pRect.left < viewW - 4) {
      return {
        x: pRect.left + pRect.width * 0.5,
        y: pRect.top + pRect.height * 0.5,
        el: powerEl
      };
    }
    const judgeEl = document.getElementById('fsFurnaceJudgment');
    const jRect = safeRect(judgeEl);
    if (jRect && jRect.bottom > 4 && jRect.top < viewH - 4) {
      return {
        x: Math.max(24, Math.min(viewW - 24, jRect.left + 44)),
        y: Math.max(24, Math.min(viewH - 24, jRect.top + 28)),
        el: powerEl || judgeEl
      };
    }
    const topEl = document.getElementById('fsTopbar');
    const tRect = safeRect(topEl);
    if (tRect) {
      return {
        x: Math.min(viewW - 48, anchor.x + 80),
        y: Math.max(24, tRect.bottom + 8),
        el: powerEl || null
      };
    }
    return {
      x: Math.min(viewW - 40, anchor.x + 76),
      y: Math.max(54, anchor.y - 54),
      el: powerEl || null
    };
  }

  function pulsePowerTargetGlow() {
    const powerEl = document.querySelector('#fsFurnaceJudgment [data-judge-power]');
    if (!powerEl) return;
    powerEl.classList.remove('is-num-pop', 'is-yuan-glow');
    void powerEl.offsetWidth;
    powerEl.classList.add('is-num-pop', 'is-yuan-glow');
    scheduleCleanup(() => {
      powerEl.classList.remove('is-num-pop', 'is-yuan-glow');
    }, 340);
  }

  function playNineTurnRitual(anchor, payload) {
    const nodeTxt = payload.nodeGain > 0 ? `九转成元 +${payload.nodeGain}` : '九转成元';
    craftStats.nineTurnRituals++;
    craftStats.lastEventAt = Date.now();

    if (isReducedMotion()) {
      playSfx('node');
      spawnBannerText(nodeTxt, 'gold');
      return;
    }

    // 阶段 1（0-160ms）：聚灵回吸 + 舞台边缘极轻压暗聚光（不遮挡按钮）
    const stageEl = document.getElementById('fsSceneStage');
    if (stageEl) {
      const oldVig = stageEl.querySelector('.fs-fx-stage-vignette');
      if (oldVig) oldVig.remove();
      const vig = document.createElement('div');
      vig.className = 'fs-fx-stage-vignette';
      vig.setAttribute('aria-hidden', 'true');
      stageEl.appendChild(vig);
      scheduleCleanup(() => {
        if (vig.parentNode) vig.parentNode.removeChild(vig);
      }, 520);
    }

    const goldPalette = ['#fff2bf', '#ffd977', '#f0b84c', '#ffe69e'];
    for (let i = 0; i < 12; i++) {
      const baseAngle = (Math.PI * 2 * i) / 12 + (i % 2 === 0 ? 0.12 : -0.08);
      convergeDots.push({
        tx: anchor.x,
        ty: anchor.y,
        startAngle: baseAngle,
        swirl: (i % 2 === 0 ? 1 : -1) * 0.55,
        startRadius: 56 + (i % 3) * 14,
        size: 2.4 + (i % 3) * 0.6,
        color: goldPalette[i % goldPalette.length],
        life: 0.16,
        age: 0
      });
    }
    startLoop();

    // 阶段 2（160-480ms）：古印绽放 + 三音古磬 + 宣纸金箔
    scheduleCleanup(() => {
      playSfx('node');
      spawnRing(anchor.x, anchor.y, { r0: 20, r1: 148, life: 0.44, width: 4.2, color: '#ffe082' });
      spawnGoldFoil(anchor.x, anchor.y, 14);
      spawnBannerText(nodeTxt, 'gold');
      if (fxDom) {
        const seal = document.createElement('div');
        seal.className = 'fs-fx-nine-seal';
        seal.style.left = anchor.x + 'px';
        seal.style.top = anchor.y + 'px';
        fxDom.appendChild(seal);
        scheduleCleanup(() => {
          if (seal.parentNode) seal.parentNode.removeChild(seal);
        }, 360);
      }
    }, 160);

    // 阶段 3（340-640ms）：凝元入数（元珠抵达药力栏后再触发药力数字滚动与金晕）
    let powerRolled = false;
    scheduleCleanup(() => {
      const target = resolvePowerTargetPoint(anchor);
      const beadCount = 3;
      for (let i = 0; i < beadCount; i++) {
        const ctrlOffset = (i - 1) * 28;
        const p0 = { x: anchor.x + (i - 1) * 6, y: anchor.y - 4 };
        const p1 = { x: target.x, y: target.y };
        const ctrl = {
          x: (p0.x + p1.x) * 0.5 + ctrlOffset,
          y: Math.min(p0.y, p1.y) - 46 - i * 10
        };
        yuanBeads.push({
          p0,
          ctrl,
          p1,
          delay: i * 0.03,
          life: 0.24,
          age: 0,
          trail: [],
          onArrive: pt => {
            spawnRing(pt.x, pt.y, { r0: 4, r1: 24, life: 0.2, width: 2.2, color: '#ffd978', alpha: 0.8 });
            if (!powerRolled && payload.nextPower > payload.prevPower) {
              powerRolled = true;
              popJudgeNumbers({
                crossedNode: true,
                rollNow: true,
                prevPower: payload.prevPower,
                nextPower: payload.nextPower
              });
            } else if (i === beadCount - 1) {
              pulsePowerTargetGlow();
            }
          }
        });
      }
      startLoop();
    }, 340);
  }

  function spawnToolRelay(tools, anchor) {
    if (!Array.isArray(tools) || !tools.length || !ensureLayer() || !fxDom) return;
    const unique = [];
    const seen = new Set();
    for (let i = 0; i < tools.length; i++) {
      const t = tools[i];
      if (!t || !t.id || seen.has(t.id)) continue;
      seen.add(t.id);
      unique.push(t);
      if (unique.length >= 5) break;
    }
    if (!unique.length) return;

    let tray = document.getElementById('fsFxToolTray');
    if (!tray) {
      tray = document.createElement('div');
      tray.className = 'fs-fx-tool-tray';
      tray.id = 'fsFxToolTray';
      fxDom.appendChild(tray);
    }

    const stageRect = safeRect(document.getElementById('fsSceneStage'));
    const judgeRect = safeRect(document.getElementById('fsFurnaceJudgment'));
    const isMobile = viewW <= 650;
    let baseLeft = 14;
    let baseTop = 64;
    const bannerEl = fxDom.querySelector('.fs-fx-banner');
    const bannerRect = bannerEl ? safeRect(bannerEl) : null;
    if (isMobile) {
      const fbEl = document.getElementById('fsFloatFeedback');
      const fbRect = fbEl && !fbEl.hidden && fbEl.textContent ? safeRect(fbEl) : null;
      const toastEl = document.getElementById('fsToast');
      const toastRect = toastEl && !toastEl.hidden && toastEl.textContent ? safeRect(toastEl) : null;
      baseLeft = stageRect ? Math.max(10, stageRect.left + 10) : 10;
      baseTop = Math.max(
        stageRect ? stageRect.top + 52 : 126,
        fbRect ? fbRect.bottom + 8 : 0,
        toastRect ? toastRect.bottom + 8 : 0,
        bannerRect ? bannerRect.bottom + 8 : 0
      );
    } else if (anchor && judgeRect) {
      baseLeft = Math.max(16, Math.min(judgeRect.left - 186, anchor.x + 56));
      baseTop = Math.max(62, anchor.y - 84, bannerRect ? bannerRect.bottom + 8 : 0);
    } else if (stageRect) {
      baseLeft = Math.max(16, stageRect.left + 20);
      baseTop = Math.max(60, stageRect.top + 56);
    }

    tray.style.left = baseLeft + 'px';
    tray.style.top = baseTop + 'px';

    while (tray.children.length >= 5) {
      tray.removeChild(tray.firstChild);
    }

    const reduced = isReducedMotion();
    unique.forEach((tool, idx) => {
      scheduleCleanup(() => {
        if (!tray || !document.body.contains(tray)) return;
        while (tray.children.length >= 5) {
          tray.removeChild(tray.firstChild);
        }
        const badge = document.createElement('div');
        badge.className = 'fs-fx-tool-badge';
        if (tool.icon) {
          const img = document.createElement('img');
          img.src = tool.icon;
          img.alt = '';
          badge.appendChild(img);
        }
        const span = document.createElement('span');
        span.textContent = tool.name || tool.id;
        badge.appendChild(span);
        if (tool.effect) {
          const em = document.createElement('em');
          em.textContent = tool.effect;
          badge.appendChild(em);
        }
        tray.appendChild(badge);
        playSfx('relay', { index: idx });
        craftStats.toolRelays++;
        craftStats.lastEventAt = Date.now();

        // 定位炉侧法器节点，高亮发力并向目标发射灵气丝线
        const toolNode = document.querySelector(`#fsFurnaceToolRail .fs-mini-tool[data-tool-id="${tool.id}"]`) ||
          document.querySelector(`#fsFurnaceJudgment .fs-mini-tool[data-tool-id="${tool.id}"]`);
        const tRect = safeRect(toolNode);
        const nodeVisible = !!(tRect && tRect.bottom > 4 && tRect.top < viewH - 4 && tRect.right > 4 && tRect.left < viewW - 4);
        if (nodeVisible && toolNode) {
          toolNode.classList.remove('is-tool-firing');
          void toolNode.offsetWidth;
          toolNode.classList.add('is-tool-firing');
          scheduleCleanup(() => {
            toolNode.classList.remove('is-tool-firing');
          }, 240);
        }

        const targetKind = TOOL_POWER_IDS.has(tool.id) ? 'power' : 'pill';
        const tone = TOOL_JADE_IDS.has(tool.id) ? 'jade' : 'gold';

        if (!reduced) {
          let sx;
          let sy;
          if (nodeVisible && toolNode) {
            const imgRect = safeRect(toolNode.querySelector('img')) || tRect;
            sx = imgRect.left + imgRect.width * 0.5;
            sy = imgRect.top + imgRect.height * 0.5;
          } else {
            const latestStage = safeRect(document.getElementById('fsSceneStage'));
            sx = latestStage ? Math.min(viewW - 16, latestStage.right - 14) : Math.min(viewW - 16, anchor.x + 86);
            sy = Math.max(58, Math.min(viewH - 72, anchor.y - 18 + idx * 16));
          }

          const latestAnchor = getFurnaceAnchor();
          const ptTarget = targetKind === 'power'
            ? resolvePowerTargetPoint(latestAnchor)
            : { x: latestAnchor.x, y: latestAnchor.y };
          const tx = ptTarget.x;
          const ty = ptTarget.y;
          const arcLift = targetKind === 'power' ? -34 : -42;
          relayBeams.push({
            p0: { x: sx, y: sy },
            ctrl: { x: (sx + tx) * 0.5 + (idx % 2 === 0 ? -14 : 14), y: Math.min(sy, ty) + arcLift },
            p1: { x: tx, y: ty },
            tone,
            life: 0.17,
            age: 0
          });
          startLoop();

          scheduleCleanup(() => {
            const ringColor = tone === 'jade' ? '#7ea892' : '#f4c864';
            if (targetKind === 'power') {
              pulsePowerTargetGlow();
              spawnRing(tx, ty, { r0: 4, r1: 22, life: 0.2, width: 2.2, color: ringColor, alpha: 0.74 });
            } else {
              spawnRing(tx, ty, { r0: 10, r1: 36, life: 0.22, width: 2.4, color: ringColor, alpha: 0.76 });
            }
          }, 170);
        } else if (targetKind === 'power') {
          popJudgeNumbers({ powerChanged: true });
        }

        scheduleCleanup(() => {
          badge.classList.add('is-leaving');
          scheduleCleanup(() => {
            if (badge.parentNode) badge.parentNode.removeChild(badge);
          }, 220);
        }, 900);
      }, idx * 55);
    });
  }

  function clearWindupTimers() {
    windupTimers.forEach(id => clearTimeout(id));
    windupTimers.clear();
  }

  function cancelFanWindup() {
    clearWindupTimers();
    windupState = { active: false, whooshed: false };
    const fireEl = document.getElementById('fsLivingFire');
    const pillEl = document.getElementById('fsPillAnchor');
    const fanEl = document.getElementById('fsFanProp');
    if (fireEl) fireEl.classList.remove('is-charge');
    if (pillEl) pillEl.classList.remove('is-charging');
    if (fanEl) fanEl.classList.remove('is-windup', 'is-windup-heavy');
  }

  function beginFanWindup(opts) {
    const o = opts || {};
    const ms = Number(o.durationMs || 0);
    const highRisk = !!o.highRisk;
    clearWindupTimers();
    if (isReducedMotion() || isAutomatedSkip() || ms <= 0) {
      windupState = { active: false, whooshed: false };
      return { skipped: true, windupWhooshed: false };
    }
    const fireEl = document.getElementById('fsLivingFire');
    const pillEl = document.getElementById('fsPillAnchor');
    const fanEl = document.getElementById('fsFanProp');
    if (fireEl) fireEl.classList.add('is-charge');
    if (pillEl && highRisk) pillEl.classList.add('is-charging');
    if (fanEl) {
      fanEl.classList.remove('is-fan-stroke');
      fanEl.classList.add('is-windup');
      if (highRisk) fanEl.classList.add('is-windup-heavy');
      else fanEl.classList.remove('is-windup-heavy');
    }
    let whooshed = false;
    if (highRisk) {
      playSfx('charge', { durationMs: ms });
    } else {
      const riskVal = o.riskExplode != null ? Number(o.riskExplode) : 0;
      playSfx('fan_whoosh', { riskExplode: riskVal });
      whooshed = true;
      const roarDelay = Math.min(70, Math.max(35, Math.round(ms * 0.35)));
      const roarId = setTimeout(() => {
        windupTimers.delete(roarId);
        if (windupState.active) playSfx('hearth_roar', { riskExplode: riskVal });
      }, roarDelay);
      windupTimers.add(roarId);
    }
    windupState = { active: true, whooshed };
    return { skipped: false, windupWhooshed: whooshed };
  }

  function playAnticipation(durationMs, onDone) {
    const ms = Number(durationMs || 140);
    const res = beginFanWindup({ durationMs: ms, highRisk: true });
    if (res.skipped) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    scheduleCleanup(() => {
      cancelFanWindup();
      if (typeof onDone === 'function') onDone();
    }, ms);
  }

  function onRefine(payload) {
    if (!payload) return;
    if (!ensureLayer()) return;
    const anchor = getFurnaceAnchor(payload.anchorRect);
    const outcome = payload.outcome || 'success';
    const turnGain = Number(payload.turnGain || 0);
    const alreadyWhooshed = !!(payload.windupWhooshed || windupState.whooshed);

    cancelFanWindup();

    if (!alreadyWhooshed) {
      const riskVal = Number(payload.riskExplode || 0);
      playSfx('fan_whoosh', { riskExplode: riskVal });
      scheduleCleanup(() => {
        playSfx('hearth_roar', { riskExplode: riskVal });
      }, 65);
    }

    pulseFireSurge();
    spawnHeatDraft(anchor);
    triggerPillSurfaceFx(payload);

    if (outcome === 'quenched') {
      playSfx('protect');
      triggerStageMotion('is-fx-shake-damage', 280);
      spawnRing(anchor.x, anchor.y, { r0: 18, r1: 128, life: 0.48, width: 4.5, color: '#f4c864' });
      spawnEmbers(anchor.x, anchor.y, 18, {
        colors: ['#ffd977', '#e8a848', '#8d8278', '#5e554e', '#3d3732'],
        spread: Math.PI * 2,
        gravity: -55,
        minSpeed: 36,
        maxSpeed: 135,
        minSize: 3,
        maxSize: 8,
        minLife: 0.55,
        maxLife: 1.05
      });
      if (fxDom && !isReducedMotion()) {
        const tr = payload.talismanRect;
        const sx = tr ? tr.left + tr.width * 0.5 : anchor.x + 56;
        const sy = tr ? tr.top + tr.height * 0.5 : anchor.y + 18;
        const slip = document.createElement('div');
        slip.className = 'fs-fx-talisman-quench';
        slip.style.left = sx + 'px';
        slip.style.top = sy + 'px';
        slip.style.setProperty('--dx', Math.round(anchor.x - sx) + 'px');
        slip.style.setProperty('--dy', Math.round(anchor.y - sy) + 'px');
        slip.innerHTML = '<span>旧镇符</span>';
        fxDom.appendChild(slip);
        scheduleCleanup(() => {
          if (slip.parentNode) slip.parentNode.removeChild(slip);
        }, 920);
      }
      spawnFloatText(anchor.x, anchor.y - 38, '旧镇符压火', 'protect', 0);
    } else if (payload.protectedBy) {
      playSfx('protect');
      spawnRing(anchor.x, anchor.y, { r0: 18, r1: 112, life: 0.44, width: 4, color: '#58b79a' });
      spawnEmbers(anchor.x, anchor.y, 10, { colors: ['#9ee8cf', '#58b79a', '#e9fff7'], minSpeed: 40, maxSpeed: 120 });
      spawnFloatText(anchor.x, anchor.y - 38, '抵挡炸炉', 'protect', 0);
    }

    if (outcome === 'big' || payload.isBig) {
      triggerHitFlash('big');
      triggerStageMotion('is-fx-shake-light', 220);
      spawnRing(anchor.x, anchor.y, { r0: 16, r1: 118, life: 0.38, width: 4, color: '#ffd977' });
      spawnEmbers(anchor.x, anchor.y, 16, { colors: ['#fff3bd', '#ffd15c', '#ff9b3d', '#ff6f2c'], minSpeed: 80, maxSpeed: 210 });
      spawnGoldFoil(anchor.x, anchor.y, 16);
      spawnFloatText(anchor.x, anchor.y - 34, turnGain > 0 ? `大成 +${turnGain}转` : '大成', 'big', 0);
    } else if (outcome === 'success') {
      spawnRing(anchor.x, anchor.y, { r0: 12, r1: 72, life: 0.28, width: 2.5, color: '#f3b859' });
      spawnEmbers(anchor.x, anchor.y, 8, { minSpeed: 55, maxSpeed: 145 });
      spawnFloatText(anchor.x, anchor.y - 30, turnGain > 0 ? `+${turnGain}转` : '精进', 'success', 0);
    } else if (outcome === 'hold') {
      spawnEmbers(anchor.x, anchor.y, 6, { minSpeed: 30, maxSpeed: 85, alpha: 0.65 });
      if (!payload.protectedBy) {
        spawnFloatText(anchor.x, anchor.y - 26, '火候维持', 'hold', 0);
      }
    } else if (outcome === 'damage') {
      triggerStageMotion('is-fx-shake-damage', 260);
      spawnEmbers(anchor.x, anchor.y, 12, {
        colors: ['#8d786a', '#63534a', '#a85a44', '#c58f74'],
        spread: 2.6,
        gravity: 160,
        minSpeed: 50,
        maxSpeed: 140,
        minLife: 0.35,
        maxLife: 0.65
      });
      spawnFloatText(anchor.x, anchor.y - 30, '受损', 'damage', 0);
    } else if (outcome === 'explode') {
      triggerHitFlash('explode');
      triggerStageMotion('is-fx-shake-heavy', 360);
      spawnRing(anchor.x, anchor.y, { r0: 20, r1: 150, life: 0.42, width: 5, color: '#e85f3a' });
      spawnEmbers(anchor.x, anchor.y, 16, {
        colors: ['#4b433f', '#665b55', '#342e2c'],
        spread: Math.PI * 2,
        gravity: -40,
        minSpeed: 40,
        maxSpeed: 130,
        minSize: 8,
        maxSize: 16,
        grow: 0.9,
        alpha: 0.55,
        minLife: 0.55,
        maxLife: 0.95
      });
      spawnEmbers(anchor.x, anchor.y, 26, {
        colors: ['#ff8744', '#ffcf6e', '#d64527', '#9c301c'],
        spread: Math.PI * 2,
        gravity: 190,
        minSpeed: 90,
        maxSpeed: 260
      });
      spawnFloatText(anchor.x, anchor.y - 36, '炸炉', 'damage', 0);
    }

    // 炉口粒子随状态分层：低药力白药雾 -> 过60金丝丹香 -> 高险过火黑烟
    if (outcome !== 'explode' && outcome !== 'quenched') {
      const nextPow = Number(payload.nextPower || 0);
      const riskVal = Number(payload.riskExplode || 0);
      if (riskVal >= 0.22 || outcome === 'damage') {
        spawnEmbers(anchor.x, anchor.y - 12, 6, {
          colors: ['#4d3f38', '#332924', '#69564c'],
          spread: 1.4,
          gravity: -45,
          minSpeed: 28,
          maxSpeed: 76,
          minSize: 5,
          maxSize: 10,
          grow: 0.65,
          alpha: 0.42,
          minLife: 0.45,
          maxLife: 0.78
        });
      } else if (nextPow >= 60) {
        spawnEmbers(anchor.x, anchor.y - 10, 6, {
          colors: ['#ffe89e', '#ffd166', '#f4b448'],
          spread: 1.8,
          gravity: -58,
          minSpeed: 24,
          maxSpeed: 68,
          minSize: 2,
          maxSize: 4,
          alpha: 0.85,
          minLife: 0.48,
          maxLife: 0.82
        });
      } else {
        spawnEmbers(anchor.x, anchor.y - 10, 5, {
          colors: ['#f6efe4', '#e8dfd1', '#fffaf0'],
          spread: 1.5,
          gravity: -38,
          minSpeed: 18,
          maxSpeed: 52,
          minSize: 5,
          maxSize: 9,
          grow: 0.55,
          alpha: 0.42,
          minLife: 0.45,
          maxLife: 0.75
        });
      }
    }

    if (payload.crossedNode) {
      playNineTurnRitual(anchor, payload);
    }

    if (payload.ritualJustFilled) {
      playSfx('ritual_ready');
      spawnRing(anchor.x, anchor.y, { r0: 16, r1: 132, life: 0.45, width: 4, color: '#ffd066' });
      spawnBannerText('护炉符已满 · 开启免炸冲刺', 'gold');
    }

    if (payload.reachedMilestone) {
      playSfx('milestone');
      spawnRing(anchor.x, anchor.y, { r0: 22, r1: 160, life: 0.52, width: 4.5, color: '#ffe48f' });
      spawnBannerText(payload.milestoneText || '丹成可售！', 'gold');
      const demandBtn = document.getElementById('btnNavCounter') || document.getElementById('btnOpenDemands');
      if (demandBtn) {
        demandBtn.classList.remove('is-milestone-flash');
        void demandBtn.offsetWidth;
        demandBtn.classList.add('is-milestone-flash');
        scheduleCleanup(() => demandBtn.classList.remove('is-milestone-flash'), 600);
      }
    }

    popJudgeNumbers({
      turnChanged: turnGain !== 0 || outcome === 'damage',
      powerChanged: payload.nextPower !== payload.prevPower,
      prevPower: payload.prevPower,
      nextPower: payload.nextPower,
      crossedNode: !!payload.crossedNode
    });

    if (Array.isArray(payload.triggeredTools) && payload.triggeredTools.length) {
      spawnToolRelay(payload.triggeredTools, anchor);
    }
  }

  function onBatchRefine(payload) {
    if (!payload) return;
    if (!ensureLayer()) return;
    const anchor = getFurnaceAnchor();
    const steps = Math.max(1, Number(payload.steps || 1));
    const hits = Math.min(steps, 7);
    const gained = Number(payload.gained || 0);
    const label = payload.label || '连催';

    if (isReducedMotion()) {
      playSfx(payload.bigCount > 0 ? 'big' : 'fan', { streak: payload.endTurn || steps });
      spawnFloatText(anchor.x, anchor.y - 36, `${label} +${gained}转`, 'big', 0);
      if (Array.isArray(payload.triggeredTools) && payload.triggeredTools.length) {
        spawnToolRelay(payload.triggeredTools, anchor);
      }
      return;
    }

    for (let i = 0; i < hits; i++) {
      scheduleCleanup(() => {
        playSfx('fan', { streak: i + 1 });
        pulseFireSurge();
        spawnHeatDraft(anchor);
        spawnEmbers(anchor.x, anchor.y, 7, { minSpeed: 65, maxSpeed: 160 });
        if (i === hits - 1) {
          if (payload.bigCount > 0) {
            playSfx('big');
            spawnRing(anchor.x, anchor.y, { r0: 16, r1: 120, life: 0.36, width: 4, color: '#ffd977' });
            triggerStageMotion('is-fx-shake-light', 200);
          }
          spawnFloatText(anchor.x, anchor.y - 40, `${label} +${gained}转`, 'big', 0);
        }
      }, i * 65);
    }

    if (Array.isArray(payload.triggeredTools) && payload.triggeredTools.length) {
      spawnToolRelay(payload.triggeredTools, anchor);
    }
  }

  function flyParticleDom(fromRect, toRect, className, durationMs, arcHeight, onArrive) {
    if (!ensureLayer() || !fxDom) return;
    if (isReducedMotion()) {
      if (typeof onArrive === 'function') onArrive();
      return;
    }
    const sx = fromRect ? fromRect.left + fromRect.width * 0.5 : viewW * 0.5;
    const sy = fromRect ? fromRect.top + fromRect.height * 0.5 : viewH * 0.45;
    const ex = toRect ? toRect.left + toRect.width * 0.5 : viewW * 0.82;
    const ey = toRect ? toRect.top + toRect.height * 0.5 : 44;

    const el = document.createElement('div');
    el.className = className;
    el.style.left = sx + 'px';
    el.style.top = sy + 'px';
    fxDom.appendChild(el);

    const startAt = performance.now();
    function step(now) {
      const t = Math.min(1, (now - startAt) / durationMs);
      const ease = 1 - Math.pow(1 - t, 2);
      const cx = sx + (ex - sx) * ease;
      const cy = sy + (ey - sy) * ease - Math.sin(t * Math.PI) * arcHeight;
      el.style.left = cx + 'px';
      el.style.top = cy + 'px';
      el.style.transform = `translate(-50%, -50%) scale(${1 - t * 0.25})`;
      el.style.opacity = t > 0.85 ? String((1 - t) / 0.15) : '1';
      if (t < 1) {
        window.requestAnimationFrame(step);
      } else {
        if (el.parentNode) el.parentNode.removeChild(el);
        if (typeof onArrive === 'function') onArrive();
      }
    }
    window.requestAnimationFrame(step);
  }

  function bounceTarget(el) {
    if (!el || isReducedMotion()) return;
    el.classList.remove('is-fx-target-pop');
    void el.offsetWidth;
    el.classList.add('is-fx-target-pop');
    scheduleCleanup(() => {
      el.classList.remove('is-fx-target-pop');
    }, 320);
  }

  function onCollect(payload) {
    if (!ensureLayer()) return;
    const p = payload || {};
    const fromRect = p.fromRect || safeRect(document.getElementById('fsPillAnchor'));
    const targetEl = document.querySelector('[data-stock-tab="products"]') || document.querySelector('.fs-rack-panel') || document.getElementById('fsTopbar');
    const toRect = p.toRect || safeRect(targetEl);
    flyParticleDom(fromRect, toRect, 'fs-fx-fly-pill', 360, 54, () => {
      bounceTarget(targetEl);
    });
    if (p.highlightCounter) {
      const counterTab = document.getElementById('btnNavCounter');
      const counterRect = safeRect(counterTab);
      if (counterRect) {
        flyParticleDom(fromRect, counterRect, 'fs-fx-fly-pill is-to-counter', 460, 40, () => {
          const latestTab = document.getElementById('btnNavCounter');
          if (latestTab) {
            bounceTarget(latestTab);
            latestTab.classList.add('is-tut-warm-pulse');
            scheduleCleanup(() => latestTab.classList.remove('is-tut-warm-pulse'), 2400);
          }
        });
      }
    }
  }

  function onFeedHerb(payload) {
    if (!ensureLayer()) return;
    const p = payload || {};
    const toEl = document.getElementById('fsPillAnchor') || document.getElementById('btnFurnaceMouth') || document.getElementById('fsSceneStage');
    const toRect = p.toRect || safeRect(toEl);
    const fromRect = p.fromRect || (toRect ? { left: toRect.left + toRect.width * 0.5, top: toRect.bottom + 80, width: 24, height: 24 } : null);
    flyParticleDom(fromRect, toRect, 'fs-fx-fly-herb', 340, 48, () => {
      const anchor = getFurnaceAnchor();
      spawnRing(anchor.x, anchor.y, { r0: 10, r1: 68, life: 0.34, width: 2.5, color: '#f3c364' });
      spawnEmbers(anchor.x, anchor.y, 7, { colors: ['#ffe79e', '#f5b852', '#fff7dc'], minSpeed: 32, maxSpeed: 96 });
    });
  }

  function showMouthRippleDemo(targetEl) {
    if (!ensureLayer() || !fxDom || isReducedMotion()) return;
    const el = targetEl || document.getElementById('btnRefine') || document.getElementById('btnFurnaceMouth');
    const r = safeRect(el);
    if (!r) return;
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    for (let i = 0; i < 2; i++) {
      scheduleCleanup(() => {
        if (!fxDom) return;
        const rip = document.createElement('div');
        rip.className = 'fs-fx-mouth-ripple';
        rip.style.left = cx + 'px';
        rip.style.top = cy + 'px';
        fxDom.appendChild(rip);
        scheduleCleanup(() => {
          if (rip.parentNode) rip.parentNode.removeChild(rip);
        }, 980);
      }, i * 320);
    }
  }

  function clearInnerVoice() {
    if (!fxDom) return;
    fxDom.querySelectorAll('.fs-fx-inner-voice').forEach(el => el.remove());
  }

  function showInnerVoice(text, durationMs = 3800) {
    if (!text || !ensureLayer() || !fxDom) return;
    clearInnerVoice();
    const stage = document.getElementById('fsSceneStage') || document.getElementById('fsMain');
    const sr = safeRect(stage);
    const el = document.createElement('div');
    el.className = 'fs-fx-inner-voice';
    el.textContent = text;
    if (sr) {
      el.style.left = (sr.left + sr.width * 0.5) + 'px';
      el.style.top = Math.max(66, sr.top + 14) + 'px';
    }
    fxDom.appendChild(el);
    scheduleCleanup(() => {
      if (el.parentNode) el.classList.add('is-fading');
    }, Math.max(800, durationMs - 320));
    scheduleCleanup(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, durationMs);
  }

  function showRentGapBar(payload) {
    if (!payload || !ensureLayer() || !fxDom) return;
    fxDom.querySelectorAll('.fs-fx-rent-gap').forEach(el => el.remove());
    const prev = Math.max(0, Math.round(Number(payload.prevCoins || 0)));
    const next = Math.max(0, Math.round(Number(payload.nextCoins || 0)));
    const rent = Math.max(1, Math.round(Number(payload.rentAmount || 150)));
    const gap = Math.max(0, rent - next);
    const pctPrev = Math.min(100, Math.round((prev / rent) * 100));
    const pctNext = Math.min(100, Math.round((next / rent) * 100));
    const stage = document.getElementById('fsMain');
    const sr = safeRect(stage);
    const el = document.createElement('div');
    el.className = 'fs-fx-rent-gap';
    if (sr) {
      el.style.left = (sr.left + sr.width * 0.5) + 'px';
      el.style.top = Math.max(62, sr.top + 10) + 'px';
    }
    el.innerHTML = `
      <div class="fs-rent-gap-head">
        <span>三日铺租进度</span>
        <strong class="fs-num">${prev} → ${next} / ${rent} 文${gap > 0 ? ` · 还差 ${gap} 文` : ' · 已凑齐'}</strong>
      </div>
      <div class="fs-rent-gap-track"><i style="width:${pctPrev}%"></i></div>
    `;
    fxDom.appendChild(el);
    // 按铺租条最终位置避让，入场动画从上方滑入。
    const toast = document.getElementById('fsToast');
    if (toast) toast.style.setProperty('--rent-toast-top', (el.offsetTop + el.offsetHeight + 12) + 'px');
    window.requestAnimationFrame(() => {
      const bar = el.querySelector('.fs-rent-gap-track i');
      if (bar) bar.style.width = `${pctNext}%`;
    });
    scheduleCleanup(() => {
      if (el.parentNode) el.classList.add('is-fading');
    }, 2900);
    scheduleCleanup(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3300);
  }

  function animateCoinNumber(earned) {
    if (isReducedMotion() || !(earned > 0)) return;
    const coinEl = document.querySelector('#fsTopbar .fs-coin-pill strong, #fsTopbar [data-coin-value]');
    if (!coinEl) return;
    const rawText = (coinEl.textContent || '').replace(/[^\d-]/g, '');
    const endVal = parseInt(rawText, 10);
    if (!Number.isFinite(endVal)) return;
    const startVal = Math.max(0, endVal - earned);
    const startAt = performance.now();
    const dur = 300;
    function step(now) {
      if (!document.body.contains(coinEl)) return;
      const t = Math.min(1, (now - startAt) / dur);
      const cur = Math.round(startVal + (endVal - startVal) * (1 - Math.pow(1 - t, 2)));
      coinEl.textContent = String(cur);
      if (t < 1) {
        window.requestAnimationFrame(step);
      } else {
        coinEl.textContent = String(endVal);
        bounceTarget(coinEl.parentElement || coinEl);
      }
    }
    window.requestAnimationFrame(step);
  }

  function onSell(payload) {
    if (!ensureLayer()) return;
    const p = payload || {};
    const earned = Number(p.earned || 0);
    const repaid = Number(p.repaid || 0);
    playSfx('sell', { earned: earned || repaid });

    const fromEl = document.querySelector('.fs-cust-figure.is-selected') || document.getElementById('fsMain');
    const fromRect = p.fromRect || safeRect(fromEl);
    const coinValEl = document.querySelector('#fsTopbar [data-coin-value]');
    const coinTarget = (coinValEl && coinValEl.parentElement) || document.querySelector('#fsTopbar .fs-coin-pill') || document.getElementById('fsTopbar');
    const toRect = p.toRect || safeRect(coinTarget);

    const sx = fromRect ? fromRect.left + fromRect.width * 0.5 : viewW * 0.5;
    const sy = fromRect ? fromRect.top + fromRect.height * 0.45 : viewH * 0.5;
    if (earned > 0) {
      spawnFloatText(sx, sy - 20, repaid > 0 ? `+${earned} 钱（抵账 ${repaid}）` : `+${earned} 钱`, 'gold', 0);
    } else if (repaid > 0) {
      spawnFloatText(sx, sy - 20, `抵赊账 ${repaid} 钱`, 'gold', 0);
    }

    const coinCount = earned >= 500 ? 6 : earned >= 150 ? 4 : earned > 0 ? 3 : repaid > 0 ? 2 : 0;
    for (let i = 0; i < coinCount; i++) {
      scheduleCleanup(() => {
        const jitterFrom = fromRect
          ? { left: fromRect.left + (Math.random() - 0.5) * 32, top: fromRect.top + (Math.random() - 0.5) * 20, width: fromRect.width, height: fromRect.height }
          : null;
        const latestCoinEl = document.querySelector('#fsTopbar [data-coin-value]');
        const latestTarget = (latestCoinEl && latestCoinEl.parentElement) || document.querySelector('#fsTopbar .fs-coin-pill') || document.getElementById('fsTopbar');
        flyParticleDom(jitterFrom, toRect, 'fs-fx-fly-coin', 340, 42 + i * 8, i === coinCount - 1 ? () => bounceTarget(latestTarget) : null);
      }, i * 48);
    }
    if (earned > 0) {
      window.requestAnimationFrame(() => animateCoinNumber(earned));
    }
  }

  function onRentPaid(amount) {
    if (!ensureLayer() || !fxDom) return;
    playSfx('stamp');
    const el = document.createElement('div');
    el.className = 'fs-fx-stamp';
    el.textContent = '租讫';
    fxDom.appendChild(el);
    triggerStageMotion('is-fx-shake-light', 220);
    scheduleCleanup(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, isReducedMotion() ? 950 : 1200);
    if (amount > 0) {
      spawnFloatText(viewW * 0.5, viewH * 0.54, `租钱已缴 -${amount}钱`, 'gold', 120);
    }
  }

  let cascadeState = null;

  function stopMultiplierCascade(jumpToFinal) {
    if (!cascadeState) return;
    const cs = cascadeState;
    cascadeState = null;
    if (cs.skipHandler) {
      document.removeEventListener('pointerdown', cs.skipHandler, true);
    }
    cs.timers.forEach(id => clearTimeout(id));
    cs.timers.length = 0;
    if (jumpToFinal && cs.counterEl && cs.counterEl.parentNode) {
      const valEl = cs.counterEl.querySelector('.fs-fx-cascade-value');
      if (valEl) valEl.textContent = String(Math.round(cs.finalValue));
      if (cs.powerEl && document.body.contains(cs.powerEl)) {
        cs.powerEl.textContent = String(Math.round(cs.finalValue));
      }
      cs.counterEl.classList.add('is-leaving');
      const elToRemove = cs.counterEl;
      scheduleCleanup(() => {
        if (elToRemove.parentNode) elToRemove.parentNode.removeChild(elToRemove);
      }, 220);
    } else if (cs.counterEl && cs.counterEl.parentNode) {
      cs.counterEl.parentNode.removeChild(cs.counterEl);
    }
    cs.chips.forEach(ch => { if (ch.parentNode) ch.parentNode.removeChild(ch); });
    cs.chips.length = 0;
    document.querySelectorAll('.is-cascade-pop').forEach(el => el.classList.remove('is-cascade-pop'));
  }

  function playCascadeNote(kind, stepIdx) {
    if (!audioPrefs.sfx) return;
    const ac = getAudioCtx(false);
    if (!ac) return;
    try {
      const now = ac.currentTime;
      const instKey = kind === 'collect' ? 'jade_qing_note' : 'guqin_note';
      const rate = 1.0 + stepIdx * 0.08;
      if (sampleBuffers[instKey]) {
        const src = ac.createBufferSource();
        src.buffer = sampleBuffers[instKey];
        src.playbackRate.setValueAtTime(rate, now);
        const gain = ac.createGain();
        const baseGain = SAMPLE_PLAYBACK_GAIN[instKey] != null ? SAMPLE_PLAYBACK_GAIN[instKey] : DEFAULT_SAMPLE_GAIN;
        gain.gain.setValueAtTime(baseGain * 0.92, now);
        src.connect(gain);
        gain.connect(getSfxOut(ac));
        trackSfxNode(src);
        src.start(now);
      } else {
        const baseHz = kind === 'collect' ? 440 : 523.25;
        playToneNode(ac, { type: 'sine', freq: baseHz * rate, dur: 0.22, attack: 0.005, gain: 0.055, time: now });
      }
    } catch (_) {}
  }

  function formatCascadeStepLabel(step) {
    const mult = Number(step.mult || 1);
    const add = Number(step.add || 0);
    if (add > 0 && Math.abs(mult - 1) < 1e-6) {
      return `${step.name} +${Math.round(add)}`;
    }
    const multText = Number.isInteger(mult) ? String(mult) : mult.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return `${step.name} ×${multText}`;
  }

  function playMultiplierCascade(opts) {
    if (!opts || !Array.isArray(opts.steps) || !opts.steps.length) return;
    if (isAutomatedSkip() || isReducedMotion()) return;
    if (!ensureLayer() || !fxDom) return;

    stopMultiplierCascade(false);

    const steps = opts.steps;
    const baseValue = Number(opts.baseValue || 0);
    const finalValue = Number(opts.finalValue != null ? opts.finalValue : steps[steps.length - 1].after);
    const unit = opts.unit ? String(opts.unit) : '';
    const kind = opts.kind === 'sale' ? 'sale' : 'collect';

    const anchorRect = safeRect(opts.anchorEl);
    const cx = anchorRect ? anchorRect.left + anchorRect.width * 0.5 : viewW * 0.5;
    const cy = anchorRect ? Math.max(96, anchorRect.top + anchorRect.height * 0.25) : viewH * 0.34;
    const stepMs = steps.length <= 5
      ? Math.max(180, Math.min(240, Math.floor(1050 / steps.length)))
      : Math.max(80, Math.floor(1200 / steps.length));

    const counterEl = document.createElement('div');
    counterEl.className = `fs-fx-cascade-counter is-${kind}`;
    counterEl.style.left = Math.min(viewW - 96, Math.max(96, cx)) + 'px';
    counterEl.style.top = Math.min(viewH - 96, Math.max(84, cy)) + 'px';
    counterEl.innerHTML = `<span class="fs-fx-cascade-value fs-num">${Math.round(baseValue)}</span>${unit ? `<em class="fs-fx-cascade-unit">${unit}</em>` : ''}`;
    fxDom.appendChild(counterEl);

    const powerEl = kind === 'collect' ? document.querySelector('#fsFurnaceJudgment [data-judge-power]') : null;
    const cs = {
      timers: [],
      chips: [],
      counterEl,
      powerEl,
      finalValue,
      skipHandler: null
    };
    cs.skipHandler = () => stopMultiplierCascade(true);
    document.addEventListener('pointerdown', cs.skipHandler, { capture: true, passive: true });
    cascadeState = cs;

    steps.forEach((step, idx) => {
      const tid = setTimeout(() => {
        if (cascadeState !== cs) return;
        const valEl = cs.counterEl.querySelector('.fs-fx-cascade-value');
        if (valEl) {
          valEl.textContent = String(Math.round(Number(step.after || 0)));
          valEl.classList.remove('is-num-pop');
          void valEl.offsetWidth;
          valEl.classList.add('is-num-pop');
        }
        if (cs.powerEl && document.body.contains(cs.powerEl)) {
          cs.powerEl.textContent = String(Math.round(Number(step.after || 0)));
          cs.powerEl.classList.remove('is-num-pop');
          void cs.powerEl.offsetWidth;
          cs.powerEl.classList.add('is-num-pop');
        }
        const toolNode = step.id
          ? (document.querySelector(`.fs-mini-tool[data-tool-id="${step.id}"]`)
            || document.querySelector(`.fs-room-tool-slot[data-tool-id="${step.id}"]`)
            || document.querySelector(`[data-tool-id="${step.id}"]`))
          : null;
        if (toolNode) {
          toolNode.classList.remove('is-cascade-pop');
          void toolNode.offsetWidth;
          toolNode.classList.add('is-cascade-pop');
          const removeTid = setTimeout(() => toolNode.classList.remove('is-cascade-pop'), 260);
          cs.timers.push(removeTid);
        }
        const chip = document.createElement('div');
        chip.className = `fs-fx-cascade-chip is-${kind}`;
        const jitterX = (idx % 2 === 0 ? -1 : 1) * Math.min(48, 18 + (idx % 3) * 14);
        chip.style.left = Math.min(viewW - 92, Math.max(92, cx + jitterX)) + 'px';
        chip.style.top = Math.max(54, cy - 36 - (idx % 2) * 18) + 'px';
        chip.textContent = formatCascadeStepLabel(step);
        fxDom.appendChild(chip);
        cs.chips.push(chip);
        const chipTid = setTimeout(() => {
          if (chip.parentNode) chip.parentNode.removeChild(chip);
        }, 620);
        cs.timers.push(chipTid);

        playCascadeNote(kind, idx);
      }, idx * stepMs);
      cs.timers.push(tid);
    });

    const endTid = setTimeout(() => {
      if (cascadeState !== cs) return;
      stopMultiplierCascade(true);
    }, steps.length * stepMs + 280);
    cs.timers.push(endTid);
  }

  function resetEffects() {
    stopMultiplierCascade(false);
    activeTimers.forEach(id => clearTimeout(id));
    activeTimers.clear();
    clearWindupTimers();
    windupState = { active: false, whooshed: false };

    particles.length = 0;
    rings.length = 0;
    windArcs.length = 0;
    relayBeams.length = 0;
    yuanBeads.length = 0;
    convergeDots.length = 0;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (ctx) {
      ctx.clearRect(0, 0, viewW, viewH);
    }
    if (fxDom) {
      fxDom.innerHTML = '';
    }
    document.querySelectorAll('.fs-fx-stage-vignette').forEach(el => el.remove());
    document.querySelectorAll('.is-tool-firing').forEach(el => el.classList.remove('is-tool-firing'));
    document.querySelectorAll('.is-yuan-glow, .is-num-pop').forEach(el => el.classList.remove('is-yuan-glow', 'is-num-pop'));
    const pillAnchor = document.getElementById('fsPillAnchor');
    if (pillAnchor) {
      pillAnchor.classList.remove('is-anim-step', 'is-anim-big', 'is-anim-damage', 'is-anim-protect', 'is-charging');
      const sweepEl = pillAnchor.querySelector('.fs-pill-rune-sweep');
      if (sweepEl) {
        sweepEl.classList.remove('is-sweeping', 'is-big-sweep', 'is-reduced-flash');
        sweepEl.style.backgroundImage = '';
      }
      const crackEl = pillAnchor.querySelector('.fs-pill-crack-glow');
      if (crackEl) {
        crackEl.classList.remove('is-crack-glow', 'is-reduced-flash');
        crackEl.innerHTML = '';
      }
      const shieldEl = pillAnchor.querySelector('.fs-pill-shield-arc');
      if (shieldEl) {
        shieldEl.classList.remove('is-shield-pop', 'is-reduced-flash');
      }
    }
  }

  function setAudioPrefs(prefs) {
    const p = prefs && typeof prefs === 'object' ? prefs : {};
    if (p.sfx !== undefined) audioPrefs.sfx = p.sfx !== false;
    if (p.ambience !== undefined) audioPrefs.ambience = p.ambience !== false;
    if (p.bgm !== undefined) audioPrefs.bgm = p.bgm !== false;
    soundEnabled = audioPrefs.sfx;
    if (audioGraph && audioGraph.ac) {
      try {
        const now = audioGraph.ac.currentTime;
        audioGraph.sfxBus.gain.setTargetAtTime(audioPrefs.sfx ? 1 : 0.0001, now, 0.04);
        audioGraph.ambBus.gain.setTargetAtTime(audioPrefs.ambience ? 1 : 0.0001, now, 0.08);
        audioGraph.bgmBus.gain.setTargetAtTime(audioPrefs.bgm ? BGM_BUS_GAIN : 0.0001, now, 0.12);
      } catch (_) {}
    }
    if (!audioPrefs.sfx) stopActiveSfxNodes();
    if (!audioPrefs.ambience) stopAmbience();
    else if (ambActive && audioUnlocked) syncAmbience({ active: ambActive, scene: ambScene, riskExplode: ambRisk });
    if (!audioPrefs.bgm) pauseBgm();
    else if (audioUnlocked) playBgm();
  }

  function setSoundEnabled(val) {
    setAudioPrefs({ sfx: val !== false });
  }

  window.SpotJuice = {
    init: ensureLayer,
    setSoundEnabled,
    setAudioPrefs,
    getAudioPrefs: () => ({ ...audioPrefs }),
    getAudioSampleStates: () => ({ ...sampleStates }),
    syncAmbience,
    playBgm,
    beginFanWindup,
    cancelFanWindup,
    playAnticipation,
    playSfx,
    onRefine,
    onBatchRefine,
    onCollect,
    onFeedHerb,
    showMouthRippleDemo,
    showInnerVoice,
    clearInnerVoice,
    showRentGapBar,
    onSell,
    onRentPaid,
    playMultiplierCascade,
    resetEffects,
    getLastCraftStats: () => ({ ...craftStats })
  };
})();
