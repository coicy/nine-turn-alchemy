/* === opening-sequence.js === */
/* 路子 B：四拍轻互动冷开场（推门迎客 → 亲手落印 → 冷铺算账 → 亲手起火，零「继续」按钮） */
(function (root) {
  'use strict';

  const SHOTS = [
    {
      act: '第一拍 · 冷晨开张',
      scene: 'counter-morning',
      speaker: '独白 · 新掌柜',
      imperial: false,
      hudFocus: ['coin'],
      actionLabel: '推门迎客',
      line: '刚盘下这间空荡小丹坊，只剩一口旧炉和八十文铜钱。今日头一天开张——',
      sub: '炉肩贴着前任留下的旧镇符，柜角压着三天后要结的一百五十文铺租契书。',
      chips: [{ text: '本金 80 文' }, { text: '3 日后铺租 150 文', warn: true }]
    },
    {
      act: '第二拍 · 高全落印',
      scene: 'counter-stamp',
      speaker: '司礼监内侍 · 高全',
      imperial: true,
      stampAction: true,
      hudFocus: [],
      actionLabel: '落印画押',
      line: '“新掌柜？二十一日后，陛下要见长生仙丹——画押，还是现在封铺？”',
      sub: '推门进来的不是街坊，是朱衣内官。御前征丹名册已拍在柜台。',
      chips: [{ text: '21 天献长生丹', warn: true }]
    },
    {
      act: '第三拍 · 冷铺算账',
      scene: 'counter-ledger',
      speaker: '独白 · 新掌柜',
      imperial: false,
      hudFocus: ['coin', 'rent'],
      actionLabel: '回后堂开炉',
      line: '长生丹世上本就不存在，可二十一日的死限和三天后一百五十文铺租都是真的。',
      sub: '人走了，铺子更冷。手头八十文连首期铺租都不够，先活过前三天再说。',
      chips: [{ text: '现有 80 文' }, { text: '还差 70 文', warn: true }]
    },
    {
      act: '第四拍 · 亲手起火',
      scene: 'furnace-cold',
      speaker: '独白 · 新掌柜',
      imperial: false,
      igniteAction: true,
      hudFocus: [],
      actionLabel: '点灶口起火',
      line: '先点火开炉。炼出第一枚丹卖给街坊，把活路一文一文挣出来。',
      sub: '点一下灶口把炉火点着，炼丹时也可直接点丹炉催火。',
      chips: [{ text: '炉肩有旧镇符' }, { text: '点灶口起火' }]
    }
  ];

  // 模块级拍次状态，防止开场期间外层 render() 重置进度
  let activeIdx = 0;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function reset() {
    activeIdx = 0;
  }

  function renderHtml() {
    const idx = Math.max(0, Math.min(SHOTS.length - 1, activeIdx));
    const cur = SHOTS[idx];
    return `
      <div class="fs-opening-overlay is-inscene" id="fsOpeningOverlay" role="dialog" aria-label="新局开场实景演出">
        <div class="fs-op-stage" id="fsOpStage" data-shot="${idx}" data-scene="${escHtml(cur.scene)}">

          <!-- 上半屏实景舞台视窗：第4拍透出真实炼丹炉与真旧镇符，前3拍叠放本体双层柜台与高全立绘 -->
          <div class="fs-op-viewport" id="fsOpViewport">

            <!-- 炉前实景氛围与灶口点火热区（第4拍，直接透出真实 #fsOldTalisman） -->
            <div class="fs-op-furnace-fx">
              <div class="fs-op-cold-tint" aria-hidden="true"></div>
              <div class="fs-op-warm-glow" aria-hidden="true"></div>
              <button type="button" class="fs-op-firebox-btn" id="btnOpeningFirebox" aria-label="点灶口起火">
                <span class="fs-op-hotspot-ring" aria-hidden="true"></span>
                <span class="fs-op-hotspot-label">点灶口起火</span>
              </button>
            </div>

            <!-- 前堂实景舞台（第1~3拍：复用本体前堂双层柜台 + 真实高全立绘） -->
            <div class="fs-op-counter-scene" aria-hidden="true">
              <img class="fs-op-counter-bg" src="assets/scene-entry/warm-cinnabar/counter-desktop-open.webp" alt="" draggable="false" />
              <div class="fs-op-morning-tint"></div>
              <div class="fs-op-guards-tint"></div>
              <div class="fs-op-gao-wrap">
                <img class="fs-op-gao-img" src="assets/warm-cinnabar/gao-quan.webp" alt="司礼监内侍高全" draggable="false" />
              </div>
              <img class="fs-op-counter-fg" src="assets/scene-entry/warm-cinnabar/counter-desktop-front.webp" alt="" draggable="false" />
            </div>

            <!-- 舞台内互动道具层（第1拍推门热区 / 第2拍名册落印热区 / 第3拍三账签） -->
            <div class="fs-op-prop-layer">
              <!-- 第1拍：冷晨牌匾 + 推门迎客热区 -->
              <div class="fs-op-morning-prop">
                <div class="fs-op-plaque">九转丹坊</div>
                <button type="button" class="fs-op-door-btn" id="btnOpeningDoor" aria-label="推门迎客">
                  <span class="fs-op-hotspot-ring" aria-hidden="true"></span>
                  <span class="fs-op-hotspot-label">推门迎客</span>
                </button>
              </div>

              <!-- 第2拍：御前征丹名册 + 点击落印热区 -->
              <div class="fs-op-register-card" id="fsOpRegisterCard">
                <div class="fs-op-register-head">御前征丹名册</div>
                <div class="fs-op-register-body">
                  <div class="fs-op-register-row"><span>字号</span><strong>九转丹坊</strong></div>
                  <div class="fs-op-register-row"><span>限期</span><strong>二十一日</strong></div>
                  <div class="fs-op-register-row"><span>所征</span><strong>长生仙丹</strong></div>
                </div>
                <button type="button" class="fs-op-stamp-slot" id="btnOpeningStamp" aria-label="点击落印画押">
                  <span class="fs-op-stamp-prompt">点击落印</span>
                  <span class="fs-op-stamp-badge" aria-hidden="true">御前<br/>征丹</span>
                </button>
              </div>

              <!-- 第3拍：三件账签并置（对齐顶部真实 HUD） -->
              <div class="fs-op-ledger-trio">
                <div class="fs-op-ledger-item is-imperial">
                  <div class="fs-op-ledger-tag">御前征丹令</div>
                  <div class="fs-op-ledger-val">21 天</div>
                  <div class="fs-op-ledger-desc">献长生仙丹</div>
                </div>
                <div class="fs-op-ledger-item is-warn">
                  <div class="fs-op-ledger-tag">铺租契书</div>
                  <div class="fs-op-ledger-val">150 文</div>
                  <div class="fs-op-ledger-desc">三日后结账</div>
                </div>
                <div class="fs-op-ledger-item">
                  <div class="fs-op-ledger-tag">账头现钱</div>
                  <div class="fs-op-ledger-val">80 文</div>
                  <div class="fs-op-ledger-desc">还差 70 文</div>
                </div>
              </div>
            </div>

            <!-- 舞台顶部轻量条：拍次 + 进度点 + 跳过 -->
            <div class="fs-op-top">
              <span class="fs-op-act" id="fsOpAct">${escHtml(cur.act)}</span>
              <div class="fs-op-dots" id="fsOpDots" aria-hidden="true">
                ${SHOTS.map((_, i) => `<span class="fs-op-dot ${i < idx ? 'is-done' : i === idx ? 'is-now' : ''}"></span>`).join('')}
              </div>
              <button type="button" class="fs-op-skip" id="btnOpeningStart">跳过</button>
            </div>
          </div>

          <!-- 下半屏哑光宣纸叙事栏（移动端严丝合缝盖住药匣，桌面第4拍对齐左侧真炉居中） -->
          <div class="fs-op-bottom" id="fsOpBottom">
            <div class="fs-op-bottom-inner">
              <div class="fs-op-speaker ${cur.imperial ? 'is-imperial' : ''}" id="fsOpSpeaker">${escHtml(cur.speaker)}</div>
              <div class="fs-op-line" id="fsOpLine">${escHtml(cur.line)}</div>
              <div class="fs-op-sub" id="fsOpSub">${escHtml(cur.sub)}</div>
              <div class="fs-op-footer">
                <div class="fs-op-facts" id="fsOpFacts"></div>
                <button type="button" class="fs-op-next" id="btnOpeningNext">${escHtml(cur.actionLabel)}</button>
              </div>
            </div>
          </div>

        </div>
      </div>
    `;
  }

  function applyHudHighlight(focusList) {
    const set = new Set(focusList || []);
    document.querySelectorAll('#fsTopbar .fs-stat-chip.is-day-rent').forEach(el => {
      el.classList.toggle('fs-op-hud-pulse', set.has('rent'));
    });
    document.querySelectorAll('#fsTopbar .fs-stat-chip.is-coin').forEach(el => {
      el.classList.toggle('fs-op-hud-pulse', set.has('coin'));
    });
  }

  function syncStageLayout(overlayEl, isFurnaceBeat) {
    if (!overlayEl) return;
    const topbar = document.getElementById('fsTopbar');
    let topOffset = 0;
    if (topbar) {
      const tRect = topbar.getBoundingClientRect();
      if (tRect.height > 0 && tRect.bottom > 0 && tRect.bottom < 160) {
        topOffset = Math.round(tRect.bottom);
      }
    }
    overlayEl.style.setProperty('--fs-op-top', `${topOffset}px`);

    const sceneStage = document.getElementById('fsSceneStage');
    const stageRect = sceneStage ? sceneStage.getBoundingClientRect() : null;
    const isDesktop = window.innerWidth >= 720;

    overlayEl.classList.toggle('is-furnace-beat', !!isFurnaceBeat);
    document.body.classList.toggle('fs-opening-furnace-beat', !!isFurnaceBeat);

    if (isDesktop && isFurnaceBeat && stageRect && stageRect.width > 120) {
      overlayEl.style.left = `${Math.round(stageRect.left)}px`;
      overlayEl.style.width = `${Math.round(stageRect.width)}px`;
      overlayEl.style.right = 'auto';
      overlayEl.style.removeProperty('--fs-op-scene-h');
    } else {
      overlayEl.style.left = '0px';
      overlayEl.style.right = '0px';
      overlayEl.style.width = '';
      if (!isDesktop && stageRect && stageRect.height > 120) {
        // 移动端严格让视窗底边贴合真实 #fsSceneStage 底边，零露底、零啃炉
        const sceneH = Math.max(180, Math.round(stageRect.bottom - topOffset));
        overlayEl.style.setProperty('--fs-op-scene-h', `${sceneH}px`);
      } else {
        overlayEl.style.removeProperty('--fs-op-scene-h');
      }
    }

    // 同步第4拍灶口热区到真实 #fsFireAnchor
    const fireboxBtn = overlayEl.querySelector('#btnOpeningFirebox');
    const viewportEl = overlayEl.querySelector('#fsOpViewport');
    const fireAnchor = document.getElementById('fsFireAnchor');
    if (fireboxBtn && viewportEl) {
      const vpRect = viewportEl.getBoundingClientRect();
      const faRect = fireAnchor ? fireAnchor.getBoundingClientRect() : null;
      if (vpRect.width > 0 && vpRect.height > 0 && faRect && faRect.width > 0 && faRect.height > 0) {
        const cx = faRect.left + faRect.width / 2 - vpRect.left;
        const cy = faRect.top + faRect.height / 2 - vpRect.top;
        const clampedX = Math.max(72, Math.min(vpRect.width - 72, Math.round(cx)));
        const clampedY = Math.max(64, Math.min(vpRect.height - 34, Math.round(cy)));
        fireboxBtn.style.left = `${clampedX}px`;
        fireboxBtn.style.top = `${clampedY}px`;
      } else {
        fireboxBtn.style.left = '50%';
        fireboxBtn.style.top = '74%';
      }
    }
  }

  function clearBodyFlags() {
    document.body.classList.remove(
      'fs-opening-active',
      'fs-opening-cold-furnace',
      'fs-opening-lit-furnace',
      'fs-opening-furnace-beat'
    );
    applyHudHighlight([]);
  }

  function mount(overlayEl, onFinish, opts) {
    if (!overlayEl) return null;
    const playTone = opts && typeof opts.playTone === 'function' ? opts.playTone : () => {};
    const stage = overlayEl.querySelector('#fsOpStage');
    const actEl = overlayEl.querySelector('#fsOpAct');
    const dotsEl = overlayEl.querySelector('#fsOpDots');
    const speakerEl = overlayEl.querySelector('#fsOpSpeaker');
    const lineEl = overlayEl.querySelector('#fsOpLine');
    const subEl = overlayEl.querySelector('#fsOpSub');
    const factsEl = overlayEl.querySelector('#fsOpFacts');
    const nextBtn = overlayEl.querySelector('#btnOpeningNext');
    const skipBtn = overlayEl.querySelector('#btnOpeningStart');
    const doorBtn = overlayEl.querySelector('#btnOpeningDoor');
    const stampBtn = overlayEl.querySelector('#btnOpeningStamp');
    const registerCard = overlayEl.querySelector('#fsOpRegisterCard');
    const fireboxBtn = overlayEl.querySelector('#btnOpeningFirebox');

    let done = false;
    let transitioning = false;
    let transTimer = 0;

    document.body.classList.add('fs-opening-active');

    function isFurnaceScene(sceneName) {
      return sceneName === 'furnace-cold' || sceneName === 'furnace-lit';
    }

    function onResize() {
      if (!overlayEl.isConnected) {
        cleanupListeners();
        return;
      }
      const curScene = stage?.dataset.scene || SHOTS[activeIdx]?.scene || '';
      syncStageLayout(overlayEl, isFurnaceScene(curScene));
    }

    function cleanupListeners() {
      if (transTimer) {
        clearTimeout(transTimer);
        transTimer = 0;
      }
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    }

    function finish(isSkip) {
      if (done) return;
      done = true;
      transitioning = false;
      cleanupListeners();
      activeIdx = 0;
      clearBodyFlags();
      if (typeof onFinish === 'function') onFinish({ skipped: !!isSkip });
    }

    function setInteractiveDisabled(disabled) {
      if (nextBtn) nextBtn.disabled = disabled;
      if (stampBtn) stampBtn.disabled = disabled;
      if (fireboxBtn) fireboxBtn.disabled = disabled;
      if (doorBtn) doorBtn.disabled = disabled;
    }

    function applyShot(nextIdx) {
      activeIdx = Math.max(0, Math.min(SHOTS.length - 1, nextIdx));
      const shot = SHOTS[activeIdx];
      const isFurnace = isFurnaceScene(shot.scene);

      document.body.classList.toggle('fs-opening-cold-furnace', shot.scene === 'furnace-cold');
      document.body.classList.toggle('fs-opening-lit-furnace', shot.scene === 'furnace-lit');
      applyHudHighlight(shot.hudFocus);

      if (stage) {
        stage.dataset.shot = String(activeIdx);
        stage.dataset.scene = shot.scene;
        stage.classList.remove('is-stamp-shake');
      }
      registerCard?.classList.remove('is-stamped');
      setInteractiveDisabled(false);

      if (actEl) actEl.textContent = shot.act;
      if (speakerEl) {
        speakerEl.textContent = shot.speaker;
        speakerEl.classList.toggle('is-imperial', !!shot.imperial);
      }
      if (lineEl) lineEl.textContent = shot.line;
      if (subEl) subEl.textContent = shot.sub;
      if (factsEl) {
        factsEl.innerHTML = (shot.chips || [])
          .map(c => `<span class="fs-op-chip ${c.warn ? 'is-warn' : ''}">${escHtml(c.text)}</span>`)
          .join('');
      }
      if (dotsEl) {
        const dots = dotsEl.querySelectorAll('.fs-op-dot');
        dots.forEach((d, i) => {
          d.classList.toggle('is-done', i < activeIdx);
          d.classList.toggle('is-now', i === activeIdx);
        });
      }
      if (nextBtn) nextBtn.textContent = shot.actionLabel;
      if (skipBtn) {
        skipBtn.textContent = '跳过';
        skipBtn.classList.remove('is-final');
      }

      syncStageLayout(overlayEl, isFurnace);
      window.requestAnimationFrame(() => syncStageLayout(overlayEl, isFurnace));
    }

    function triggerStamp() {
      if (done || transitioning) return;
      transitioning = true;
      setInteractiveDisabled(true);
      registerCard?.classList.add('is-stamped');
      if (stage) {
        stage.classList.remove('is-stamp-shake');
        void stage.offsetWidth;
        stage.classList.add('is-stamp-shake');
      }
      if (nextBtn) nextBtn.textContent = '已落印';
      playTone('stamp');
      transTimer = setTimeout(() => {
        transTimer = 0;
        transitioning = false;
        if (!done) applyShot(2);
      }, 720);
    }

    function triggerIgnite() {
      if (done || transitioning) return;
      transitioning = true;
      setInteractiveDisabled(true);
      document.body.classList.remove('fs-opening-cold-furnace');
      document.body.classList.add('fs-opening-lit-furnace');
      if (stage) stage.dataset.scene = 'furnace-lit';
      if (nextBtn) nextBtn.textContent = '炉火已燃';
      playTone('ignite');
      transTimer = setTimeout(() => {
        transTimer = 0;
        transitioning = false;
        finish(false);
      }, 680);
    }

    function advance() {
      if (done || transitioning) return;
      const shot = SHOTS[activeIdx];
      if (!shot) {
        finish(false);
        return;
      }
      if (shot.scene === 'counter-morning') {
        playTone('door');
        applyShot(1);
      } else if (shot.stampAction) {
        triggerStamp();
      } else if (shot.igniteAction) {
        triggerIgnite();
      } else if (activeIdx >= SHOTS.length - 1) {
        finish(false);
      } else {
        playTone('ui_click');
        applyShot(activeIdx + 1);
      }
    }

    function onKeyDown(e) {
      if (!overlayEl.isConnected) {
        cleanupListeners();
        clearBodyFlags();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        advance();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(true);
      }
    }

    skipBtn?.addEventListener('click', e => {
      e.stopPropagation();
      finish(true);
    });
    nextBtn?.addEventListener('click', e => {
      e.stopPropagation();
      advance();
    });
    doorBtn?.addEventListener('click', e => {
      e.stopPropagation();
      advance();
    });
    stampBtn?.addEventListener('click', e => {
      e.stopPropagation();
      triggerStamp();
    });
    fireboxBtn?.addEventListener('click', e => {
      e.stopPropagation();
      triggerIgnite();
    });
    stage?.addEventListener('click', () => advance());
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    // 监听真炉背景图异步加载，确保热区与底边同步不漂移
    document.querySelectorAll('#fsSceneStage .fs-stage-bg').forEach(img => {
      if (!img.complete) img.addEventListener('load', onResize, { once: true });
    });

    applyShot(activeIdx);
    return { finish, advance, reset };
  }

  const api = { SHOTS, renderHtml, mount, reset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OpeningSequence = api;
})(typeof window !== 'undefined' ? window : globalThis);
