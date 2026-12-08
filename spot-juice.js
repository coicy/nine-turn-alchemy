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

  let audioCtx = null;
  let noiseBuffer = null;
  let soundEnabled = true;
  let audioUnlocked = false;

  let ambNode = null;
  let ambActive = false;
  let ambRisk = 0;
  let crackleTimer = 0;
  let visibilityBound = false;

  let fxLayer = null;
  let fxCanvas = null;
  let fxDom = null;
  let ctx = null;
  let dpr = 1;
  let viewW = 0;
  let viewH = 0;

  const particles = [];
  const rings = [];
  let rafId = 0;
  let lastFrameAt = 0;
  let resizeBound = false;
  const activeTimers = new Set();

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

  function getAudioCtx() {
    if (!soundEnabled) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      audioUnlocked = true;
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function getNoiseBuffer(ac) {
    if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer;
    const len = Math.floor(ac.sampleRate * 0.8);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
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
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + opts.dur + 0.02);
  }

  function playNoiseNode(ac, opts) {
    const now = opts.time != null ? opts.time : ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const filter = ac.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.freq || 800, now);
    if (opts.freqEnd != null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), now + opts.dur);
    }
    if (opts.q != null) filter.Q.setValueAtTime(opts.q, now);

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(opts.gain || 0.05, now + (opts.attack || 0.01));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(now);
    src.stop(now + opts.dur + 0.02);
  }

  function playSfx(kind, extra) {
    if (extra && extra.soundEnabled === false) return;
    const ac = getAudioCtx();
    if (!ac) return;
    try {
      const now = ac.currentTime;
      if (kind === 'start') {
        playToneNode(ac, { type: 'triangle', freq: 132, freqEnd: 58, dur: 0.22, gain: 0.09, time: now });
        playNoiseNode(ac, { filterType: 'bandpass', freq: 520, freqEnd: 260, q: 1.4, dur: 0.16, gain: 0.038, time: now + 0.02 });
      } else if (kind === 'fan' || kind === 'step') {
        const idxSource = (extra && (extra.streak != null ? extra.streak : extra.turn)) || 0;
        const idx = Math.max(0, Math.min(PENTATONIC.length - 1, Math.floor(idxSource) % PENTATONIC.length));
        const baseFreq = PENTATONIC[idx];
        playNoiseNode(ac, { filterType: 'bandpass', freq: 720, freqEnd: 1180, q: 1.6, dur: 0.09, gain: 0.032, time: now });
        playToneNode(ac, { type: 'sine', freq: baseFreq, dur: 0.14, gain: 0.048, time: now + 0.015 });
        playToneNode(ac, { type: 'triangle', freq: baseFreq * 1.5, dur: 0.08, gain: 0.018, time: now + 0.02 });
      } else if (kind === 'big') {
        const base = PENTATONIC[3];
        playNoiseNode(ac, { filterType: 'bandpass', freq: 980, freqEnd: 1560, q: 1.3, dur: 0.11, gain: 0.035, time: now });
        playToneNode(ac, { type: 'triangle', freq: base, dur: 0.28, gain: 0.068, time: now });
        playToneNode(ac, { type: 'sine', freq: base * 1.25, dur: 0.3, gain: 0.052, time: now + 0.03 });
        playToneNode(ac, { type: 'sine', freq: base * 2, dur: 0.22, gain: 0.026, time: now + 0.04 });
      } else if (kind === 'hold') {
        playToneNode(ac, { type: 'triangle', freq: 245, freqEnd: 210, dur: 0.11, gain: 0.04, time: now });
      } else if (kind === 'damage') {
        playToneNode(ac, { type: 'sawtooth', freq: 168, freqEnd: 74, dur: 0.16, gain: 0.058, time: now });
        playNoiseNode(ac, { filterType: 'highpass', freq: 1650, q: 1.0, dur: 0.12, gain: 0.045, time: now + 0.01 });
      } else if (kind === 'protect') {
        playToneNode(ac, { type: 'sine', freq: 220, dur: 0.48, gain: 0.072, time: now });
        playToneNode(ac, { type: 'triangle', freq: 330, dur: 0.42, gain: 0.038, time: now + 0.01 });
        playToneNode(ac, { type: 'sine', freq: 440, dur: 0.34, gain: 0.025, time: now + 0.02 });
      } else if (kind === 'explode') {
        playToneNode(ac, { type: 'sawtooth', freq: 112, freqEnd: 32, dur: 0.45, gain: 0.11, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 950, freqEnd: 140, q: 0.8, dur: 0.56, gain: 0.09, time: now });
      } else if (kind === 'node') {
        const notes = [PENTATONIC[2], PENTATONIC[4], PENTATONIC[5]];
        notes.forEach((f, i) => {
          playToneNode(ac, { type: 'sine', freq: f, dur: 0.26, gain: 0.055, time: now + i * 0.075 });
          playToneNode(ac, { type: 'triangle', freq: f * 2, dur: 0.16, gain: 0.018, time: now + i * 0.075 });
        });
      } else if (kind === 'collect') {
        playToneNode(ac, { type: 'sine', freq: 987.77, dur: 0.16, gain: 0.055, time: now });
        playToneNode(ac, { type: 'sine', freq: 1318.51, dur: 0.2, gain: 0.045, time: now + 0.06 });
      } else if (kind === 'sell') {
        const earned = (extra && Number(extra.earned)) || 0;
        const count = earned >= 800 ? 4 : earned >= 200 ? 3 : 2;
        const coinNotes = [1480, 1975.53, 2217.46, 2637.02];
        for (let i = 0; i < count; i++) {
          const t = now + i * 0.058;
          playToneNode(ac, { type: 'sine', freq: coinNotes[i % coinNotes.length], dur: 0.16, gain: 0.042, time: t });
          playToneNode(ac, { type: 'triangle', freq: coinNotes[i % coinNotes.length] * 1.5, dur: 0.09, gain: 0.015, time: t });
        }
      } else if (kind === 'relay') {
        const idx = Math.max(0, Math.min(PENTATONIC.length - 1, ((extra && Number(extra.index)) || 0) + 2));
        const f = PENTATONIC[idx];
        playToneNode(ac, { type: 'sine', freq: f, dur: 0.15, gain: 0.046, time: now });
        playToneNode(ac, { type: 'triangle', freq: f * 2, dur: 0.09, gain: 0.014, time: now });
      } else if (kind === 'charge') {
        const durSec = Math.max(0.08, Math.min(0.3, ((extra && Number(extra.durationMs)) || 140) / 1000));
        playNoiseNode(ac, { filterType: 'bandpass', freq: 340, freqEnd: 980, q: 1.4, dur: durSec, gain: 0.036, time: now });
        playToneNode(ac, { type: 'triangle', freq: 145, freqEnd: 235, dur: durSec, gain: 0.034, time: now });
      } else if (kind === 'milestone') {
        const chord = [PENTATONIC[2], PENTATONIC[4], PENTATONIC[5], PENTATONIC[7]];
        chord.forEach((f, i) => {
          playToneNode(ac, { type: 'sine', freq: f, dur: 0.34, gain: 0.05, time: now + i * 0.055 });
        });
      } else if (kind === 'stamp') {
        playToneNode(ac, { type: 'triangle', freq: 148, freqEnd: 62, dur: 0.14, gain: 0.085, time: now });
        playNoiseNode(ac, { filterType: 'lowpass', freq: 620, freqEnd: 220, q: 0.9, dur: 0.09, gain: 0.038, time: now });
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
      }, 320);
    } catch (_) {}
  }

  function scheduleCrackle() {
    if (crackleTimer) clearTimeout(crackleTimer);
    if (!ambActive || !soundEnabled || !ambNode || document.hidden) return;
    crackleTimer = setTimeout(() => {
      crackleTimer = 0;
      if (!ambActive || !soundEnabled || !ambNode || document.hidden) return;
      try {
        playNoiseNode(ambNode.ac, {
          filterType: 'highpass',
          freq: 2200 + Math.random() * 1400,
          freqEnd: 900,
          q: 1.2,
          dur: 0.032,
          gain: 0.014
        });
      } catch (_) {}
      scheduleCrackle();
    }, 900 + Math.random() * 1700);
  }

  function syncAmbience(opts) {
    const o = opts || {};
    ambActive = !!o.active;
    ambRisk = Number(o.riskExplode || 0);
    if (!visibilityBound && typeof document !== 'undefined') {
      visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopAmbience();
        else if (ambActive && soundEnabled && audioUnlocked) syncAmbience({ active: ambActive, riskExplode: ambRisk });
      });
    }
    if (!ambActive || !soundEnabled || !audioUnlocked || document.hidden || isReducedMotion()) {
      stopAmbience();
      return;
    }
    const ac = getAudioCtx();
    if (!ac) return;
    if (!ambNode) {
      try {
        const now = ac.currentTime;
        const master = ac.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(1, now + 0.35);
        master.connect(ac.destination);

        const noiseSrc = ac.createBufferSource();
        noiseSrc.buffer = getNoiseBuffer(ac);
        noiseSrc.loop = true;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(250, now);
        const bedGain = ac.createGain();
        bedGain.gain.setValueAtTime(0.024, now);
        noiseSrc.connect(lp);
        lp.connect(bedGain);
        bedGain.connect(master);
        noiseSrc.start(now);

        const humOsc = ac.createOscillator();
        humOsc.type = 'sine';
        humOsc.frequency.setValueAtTime(92, now);
        const humGain = ac.createGain();
        humGain.gain.setValueAtTime(0.0001, now);
        humOsc.connect(humGain);
        humGain.connect(master);
        humOsc.start(now);

        ambNode = { ac, master, noiseSrc, humOsc, humGain, lp };
        scheduleCrackle();
      } catch (_) {
        ambNode = null;
        return;
      }
    }
    if (ambNode) {
      try {
        const now = ambNode.ac.currentTime;
        const highRisk = ambRisk >= 0.3;
        const targetHum = highRisk ? Math.min(0.022, 0.009 + (ambRisk - 0.3) * 0.03) : 0.0001;
        ambNode.humGain.gain.setTargetAtTime(targetHum, now, 0.18);
        ambNode.lp.frequency.setTargetAtTime(highRisk ? 330 : 250, now, 0.18);
      } catch (_) {}
    }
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

  function tickFrame(now) {
    const dt = Math.min(0.05, Math.max(0.008, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    if (!ctx || !fxCanvas) {
      rafId = 0;
      return;
    }

    ctx.clearRect(0, 0, viewW, viewH);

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

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.age += dt;
      if (pt.age >= pt.life) {
        particles.splice(i, 1);
        continue;
      }
      const p = pt.age / pt.life;
      pt.vx *= Math.pow(pt.drag || 0.96, dt * 60);
      pt.vy = pt.vy * Math.pow(pt.drag || 0.96, dt * 60) + (pt.gravity || 0) * dt;
      pt.x += pt.vx * dt + Math.sin(pt.age * 9 + pt.seed) * (pt.wobble || 0) * dt;
      pt.y += pt.vy * dt;

      const alpha = (1 - p) * (pt.alpha != null ? pt.alpha : 0.95);
      const size = pt.size * (pt.grow ? 1 + p * pt.grow : 1 - p * 0.35);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(0.8, size), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (particles.length > 0 || rings.length > 0) {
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
        x: x + (Math.random() - 0.5) * (o.jitterX || 26),
        y: y + (Math.random() - 0.5) * (o.jitterY || 14),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: o.gravity != null ? o.gravity : -26,
        drag: o.drag || 0.95,
        wobble: o.wobble != null ? o.wobble : 18,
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
    const anchor = getFurnaceAnchor();
    const el = document.createElement('div');
    el.className = 'fs-fx-banner' + (variant ? ' is-' + variant : '');
    el.textContent = text;
    el.style.left = Math.max(120, Math.min(viewW - 120, anchor.x)) + 'px';
    el.style.top = Math.max(76, anchor.y - 76) + 'px';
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

  function pulseFireSurge() {
    if (isReducedMotion()) return;
    const fireEl = document.getElementById('fsLivingFire');
    if (!fireEl) return;
    fireEl.classList.remove('is-surge');
    void fireEl.offsetWidth;
    fireEl.classList.add('is-surge');
    scheduleCleanup(() => {
      fireEl.classList.remove('is-surge');
    }, 260);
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
      const startAt = performance.now();
      const dur = 260;
      function step(now) {
        if (!document.body.contains(powerEl)) return;
        const t = Math.min(1, (now - startAt) / dur);
        powerEl.textContent = String(Math.round(startVal + (endVal - startVal) * (1 - Math.pow(1 - t, 2))));
        if (t < 1) window.requestAnimationFrame(step);
        else {
          powerEl.textContent = String(endVal);
          powerEl.classList.remove('is-num-pop');
          void powerEl.offsetWidth;
          powerEl.classList.add('is-num-pop');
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
    if (isMobile) {
      baseLeft = stageRect ? Math.max(10, stageRect.left + 12) : 12;
      baseTop = stageRect ? Math.max(54, stageRect.top + 42) : 58;
    } else if (anchor && judgeRect) {
      baseLeft = Math.max(16, Math.min(judgeRect.left - 186, anchor.x + 56));
      baseTop = Math.max(62, anchor.y - 84);
    } else if (stageRect) {
      baseLeft = Math.max(16, stageRect.left + 20);
      baseTop = Math.max(60, stageRect.top + 56);
    }

    tray.style.left = baseLeft + 'px';
    tray.style.top = baseTop + 'px';

    while (tray.children.length >= 5) {
      tray.removeChild(tray.firstChild);
    }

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
        popJudgeNumbers({ powerChanged: true });
        scheduleCleanup(() => {
          badge.classList.add('is-leaving');
          scheduleCleanup(() => {
            if (badge.parentNode) badge.parentNode.removeChild(badge);
          }, 220);
        }, 1250);
      }, idx * 75);
    });
  }

  function playAnticipation(durationMs, onDone) {
    const ms = Number(durationMs || 140);
    const automated = typeof navigator !== 'undefined' && !!navigator.webdriver;
    if (isReducedMotion() || automated || ms <= 0) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    const fireEl = document.getElementById('fsLivingFire');
    const pillEl = document.getElementById('fsPillAnchor');
    if (fireEl) fireEl.classList.add('is-charge');
    if (pillEl) pillEl.classList.add('is-charging');
    playSfx('charge', { durationMs: ms });
    scheduleCleanup(() => {
      if (fireEl) fireEl.classList.remove('is-charge');
      if (pillEl) pillEl.classList.remove('is-charging');
      if (typeof onDone === 'function') onDone();
    }, ms);
  }

  function onRefine(payload) {
    if (!payload) return;
    if (!ensureLayer()) return;
    const anchor = getFurnaceAnchor(payload.anchorRect);
    const outcome = payload.outcome || 'success';
    const turnGain = Number(payload.turnGain || 0);
    const turn = Number(payload.turn || 1);

    pulseFireSurge();

    if (payload.protectedBy) {
      playSfx('protect');
      spawnRing(anchor.x, anchor.y, { r0: 18, r1: 112, life: 0.44, width: 4, color: '#58b79a' });
      spawnEmbers(anchor.x, anchor.y, 10, { colors: ['#9ee8cf', '#58b79a', '#e9fff7'], minSpeed: 40, maxSpeed: 120 });
      spawnFloatText(anchor.x, anchor.y - 38, '护丹', 'protect', 0);
    }

    if (outcome === 'big' || payload.isBig) {
      triggerHitFlash('big');
      triggerStageMotion('is-fx-shake-light', 220);
      spawnRing(anchor.x, anchor.y, { r0: 16, r1: 118, life: 0.38, width: 4, color: '#ffd977' });
      spawnEmbers(anchor.x, anchor.y, 20, { colors: ['#fff3bd', '#ffd15c', '#ff9b3d', '#ff6f2c'], minSpeed: 80, maxSpeed: 210 });
      spawnFloatText(anchor.x, anchor.y - 34, turnGain > 0 ? `大成 +${turnGain}转` : '大成', 'big', 0);
    } else if (outcome === 'success') {
      spawnRing(anchor.x, anchor.y, { r0: 12, r1: 72, life: 0.28, width: 2.5, color: '#f3b859' });
      spawnEmbers(anchor.x, anchor.y, 9, { minSpeed: 55, maxSpeed: 145 });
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

    if (payload.crossedNode) {
      playSfx('node');
      spawnRing(anchor.x, anchor.y, { r0: 20, r1: 148, life: 0.48, width: 4.5, color: '#ffe082' });
      const nodeTxt = payload.nodeGain > 0 ? `九转成元 +${payload.nodeGain}` : '九转成元';
      spawnBannerText(nodeTxt, 'gold');
    }

    if (payload.ritualJustFilled) {
      playSfx('node');
      spawnRing(anchor.x, anchor.y, { r0: 16, r1: 132, life: 0.45, width: 4, color: '#ffd066' });
      spawnBannerText('九钉蓄满 · 可燃真火', 'gold');
    }

    if (payload.reachedMilestone) {
      playSfx('milestone');
      spawnRing(anchor.x, anchor.y, { r0: 22, r1: 160, life: 0.52, width: 4.5, color: '#ffe48f' });
      spawnBannerText(payload.milestoneText || '丹成可售！', 'gold');
      const demandBtn = document.getElementById('btnOpenDemands');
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
    playSfx('sell', { earned });

    const fromEl = document.querySelector('.fs-cust-figure.is-selected') || document.getElementById('fsMain');
    const fromRect = p.fromRect || safeRect(fromEl);
    const coinValEl = document.querySelector('#fsTopbar [data-coin-value]');
    const coinTarget = (coinValEl && coinValEl.parentElement) || document.querySelector('#fsTopbar .fs-coin-pill') || document.getElementById('fsTopbar');
    const toRect = p.toRect || safeRect(coinTarget);

    const sx = fromRect ? fromRect.left + fromRect.width * 0.5 : viewW * 0.5;
    const sy = fromRect ? fromRect.top + fromRect.height * 0.45 : viewH * 0.5;
    if (earned > 0) {
      spawnFloatText(sx, sy - 20, `+${earned} 钱`, 'gold', 0);
    }

    const coinCount = earned >= 500 ? 6 : earned >= 150 ? 4 : 3;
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
    window.requestAnimationFrame(() => animateCoinNumber(earned));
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

  function setSoundEnabled(val) {
    soundEnabled = val !== false;
    if (!soundEnabled) stopAmbience();
    else if (ambActive && audioUnlocked) syncAmbience({ active: ambActive, riskExplode: ambRisk });
  }

  window.SpotJuice = {
    init: ensureLayer,
    setSoundEnabled,
    syncAmbience,
    playAnticipation,
    playSfx,
    onRefine,
    onBatchRefine,
    onCollect,
    onSell,
    onRentPaid
  };
})();
