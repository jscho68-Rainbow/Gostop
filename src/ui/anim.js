import { getCard } from '../cards.js';
import { cardBackSvg, cardSvg } from './art.js';

export const NORMAL_TURN_MAX_MS = 1000;
export const SPECIAL_TURN_MAX_MS = 1800;
export const DEAL_MAX_MS = 1000;

export const CALLOUT_STYLES = Object.freeze({
  ppuk: { label: '뻑!', colorClass: 'callout-banner--ppuk' },
  jjok: { label: '쪽!', colorClass: 'callout-banner--jjok' },
  tdadak: { label: '따닥!', colorClass: 'callout-banner--tdadak' },
  ssaksseuri: { label: '싹쓸이!', colorClass: 'callout-banner--ssaksseuri' },
  shake: { label: '흔들기!', colorClass: 'callout-banner--shake' },
  bomb: { label: '폭탄!', colorClass: 'callout-banner--bomb' },
  go: { label: '고!', colorClass: 'callout-banner--go' },
  stop: { label: '스톱!', colorClass: 'callout-banner--stop' },
  pibak: { label: '피박!', colorClass: 'callout-banner--pibak' },
  gwangbak: { label: '광박!', colorClass: 'callout-banner--gwangbak' },
  chongtong: { label: '총통!', colorClass: 'callout-banner--stop' },
});

const SPECIAL_EVENT_TYPES = new Set([
  'shake',
  'bomb',
  'ppuk',
  'jjok',
  'tdadak',
  'ssaksseuri',
  'stealPi',
  'playBonus',
  'flipBonus',
  'go',
  'stop',
  'gameEnded',
]);

function getCardCaptureGroup(cardId) {
  try {
    const card = getCard(cardId);
    if (card.type === 'gwang') return 'gwang';
    if (card.type === 'yeol') return 'yeol';
    if (card.type === 'tti') return 'tti';
    return 'pi';
  } catch {
    return 'pi';
  }
}

function getCardMonthSafe(cardId) {
  try {
    return getCard(cardId).month;
  } catch {
    return null;
  }
}

function scaleStepsToCap(steps, capMs) {
  let total = steps.reduce((sum, s) => sum + s.durationMs, 0);
  if (total <= capMs || total === 0) {
    return total;
  }

  const ratio = capMs / total;
  for (const step of steps) {
    if (step.durationMs > 0) {
      step.durationMs = Math.max(20, Math.floor(step.durationMs * ratio));
    }
  }

  total = steps.reduce((sum, s) => sum + s.durationMs, 0);
  while (total > capMs) {
    let maxIdx = 0;
    for (let i = 1; i < steps.length; i += 1) {
      if (steps[i].durationMs > steps[maxIdx].durationMs) {
        maxIdx = i;
      }
    }
    const excess = total - capMs;
    const drop = Math.min(excess, Math.max(1, steps[maxIdx].durationMs - 1));
    if (drop <= 0) break;
    steps[maxIdx].durationMs -= drop;
    total -= drop;
  }

  return total;
}

/**
 * Pure function: converts engine `events` into an ordered list of visual/audio steps.
 * Guarantees order:
 *   hand play / shake / bomb -> deck flip(s) -> table place / capture / special -> pi steal -> go/stop/bak -> scoreUpdate
 * Guarantees total duration:
 *   <= 1000ms for normal turns, <= 1800ms for special turns.
 * When `reducedMotion` is true, omits card movement/flip steps and screen shake.
 */
export function buildAnimationPlan(events, { reducedMotion = false } = {}) {
  const list = Array.isArray(events) ? events : [];
  if (list.length === 0) {
    return {
      steps: [],
      totalDurationMs: 0,
      isSpecial: false,
      reducedMotion: Boolean(reducedMotion),
    };
  }

  let isSpecial = false;
  for (const ev of list) {
    if (ev && SPECIAL_EVENT_TYPES.has(ev.type)) {
      isSpecial = true;
      break;
    }
  }

  const handPhase = [];
  const flipPhase = [];
  const resolvePhase = [];
  const stealPhase = [];
  const endPhase = [];

  for (const ev of list) {
    if (!ev || typeof ev.type !== 'string') continue;

    switch (ev.type) {
      case 'shake':
        handPhase.push({
          type: 'callout',
          kind: 'shake',
          player: ev.player,
          text: `${ev.month}월 흔들기!`,
          sound: 'shake',
          screenShake: false,
          durationMs: reducedMotion ? 220 : 250,
        });
        break;

      case 'playCard':
        if (!reducedMotion) {
          handPhase.push({
            type: 'playCard',
            player: ev.player,
            cardId: ev.cardId,
            month: getCardMonthSafe(ev.cardId),
            sound: 'playCard',
            durationMs: 210,
          });
        }
        break;

      case 'playBonus':
        if (!reducedMotion) {
          handPhase.push({
            type: 'playBonus',
            player: ev.player,
            cardId: ev.cardId,
            drawnCard: ev.drawnCard ?? null,
            sound: 'playCard',
            durationMs: 230,
          });
        }
        break;

      case 'bomb':
        if (reducedMotion) {
          handPhase.push({
            type: 'callout',
            kind: 'bomb',
            player: ev.player,
            text: `${ev.month}월 폭탄!`,
            sound: 'bomb',
            screenShake: false,
            durationMs: 240,
          });
        } else {
          handPhase.push({
            type: 'bomb',
            kind: 'bomb',
            player: ev.player,
            month: ev.month,
            cards: Array.isArray(ev.cards) ? ev.cards.slice() : [],
            text: `${ev.month}월 폭탄!`,
            sound: 'bomb',
            screenShake: true,
            durationMs: 320,
          });
        }
        break;

      case 'flipBonus':
        if (!reducedMotion) {
          flipPhase.push({
            type: 'flipBonus',
            player: ev.player,
            cardId: ev.cardId,
            sound: 'flip',
            durationMs: 180,
          });
        }
        break;

      case 'flipCard':
        if (!reducedMotion) {
          flipPhase.push({
            type: 'flipCard',
            player: ev.player,
            cardId: ev.cardId,
            month: getCardMonthSafe(ev.cardId),
            sound: 'flip',
            durationMs: 240,
          });
        }
        break;

      case 'place':
        if (!reducedMotion) {
          resolvePhase.push({
            type: 'place',
            player: ev.player,
            month: ev.month,
            cardId: ev.cardId,
            sound: null,
            durationMs: 55,
          });
        }
        break;

      case 'capture':
        if (!reducedMotion) {
          const allCaptured = [
            ...(Array.isArray(ev.cards) ? ev.cards : []),
            ...(Array.isArray(ev.bonusCards) ? ev.bonusCards : []),
          ];
          resolvePhase.push({
            type: 'capture',
            player: ev.player,
            month: ev.month,
            cards: allCaptured,
            sound: 'capture',
            durationMs: 220,
          });
        }
        break;

      case 'jjok':
        resolvePhase.push({
          type: 'callout',
          kind: 'jjok',
          player: ev.player,
          text: '쪽!',
          sound: 'jjok',
          screenShake: false,
          durationMs: reducedMotion ? 220 : 210,
        });
        if (!reducedMotion) {
          resolvePhase.push({
            type: 'capture',
            player: ev.player,
            month: ev.month,
            cards: Array.isArray(ev.cards) ? ev.cards.slice() : [],
            sound: 'capture',
            durationMs: 210,
          });
        }
        break;

      case 'tdadak':
        resolvePhase.push({
          type: 'callout',
          kind: 'tdadak',
          player: ev.player,
          text: '따닥!',
          sound: 'tdadak',
          screenShake: false,
          durationMs: reducedMotion ? 220 : 220,
        });
        if (!reducedMotion) {
          resolvePhase.push({
            type: 'capture',
            player: ev.player,
            month: ev.month,
            cards: Array.isArray(ev.cards) ? ev.cards.slice() : [],
            sound: 'capture',
            durationMs: 210,
          });
        }
        break;

      case 'ppuk':
        resolvePhase.push({
          type: 'callout',
          kind: 'ppuk',
          player: ev.player,
          text: ev.ppukCount >= 3 ? '3뻑!' : '뻑!',
          sound: 'ppuk',
          screenShake: false,
          durationMs: reducedMotion ? 260 : 320,
        });
        break;

      case 'ssaksseuri':
        resolvePhase.push({
          type: 'callout',
          kind: 'ssaksseuri',
          player: ev.player,
          text: '싹쓸이!',
          sound: 'ssaksseuri',
          screenShake: false,
          durationMs: reducedMotion ? 240 : 280,
        });
        break;

      case 'stealPi':
        if (!reducedMotion) {
          stealPhase.push({
            type: 'stealPi',
            from: ev.from,
            to: ev.to,
            reason: ev.reason,
            cards: Array.isArray(ev.cards) ? ev.cards.slice() : [],
            sound: 'stealPi',
            durationMs: 240,
          });
        }
        break;

      case 'go':
        endPhase.push({
          type: 'callout',
          kind: 'go',
          player: ev.player,
          text: `${ev.goCount}고!`,
          sound: 'go',
          screenShake: false,
          durationMs: reducedMotion ? 240 : 320,
        });
        break;

      case 'stop':
        endPhase.push({
          type: 'callout',
          kind: 'stop',
          player: ev.player,
          text: '스톱!',
          sound: 'stop',
          screenShake: false,
          durationMs: reducedMotion ? 240 : 300,
        });
        break;

      case 'gameEnded': {
        const res = ev.result;
        if (res && res.reason === 'chongtong') {
          endPhase.push({
            type: 'callout',
            kind: 'chongtong',
            player: res.winner,
            text: '총통!',
            sound: 'stop',
            screenShake: false,
            durationMs: reducedMotion ? 240 : 300,
          });
        }
        if (res && Array.isArray(res.multipliers)) {
          const hasPibak = res.multipliers.some((m) => m.type === 'pibak');
          const hasGwangbak = res.multipliers.some((m) => m.type === 'gwangbak');
          if (hasPibak) {
            endPhase.push({
              type: 'callout',
              kind: 'pibak',
              player: res.winner,
              text: '피박!',
              sound: 'bak',
              screenShake: false,
              durationMs: reducedMotion ? 220 : 260,
            });
          }
          if (hasGwangbak) {
            endPhase.push({
              type: 'callout',
              kind: 'gwangbak',
              player: res.winner,
              text: '광박!',
              sound: 'bak',
              screenShake: false,
              durationMs: reducedMotion ? 220 : 260,
            });
          }
        }
        break;
      }

      default:
        break;
    }
  }

  const steps = [
    ...handPhase,
    ...flipPhase,
    ...resolvePhase,
    ...stealPhase,
    ...endPhase,
  ];

  // For reducedMotion, attach a subtle primary sound cue on scoreUpdate if no callout played a sound
  let reducedSound = null;
  if (reducedMotion && steps.length === 0) {
    if (list.some((e) => e.type === 'stealPi')) reducedSound = 'stealPi';
    else if (list.some((e) => e.type === 'capture')) reducedSound = 'capture';
    else if (list.some((e) => e.type === 'playCard' || e.type === 'playBonus')) reducedSound = 'playCard';
    else if (list.some((e) => e.type === 'flipCard')) reducedSound = 'flip';
  }

  steps.push({
    type: 'scoreUpdate',
    sound: reducedSound,
    durationMs: reducedMotion ? 0 : 70,
  });

  const capMs = isSpecial ? SPECIAL_TURN_MAX_MS : NORMAL_TURN_MAX_MS;
  const totalDurationMs = scaleStepsToCap(steps, capMs);

  return {
    steps,
    totalDurationMs,
    isSpecial,
    reducedMotion: Boolean(reducedMotion),
  };
}

/**
 * Pure function: builds the short dealing animation plan (<= 1000ms).
 * Omitted when reducedMotion is true.
 */
export function buildDealPlan({ reducedMotion = false } = {}) {
  if (reducedMotion) {
    return {
      steps: [],
      totalDurationMs: 0,
      reducedMotion: true,
    };
  }

  const steps = [
    { type: 'dealBurst', target: 'myHand', count: 5, sound: 'deal', durationMs: 110 },
    { type: 'dealBurst', target: 'oppHand', count: 5, sound: 'deal', durationMs: 110 },
    { type: 'dealBurst', target: 'table', count: 4, sound: 'deal', durationMs: 110 },
    { type: 'dealBurst', target: 'myHand', count: 5, sound: 'deal', durationMs: 110 },
    { type: 'dealBurst', target: 'oppHand', count: 5, sound: 'deal', durationMs: 110 },
    { type: 'dealBurst', target: 'table', count: 4, sound: 'deal', durationMs: 110 },
  ];

  const totalDurationMs = scaleStepsToCap(steps, DEAL_MAX_MS);
  return {
    steps,
    totalDurationMs,
    reducedMotion: false,
  };
}

/**
 * DOM Animation Runner.
 * - Uses setTimeout + watchdog so hidden tabs or missing Web Animations never hang gameplay.
 * - cancel() immediately removes all floating cards, callouts, shake classes, and timers.
 */
export function createAnimator({ appEl, fxLayerEl, calloutLayerEl, sound }) {
  let runSeq = 0;
  let activeTimers = new Set();
  let activeAnimations = new Set();
  let activeResolve = null;

  function isReducedMotion() {
    try {
      return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch {
      return false;
    }
  }

  function isTabHidden() {
    try {
      return typeof document !== 'undefined' && document.hidden === true;
    } catch {
      return false;
    }
  }

  function addTimer(fn, ms) {
    const id = setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, Math.max(0, ms));
    activeTimers.add(id);
    return id;
  }

  function clearDomEffects() {
    if (fxLayerEl) fxLayerEl.innerHTML = '';
    if (calloutLayerEl) calloutLayerEl.innerHTML = '';
    if (appEl) {
      appEl.classList.remove('is-shaking');
      const hiddenEls = appEl.querySelectorAll('.is-anim-hidden');
      for (const el of hiddenEls) {
        el.classList.remove('is-anim-hidden');
      }
    }
  }

  function cancel() {
    runSeq += 1;
    for (const id of activeTimers) {
      clearTimeout(id);
    }
    activeTimers.clear();

    for (const anim of activeAnimations) {
      try {
        anim.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    activeAnimations.clear();
    clearDomEffects();

    if (activeResolve) {
      const resolve = activeResolve;
      activeResolve = null;
      resolve({ cancelled: true });
    }
  }

  function relRect(el, rootRect) {
    if (!el || !rootRect) return null;
    try {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return {
        x: r.left - rootRect.left,
        y: r.top - rootRect.top,
        w: r.width,
        h: r.height,
        cx: r.left - rootRect.left + r.width / 2,
        cy: r.top - rootRect.top + r.height / 2,
      };
    } catch {
      return null;
    }
  }

  function capturePositions() {
    if (!appEl) return null;
    let rootRect;
    try {
      rootRect = appEl.getBoundingClientRect();
    } catch {
      return null;
    }

    const pos = {
      root: { w: rootRect.width, h: rootRect.height },
      myHandCards: new Map(),
      myHandCenter: relRect(appEl.querySelector('#my-hand'), rootRect),
      oppHand:
        relRect(appEl.querySelector('.opp-hand-pill'), rootRect) ||
        relRect(appEl.querySelector('#opp-info'), rootRect),
      deck:
        relRect(appEl.querySelector('#table-deck .deck-stack'), rootRect) ||
        relRect(appEl.querySelector('#table-deck'), rootRect),
      tableCenter: relRect(appEl.querySelector('.table-mat'), rootRect),
      tablePiles: new Map(),
      captured: {
        0: {},
        1: {},
      },
    };

    for (const btn of appEl.querySelectorAll('#my-hand [data-card-id]')) {
      const r = relRect(btn, rootRect);
      if (r) pos.myHandCards.set(btn.dataset.cardId, r);
    }

    for (const pileEl of appEl.querySelectorAll('#table-zone [data-pile-month]')) {
      const m = Number(pileEl.dataset.pileMonth);
      const r = relRect(pileEl, rootRect);
      if (r && Number.isInteger(m)) pos.tablePiles.set(m, r);
    }

    for (const group of ['gwang', 'yeol', 'tti', 'pi']) {
      pos.captured[0][group] =
        relRect(appEl.querySelector(`#my-captured [data-cap-group="${group}"]`), rootRect) ||
        relRect(appEl.querySelector('#my-captured'), rootRect);
      pos.captured[1][group] =
        relRect(appEl.querySelector(`#opp-captured [data-cap-group="${group}"]`), rootRect) ||
        relRect(appEl.querySelector('#opp-captured'), rootRect);
    }

    return pos;
  }

  function safeAnimate(el, keyframes, options) {
    if (!el || typeof el.animate !== 'function') return null;
    try {
      const anim = el.animate(keyframes, options);
      activeAnimations.add(anim);
      const cleanup = () => activeAnimations.delete(anim);
      if (anim.finished && typeof anim.finished.then === 'function') {
        anim.finished.then(cleanup, cleanup);
      }
      return anim;
    } catch {
      return null;
    }
  }

  function getFallbackRect(positions) {
    const w = positions?.root?.w || 360;
    const h = positions?.root?.h || 640;
    return { x: w / 2 - 22, y: h / 2 - 34, w: 44, h: 68, cx: w / 2, cy: h / 2 };
  }

  function getTableTargetRect(positions, month, offsetIdx = 0) {
    const pileRect = month !== null ? positions?.tablePiles?.get(month) : null;
    if (pileRect) {
      return {
        cx: pileRect.cx + offsetIdx * 6,
        cy: pileRect.cy,
        w: Math.min(48, Math.max(36, pileRect.w)),
        h: Math.min(74, Math.max(56, pileRect.h)),
      };
    }
    const mat = positions?.tableCenter || getFallbackRect(positions);
    const angle = ((month || 1) * 47 + offsetIdx * 30) * (Math.PI / 180);
    const rx = Math.min(82, (mat.w || 260) * 0.28);
    const ry = Math.min(54, (mat.h || 200) * 0.24);
    return {
      cx: mat.cx + Math.cos(angle) * rx,
      cy: mat.cy + Math.sin(angle) * ry,
      w: 42,
      h: 65,
    };
  }

  function spawnFlyingCard({ svgHtml, from, to, durationMs, delayMs = 0, cardW = 44, cardH = 68, stay = false }) {
    if (!fxLayerEl || !from || !to) return null;
    const el = document.createElement('div');
    el.className = 'fx-card';
    el.style.width = `${cardW}px`;
    el.style.height = `${cardH}px`;
    el.style.left = `${from.cx - cardW / 2}px`;
    el.style.top = `${from.cy - cardH / 2}px`;
    el.innerHTML = svgHtml;
    fxLayerEl.appendChild(el);

    const dx = to.cx - from.cx;
    const dy = to.cy - from.cy;

    safeAnimate(
      el,
      [
        { transform: 'translate3d(0px, 0px, 0) scale(0.92)', opacity: 0.96 },
        { transform: `translate3d(${dx * 0.5}px, ${dy * 0.5 - 10}px, 0) scale(1.08)`, opacity: 1, offset: 0.55 },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1)`, opacity: 1 },
      ],
      {
        duration: Math.max(40, durationMs),
        delay: delayMs,
        easing: 'cubic-bezier(0.22, 0.85, 0.3, 1)',
        fill: 'forwards',
      },
    );

    if (!stay) {
      addTimer(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, durationMs + delayMs + 40);
    }
    return el;
  }

  function spawnFlipCard({ cardId, from, to, durationMs, stay = false }) {
    if (!fxLayerEl || !from || !to) return null;
    const cardW = 44;
    const cardH = 68;

    const wrap = document.createElement('div');
    wrap.className = 'fx-flip-wrap';
    wrap.style.width = `${cardW}px`;
    wrap.style.height = `${cardH}px`;
    wrap.style.left = `${from.cx - cardW / 2}px`;
    wrap.style.top = `${from.cy - cardH / 2}px`;

    const inner = document.createElement('div');
    inner.className = 'fx-flip-inner';
    inner.innerHTML =
      `<div class="fx-flip-face fx-flip-face--back">${cardBackSvg()}</div>` +
      `<div class="fx-flip-face fx-flip-face--front">${cardSvg(cardId)}</div>`;

    wrap.appendChild(inner);
    fxLayerEl.appendChild(wrap);

    const dx = to.cx - from.cx;
    const dy = to.cy - from.cy;

    safeAnimate(
      wrap,
      [
        { transform: 'translate3d(0px, 0px, 0) scale(1)' },
        { transform: `translate3d(${dx * 0.45}px, ${dy * 0.45 - 14}px, 0) scale(1.16)`, offset: 0.5 },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1)` },
      ],
      {
        duration: Math.max(50, durationMs),
        easing: 'cubic-bezier(0.22, 0.8, 0.32, 1)',
        fill: 'forwards',
      },
    );

    safeAnimate(
      inner,
      [
        { transform: 'rotateY(0deg)' },
        { transform: 'rotateY(180deg)' },
      ],
      {
        duration: Math.max(50, Math.floor(durationMs * 0.82)),
        easing: 'ease-in-out',
        fill: 'forwards',
      },
    );

    if (!stay) {
      addTimer(() => {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }, durationMs + 45);
    }
    return wrap;
  }

  function showCallout(kind, text, durationMs) {
    if (!calloutLayerEl) return;
    const style = CALLOUT_STYLES[kind] || CALLOUT_STYLES.stop;
    const banner = document.createElement('div');
    banner.className = `callout-banner ${style.colorClass}`;
    banner.textContent = text || style.label;
    calloutLayerEl.innerHTML = '';
    calloutLayerEl.appendChild(banner);

    const visibleMs = Math.max(durationMs, 360);
    addTimer(() => {
      if (banner.parentNode) banner.parentNode.removeChild(banner);
    }, visibleMs + 120);
  }

  function triggerScreenShake(durationMs) {
    if (!appEl) return;
    appEl.classList.remove('is-shaking');
    // Force reflow safely so repeated shakes re-trigger
    void appEl.offsetWidth;
    appEl.classList.add('is-shaking');
    addTimer(() => {
      appEl.classList.remove('is-shaking');
    }, Math.min(340, Math.max(180, durationMs)));
  }

  function hideHandCardInDom(cardId) {
    if (!appEl || !cardId) return;
    const el = appEl.querySelector(`#my-hand [data-card-id="${cardId}"]`);
    if (el) el.classList.add('is-anim-hidden');
  }

  function hideTablePileInDom(month) {
    if (!appEl || month === null || month === undefined) return;
    const el = appEl.querySelector(`#table-zone [data-pile-month="${month}"]`);
    if (el) el.classList.add('is-anim-hidden');
  }

  function executeStepVisual(step, positions, landedByMonth) {
    if (step.sound && sound) {
      sound.play(step.sound);
    }

    if (isTabHidden()) {
      return;
    }

    const fallback = getFallbackRect(positions);

    switch (step.type) {
      case 'callout':
        showCallout(step.kind, step.text, step.durationMs);
        if (step.screenShake) {
          triggerScreenShake(step.durationMs);
        }
        break;

      case 'playCard': {
        const from =
          step.player === 0
            ? positions?.myHandCards?.get(step.cardId) || positions?.myHandCenter || fallback
            : positions?.oppHand || fallback;
        const to = getTableTargetRect(positions, step.month, 0);
        if (step.player === 0) hideHandCardInDom(step.cardId);
        const el = spawnFlyingCard({
          svgHtml: cardSvg(step.cardId),
          from,
          to,
          durationMs: step.durationMs,
          stay: true,
        });
        if (el && step.month !== null) {
          const list = landedByMonth.get(step.month) || [];
          list.push(el);
          landedByMonth.set(step.month, list);
        }
        break;
      }

      case 'playBonus': {
        const from =
          step.player === 0
            ? positions?.myHandCards?.get(step.cardId) || positions?.myHandCenter || fallback
            : positions?.oppHand || fallback;
        const capTo = positions?.captured?.[step.player]?.pi || fallback;
        if (step.player === 0) hideHandCardInDom(step.cardId);
        spawnFlyingCard({
          svgHtml: cardSvg(step.cardId),
          from,
          to: capTo,
          durationMs: step.durationMs,
          cardW: 38,
          cardH: 58,
        });
        if (step.drawnCard) {
          const deckFrom = positions?.deck || fallback;
          const handTo = step.player === 0 ? positions?.myHandCenter || fallback : positions?.oppHand || fallback;
          spawnFlyingCard({
            svgHtml: step.player === 0 ? cardSvg(step.drawnCard) : cardBackSvg(),
            from: deckFrom,
            to: handTo,
            durationMs: Math.max(80, step.durationMs - 30),
            delayMs: 30,
            cardW: 38,
            cardH: 58,
          });
        }
        break;
      }

      case 'bomb': {
        showCallout('bomb', step.text, step.durationMs);
        if (step.screenShake) {
          triggerScreenShake(step.durationMs);
        }
        const to = getTableTargetRect(positions, step.month, 0);
        step.cards.forEach((cardId, idx) => {
          const from =
            step.player === 0
              ? positions?.myHandCards?.get(cardId) || positions?.myHandCenter || fallback
              : positions?.oppHand || fallback;
          if (step.player === 0) hideHandCardInDom(cardId);
          const el = spawnFlyingCard({
            svgHtml: cardSvg(cardId),
            from,
            to: { ...to, cx: to.cx + (idx - 1) * 10 },
            durationMs: Math.max(80, step.durationMs - idx * 25),
            delayMs: idx * 25,
            stay: true,
          });
          if (el && step.month !== null) {
            const list = landedByMonth.get(step.month) || [];
            list.push(el);
            landedByMonth.set(step.month, list);
          }
        });
        break;
      }

      case 'flipBonus': {
        const from = positions?.deck || fallback;
        const to = positions?.captured?.[step.player]?.pi || fallback;
        spawnFlipCard({
          cardId: step.cardId,
          from,
          to,
          durationMs: step.durationMs,
          stay: false,
        });
        break;
      }

      case 'flipCard': {
        const from = positions?.deck || fallback;
        const to = getTableTargetRect(positions, step.month, 1);
        const el = spawnFlipCard({
          cardId: step.cardId,
          from,
          to,
          durationMs: step.durationMs,
          stay: true,
        });
        if (el && step.month !== null) {
          const list = landedByMonth.get(step.month) || [];
          list.push(el);
          landedByMonth.set(step.month, list);
        }
        break;
      }

      case 'capture': {
        // Remove landed preview cards for this month and hide original table pile
        const landed = landedByMonth.get(step.month);
        if (landed) {
          for (const el of landed) {
            if (el.parentNode) el.parentNode.removeChild(el);
          }
          landedByMonth.delete(step.month);
        }
        hideTablePileInDom(step.month);

        const from = getTableTargetRect(positions, step.month, 0);
        const cards = step.cards || [];
        cards.forEach((cardId, idx) => {
          const group = getCardCaptureGroup(cardId);
          const to = positions?.captured?.[step.player]?.[group] || fallback;
          spawnFlyingCard({
            svgHtml: cardSvg(cardId),
            from: { ...from, cx: from.cx + (idx - (cards.length - 1) / 2) * 8 },
            to,
            durationMs: Math.max(80, step.durationMs - idx * 15),
            delayMs: idx * 15,
            cardW: 34,
            cardH: 52,
          });
        });
        break;
      }

      case 'stealPi': {
        const from = positions?.captured?.[step.from]?.pi || fallback;
        const to = positions?.captured?.[step.to]?.pi || fallback;
        const cards = step.cards || [];
        cards.forEach((cardId, idx) => {
          spawnFlyingCard({
            svgHtml: cardSvg(cardId),
            from: { ...from, cx: from.cx + idx * 8 },
            to,
            durationMs: Math.max(90, step.durationMs - idx * 25),
            delayMs: idx * 25,
            cardW: 34,
            cardH: 52,
          });
        });
        break;
      }

      case 'dealBurst': {
        const from = positions?.deck || positions?.tableCenter || fallback;
        let to = positions?.tableCenter || fallback;
        if (step.target === 'myHand') to = positions?.myHandCenter || fallback;
        else if (step.target === 'oppHand') to = positions?.oppHand || fallback;

        const spread = step.target === 'oppHand' ? 4 : 24;
        const count = Math.min(3, step.count || 2);
        for (let i = 0; i < count; i += 1) {
          const offset = (i - (count - 1) / 2) * spread;
          spawnFlyingCard({
            svgHtml: cardBackSvg(),
            from,
            to: { ...to, cx: to.cx + offset },
            durationMs: Math.max(65, step.durationMs - i * 12),
            delayMs: i * 12,
            cardW: 34,
            cardH: 52,
          });
        }
        break;
      }

      default:
        break;
    }
  }

  function runSteps(steps, totalDurationMs, positions, onScoreUpdate) {
    cancel();
    const myRunId = runSeq;

    if (!steps || steps.length === 0) {
      if (typeof onScoreUpdate === 'function') onScoreUpdate();
      return Promise.resolve({ cancelled: false });
    }

    return new Promise((resolve) => {
      activeResolve = resolve;
      let finished = false;
      const landedByMonth = new Map();

      const finish = (cancelled) => {
        if (finished) return;
        finished = true;
        if (activeResolve === resolve) {
          activeResolve = null;
        }
        for (const id of activeTimers) {
          clearTimeout(id);
        }
        activeTimers.clear();
        activeAnimations.clear();
        clearDomEffects();
        resolve({ cancelled });
      };

      // Hard watchdog guarantees animation ALWAYS finishes even under unexpected errors
      addTimer(() => {
        if (runSeq !== myRunId) return;
        if (typeof onScoreUpdate === 'function') {
          try {
            onScoreUpdate();
          } catch {
            // Ignore
          }
        }
        finish(false);
      }, Math.max(200, totalDurationMs + 450));

      let idx = 0;
      const next = () => {
        if (finished || runSeq !== myRunId) return;
        if (idx >= steps.length) {
          finish(false);
          return;
        }

        const step = steps[idx];
        idx += 1;

        try {
          if (step.type === 'scoreUpdate') {
            clearDomEffects();
            if (step.sound && sound) sound.play(step.sound);
            if (typeof onScoreUpdate === 'function') {
              onScoreUpdate();
            }
          } else {
            executeStepVisual(step, positions, landedByMonth);
          }
        } catch {
          // Never stall on visual error
        }

        const delay = isTabHidden() ? Math.min(20, step.durationMs) : step.durationMs;
        if (delay <= 0) {
          next();
        } else {
          addTimer(next, delay);
        }
      };

      next();
    });
  }

  return {
    isReducedMotion,
    capturePositions,
    cancel,

    runPlan(plan, { positions, onScoreUpdate } = {}) {
      if (!plan || !Array.isArray(plan.steps)) {
        if (typeof onScoreUpdate === 'function') onScoreUpdate();
        return Promise.resolve({ cancelled: false });
      }
      return runSteps(plan.steps, plan.totalDurationMs, positions, onScoreUpdate);
    },

    runDeal({ positions } = {}) {
      const plan = buildDealPlan({ reducedMotion: isReducedMotion() });
      if (plan.steps.length === 0) {
        return Promise.resolve({ cancelled: false });
      }
      return runSteps(plan.steps, plan.totalDurationMs, positions, null);
    },
  };
}
