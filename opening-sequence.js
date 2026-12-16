/* === opening-sequence.js === */
/* 方案 B：高全压境冷开场（游戏实景内 6 幕演出） */
(function (root) {
  'use strict';

  const SHOTS = [
    {
      act: '第一幕 · 冷晨空坊',
      scene: 'furnace-cold',
      speaker: '独白 · 新掌柜',
      imperial: false,
      hudFocus: ['coin', 'rent'],
      line: '刚盘下这间空荡小丹坊，满打满算，只剩一口旧炉和八十文铜钱。',
      sub: '炉肩还贴着前任留下的旧镇符，柜角压着三天后要结的铺租契书。',
      chips: [{ text: '本金 80 文' }, { text: '3 日后铺租 150 文', warn: true }]
    },
    {
      act: '第二幕 · 高全压境',
      scene: 'counter-enter',
      speaker: '司礼监内侍 · 高全',
      imperial: true,
      hudFocus: [],
      line: '清晨坊门一推，朱衣内官踏门而入，门外还立着佩刀侍卫。',
      sub: '“新接手的掌柜？正好，省得杂家白跑一趟。”',
      chips: []
    },
    {
      act: '第二幕 · 高全压境',
      scene: 'counter-stamp',
      speaker: '御前征丹册',
      imperial: true,
      stamp: true,
      hudFocus: [],
      line: '朱红袍袖一落，鲜红方印拍在名册上，小铺名号正式入了宫档。',
      sub: '签字落印，从此退无可退。',
      chips: [{ text: '征丹入册', warn: true }]
    },
    {
      act: '第二幕 · 高全压境',
      scene: 'counter-decree',
      speaker: '司礼监内侍 · 高全',
      imperial: true,
      hudFocus: ['rent'],
      line: '“二十一日后，陛下要见长生仙丹。按期交差，还是连人带铺充公，掌柜自己掂量。”',
      sub: '长生丹世上本就不存在，但皇帝的征丹诏令和期限都是真的。',
      chips: [{ text: '21 天献长生丹', warn: true }]
    },
    {
      act: '第三幕 · 算账点火',
      scene: 'counter-ledger',
      speaker: '独白 · 新掌柜',
      imperial: false,
      hudFocus: ['rent', 'coin'],
      line: '人走了，铺子更冷。二十一天后的仙丹还没影，三天后那一百五十文铺租先要命。',
      sub: '手头八十文连第一期铺租都不够，先活过前三天再说。',
      chips: [{ text: '现有 80 文' }, { text: '3 日租 150 文', warn: true }, { text: '21 天死限', warn: true }]
    },
    {
      act: '第三幕 · 算账点火',
      scene: 'furnace-lit',
      speaker: '独白 · 新掌柜',
      imperial: false,
      hudFocus: [],
      line: '先点火开炉。炼出第一枚丹卖给街坊，把活路一文一文挣出来。',
      sub: '灶下金橙旺火腾起，炉身已热。',
      chips: [{ text: '点火开炉' }]
    }
  ];

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderHtml() {
    const first = SHOTS[0];
    return `
      <div class="fs-opening-overlay is-inscene" id="fsOpeningOverlay" role="dialog" aria-label="新局开场实景演出">
        <div class="fs-op-stage" id="fsOpStage" data-shot="0" data-scene="${escHtml(first.scene)}">

          <!-- 上半屏实景舞台视窗：炉前幕透出真实炼丹炉，前堂幕叠放本体双层柜台与高全立绘 -->
          <div class="fs-op-viewport" id="fsOpViewport">

            <!-- 炉前实景贴件（第1、6幕：贴在真实铜炉上的旧镇符与冷暖氛围层） -->
            <div class="fs-op-furnace-fx" aria-hidden="true">
              <div class="fs-op-cold-veil"></div>
              <div class="fs-op-warm-glow"></div>
              <div class="fs-op-talisman" title="旧镇符">
                <span>旧</span><span>镇</span><span>符</span>
              </div>
            </div>

            <!-- 前堂实景舞台（第2~5幕：完全复用本体前堂双层柜台 + 真实高全立绘） -->
            <div class="fs-op-counter-scene" aria-hidden="true">
              <img class="fs-op-counter-bg" src="assets/scene-entry/warm-cinnabar/counter-desktop-open.webp" alt="" draggable="false" />
              <div class="fs-op-guards-tint"></div>
              <div class="fs-op-gao-wrap">
                <img class="fs-op-gao-img" src="assets/warm-cinnabar/gao-quan.webp" alt="司礼监内侍高全" draggable="false" />
              </div>
              <img class="fs-op-counter-fg" src="assets/scene-entry/warm-cinnabar/counter-desktop-front.webp" alt="" draggable="false" />
            </div>

            <!-- 第3幕：御前征丹册 + 朱红落印特写卡片 -->
            <div class="fs-op-prop-layer" aria-hidden="true">
              <div class="fs-op-register-card">
                <div class="fs-op-register-head">御前征丹名册</div>
                <div class="fs-op-register-body">
                  <div class="fs-op-register-row"><span>字号</span><strong>九转丹坊</strong></div>
                  <div class="fs-op-register-row"><span>限期</span><strong>二十一日</strong></div>
                  <div class="fs-op-register-row"><span>所征</span><strong>长生仙丹</strong></div>
                </div>
                <div class="fs-op-stamp-badge">御前<br/>征丹</div>
              </div>

              <!-- 第4幕：柜台前景小卷轴提示 -->
              <div class="fs-op-decree-pill">
                <span class="fs-op-decree-seal">敕</span>
                <span>二十一日后 · 验长生仙丹</span>
              </div>

              <!-- 第5幕：三件账签并置（对齐顶部真实 HUD） -->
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

            <!-- 舞台顶部轻量条：幕次 + 进度点 + 跳过 -->
            <div class="fs-op-top">
              <span class="fs-op-act" id="fsOpAct">${escHtml(first.act)}</span>
              <div class="fs-op-dots" id="fsOpDots" aria-hidden="true">
                ${SHOTS.map((_, i) => `<span class="fs-op-dot ${i === 0 ? 'is-now' : ''}"></span>`).join('')}
              </div>
              <button type="button" class="fs-op-skip" id="btnOpeningStart">跳过</button>
            </div>
          </div>

          <!-- 下半屏本体 Warm-Cinnabar 暖宣纸叙事栏（盖住底部药匣，不遮挡真实丹炉与高全） -->
          <div class="fs-op-bottom">
            <div class="fs-op-speaker" id="fsOpSpeaker">${escHtml(first.speaker)}</div>
            <div class="fs-op-line" id="fsOpLine">${escHtml(first.line)}</div>
            <div class="fs-op-sub" id="fsOpSub">${escHtml(first.sub)}</div>
            <div class="fs-op-footer">
              <div class="fs-op-facts" id="fsOpFacts"></div>
              <button type="button" class="fs-op-next" id="btnOpeningNext">继续</button>
            </div>
          </div>

        </div>
      </div>
    `;
  }

  function syncTopbarOffset(overlayEl) {
    const topbar = document.getElementById('fsTopbar');
    if (topbar && overlayEl) {
      const rect = topbar.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > 0 && rect.bottom < 140) {
        overlayEl.style.setProperty('--fs-op-top', `${Math.round(rect.bottom)}px`);
        return;
      }
    }
    overlayEl?.style.setProperty('--fs-op-top', '0px');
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

  function syncTalismanPosition(overlayEl) {
    if (!overlayEl) return;
    const opTalisman = overlayEl.querySelector('.fs-op-talisman');
    const stage = overlayEl.querySelector('#fsOpStage');
    const realTalisman = document.getElementById('fsOldTalisman');
    if (!opTalisman || !stage || !realTalisman) return;
    const stageRect = stage.getBoundingClientRect();
    const talRect = realTalisman.getBoundingClientRect();
    if (stageRect.width > 0 && talRect.width > 0) {
      opTalisman.style.left = `${Math.round(talRect.left - stageRect.left)}px`;
      opTalisman.style.top = `${Math.round(talRect.top - stageRect.top)}px`;
    }
  }

  function clearBodyFlags() {
    document.body.classList.remove('fs-opening-active', 'fs-opening-cold-furnace', 'fs-opening-lit-furnace');
    applyHudHighlight([]);
  }

  function mount(overlayEl, onFinish) {
    if (!overlayEl) return null;
    const stage = overlayEl.querySelector('#fsOpStage');
    const actEl = overlayEl.querySelector('#fsOpAct');
    const dotsEl = overlayEl.querySelector('#fsOpDots');
    const speakerEl = overlayEl.querySelector('#fsOpSpeaker');
    const lineEl = overlayEl.querySelector('#fsOpLine');
    const subEl = overlayEl.querySelector('#fsOpSub');
    const factsEl = overlayEl.querySelector('#fsOpFacts');
    const nextBtn = overlayEl.querySelector('#btnOpeningNext');
    const skipBtn = overlayEl.querySelector('#btnOpeningStart');

    let idx = 0;
    let done = false;

    document.body.classList.add('fs-opening-active');
    syncTopbarOffset(overlayEl);
    syncTalismanPosition(overlayEl);
    window.requestAnimationFrame(() => syncTalismanPosition(overlayEl));

    function onResize() {
      if (!overlayEl.isConnected) {
        window.removeEventListener('resize', onResize);
        return;
      }
      syncTopbarOffset(overlayEl);
      syncTalismanPosition(overlayEl);
    }

    function finish() {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      clearBodyFlags();
      if (typeof onFinish === 'function') onFinish();
    }

    function applyShot(nextIdx) {
      idx = Math.max(0, Math.min(SHOTS.length - 1, nextIdx));
      const shot = SHOTS[idx];
      const isLast = idx === SHOTS.length - 1;

      document.body.classList.toggle('fs-opening-cold-furnace', shot.scene === 'furnace-cold');
      document.body.classList.toggle('fs-opening-lit-furnace', shot.scene === 'furnace-lit');
      applyHudHighlight(shot.hudFocus);

      if (stage) {
        stage.dataset.shot = String(idx);
        stage.dataset.scene = shot.scene;
        stage.classList.remove('is-stamp-shake');
        if (shot.stamp) {
          void stage.offsetWidth;
          stage.classList.add('is-stamp-shake');
        }
      }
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
          d.classList.toggle('is-done', i < idx);
          d.classList.toggle('is-now', i === idx);
        });
      }
      if (nextBtn) nextBtn.textContent = isLast ? '点火开炉' : '继续';
      if (skipBtn) {
        skipBtn.textContent = isLast ? '开炉营业' : '跳过';
        skipBtn.classList.toggle('is-final', isLast);
      }
    }

    function advance() {
      if (idx >= SHOTS.length - 1) {
        finish();
      } else {
        applyShot(idx + 1);
      }
    }

    function onKeyDown(e) {
      if (!overlayEl.isConnected) {
        document.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('resize', onResize);
        clearBodyFlags();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        advance();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish();
      }
    }

    skipBtn?.addEventListener('click', e => {
      e.stopPropagation();
      finish();
    });
    nextBtn?.addEventListener('click', e => {
      e.stopPropagation();
      advance();
    });
    stage?.addEventListener('click', () => advance());
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    applyShot(0);
    return { finish, advance };
  }

  const api = { SHOTS, renderHtml, mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OpeningSequence = api;
})(typeof window !== 'undefined' ? window : globalThis);
