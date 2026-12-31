import { getCard } from '../cards.js';
import { evaluateCapturedScore, getBestBaseScore } from '../scoring.js';
import { cardBackSvg, cardSvg } from './art.js';

const LEVEL_NAMES = Object.freeze({
  1: '초보',
  2: '중수',
  3: '고수',
});

function formatNyang(amount) {
  return `${Number(amount).toLocaleString('ko-KR')}냥`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function describeCard(cardId) {
  const card = getCard(cardId);
  if (card.isBonus) {
    return card.piValue === 3 ? '보너스 쓰리피' : '보너스 쌍피';
  }
  if (card.type === 'gwang') {
    return card.isBiGwang ? `${card.month}월 비광` : `${card.month}월 광`;
  }
  if (card.type === 'yeol') {
    if (card.isGukjin) return '9월 국진';
    if (card.isGodori) return `${card.month}월 고도리`;
    return `${card.month}월 열끗`;
  }
  if (card.type === 'tti') {
    const label =
      card.ribbon === 'hong'
        ? '홍단'
        : card.ribbon === 'cheong'
          ? '청단'
          : card.ribbon === 'cho'
            ? '초단'
            : '비띠';
    return `${card.month}월 ${label}`;
  }
  return card.piValue === 2 ? `${card.month}월 쌍피` : `${card.month}월 피`;
}

function sortCardsByMonth(cardIds) {
  return cardIds.slice().sort((a, b) => {
    const ca = getCard(a);
    const cb = getCard(b);
    const ma = ca.month ?? 99;
    const mb = cb.month ?? 99;
    if (ma !== mb) return ma - mb;
    return a.localeCompare(b);
  });
}

function groupCaptured(capturedIds) {
  const gwang = [];
  const yeol = [];
  const tti = [];
  const pi = [];
  let piSum = 0;

  for (const id of capturedIds) {
    const card = getCard(id);
    if (card.type === 'gwang') gwang.push(id);
    else if (card.type === 'yeol') yeol.push(id);
    else if (card.type === 'tti') tti.push(id);
    else {
      pi.push(id);
      piSum += card.piValue;
    }
  }

  return {
    gwang: sortCardsByMonth(gwang),
    yeol: sortCardsByMonth(yeol),
    tti: sortCardsByMonth(tti),
    pi: sortCardsByMonth(pi),
    piSum,
  };
}

function renderCapturedZoneHtml(capturedIds) {
  const groups = groupCaptured(capturedIds);
  const defs = [
    { key: 'gwang', label: '광', count: groups.gwang.length, cards: groups.gwang },
    { key: 'yeol', label: '열끗', count: groups.yeol.length, cards: groups.yeol },
    { key: 'tti', label: '띠', count: groups.tti.length, cards: groups.tti },
    { key: 'pi', label: '피', count: groups.piSum, cards: groups.pi },
  ];

  // If any group needs 2 rows (> 5 cards), render that group in 2 clean stacked rows
  // so cards remain readable without horizontal overflow on 360px screens.
  return defs
    .map((group) => {
      const len = group.cards.length;
      const useTwoRows = len > 5;
      const row1Count = useTwoRows ? Math.ceil(len / 2) : len;
      const row2Count = useTwoRows ? len - row1Count : 0;

      const cardsHtml = group.cards
        .map((id, idx) => {
          const isSecondRow = useTwoRows && idx >= row1Count;
          const row = isSecondRow ? 1 : 0;
          const colIdx = isSecondRow ? idx - row1Count : idx;
          const rowLen = isSecondRow ? row2Count : row1Count;
          const denom = Math.max(1, rowLen - 1);
          return (
            `<div class="cap-card" data-card-id="${id}" style="--row:${row};--i:${colIdx};--denom:${denom}" title="${escapeHtml(describeCard(id))}">` +
            cardSvg(id) +
            `</div>`
          );
        })
        .join('');

      return (
        `<div class="cap-group" data-cap-group="${group.key}">` +
        `<div class="cap-header"><span class="cap-label">${group.label}</span><span class="cap-count">${group.count}</span></div>` +
        `<div class="cap-cards${useTwoRows ? ' cap-cards--two-row' : ''}">${cardsHtml}</div>` +
        `</div>`
      );
    })
    .join('');
}

function splitTablePiles(piles) {
  const n = piles.length;
  if (n === 0) {
    return { top: [], midLeft: [], midRight: [], bottom: [] };
  }
  if (n <= 4) {
    const topCount = Math.ceil(n / 2);
    return {
      top: piles.slice(0, topCount),
      midLeft: [],
      midRight: [],
      bottom: piles.slice(topCount),
    };
  }
  if (n <= 8) {
    const top = piles.slice(0, 3);
    const bottom = piles.slice(3, 6);
    const rest = piles.slice(6);
    return {
      top,
      midLeft: rest.slice(0, 1),
      midRight: rest.slice(1, 2),
      bottom,
    };
  }
  if (n <= 10) {
    return {
      top: piles.slice(0, 4),
      midLeft: piles.slice(8, 9),
      midRight: piles.slice(9, 10),
      bottom: piles.slice(4, 8),
    };
  }
  return {
    top: piles.slice(0, 4),
    midLeft: piles.slice(8, 10),
    midRight: piles.slice(10, 12),
    bottom: piles.slice(4, 8),
  };
}

function renderTablePileHtml(pile, highlightMonths) {
  const allCards = [...pile.cards, ...pile.bonusCards];
  const isTarget = highlightMonths.has(pile.month);
  const denom = Math.max(1, allCards.length - 1);
  const cardsHtml = allCards
    .map(
      (id, idx) =>
        `<div class="table-pile-card" data-card-id="${id}" style="--i:${idx}" title="${escapeHtml(describeCard(id))}">${cardSvg(id)}</div>`,
    )
    .join('');

  let badgeHtml = '';
  if (pile.ppukOwner !== null) {
    const who = pile.ppukOwner === 0 ? '내 뻑' : '상대 뻑';
    badgeHtml = `<span class="table-pile-badge">${who}</span>`;
  }

  return (
    `<div class="table-pile${isTarget ? ' is-match-target' : ''}" data-pile-month="${pile.month}" style="--pile-size:${allCards.length};--pile-denom:${denom}">` +
    cardsHtml +
    badgeHtml +
    `</div>`
  );
}

function formatMultiplierChip(mult) {
  switch (mult.type) {
    case 'go':
      return `${mult.count}고 ×${mult.factor}`;
    case 'pibak':
      return `피박 ×${mult.factor}`;
    case 'gwangbak':
      return `광박 ×${mult.factor}`;
    case 'meongbak':
      return `멍박 ×${mult.factor}`;
    case 'gobak':
      return `고박 ×${mult.factor}`;
    case 'shake':
      return `흔들기 ×${mult.factor}`;
    case 'bomb':
      return `폭탄 ×${mult.factor}`;
    case 'stake':
      return `나가리 배수 ×${mult.factor}`;
    default:
      return `${mult.type} ×${mult.factor}`;
  }
}

function moonLogoSvg() {
  return (
    `<svg class="start-moon" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
    `<circle cx="40" cy="40" r="34" fill="#18274d" stroke="#ebc86e" stroke-width="2"/>` +
    `<path d="M48 18 A22 22 0 1 0 48 62 A17 17 0 1 1 48 18 Z" fill="#f7d87c"/>` +
    `<circle cx="53" cy="30" r="2.6" fill="#fff5cc"/>` +
    `<circle cx="59" cy="42" r="1.8" fill="#fff5cc"/>` +
    `<circle cx="24" cy="24" r="1.6" fill="#fff5cc"/>` +
    `</svg>`
  );
}

function soundButtonHtml(enabled, verbose = false) {
  const mutedClass = enabled ? '' : ' is-muted';
  const label = verbose
    ? enabled
      ? '🔊 소리 ON'
      : '🔇 소리 OFF'
    : enabled
      ? '🔊'
      : '🔇';
  return (
    `<button type="button" class="ctrl-btn ctrl-btn--sound${mutedClass}" data-toggle-sound="1" ` +
    `aria-pressed="${enabled}" aria-label="${enabled ? '소리 끄기' : '소리 켜기'}" title="${enabled ? '소리 켜짐' : '소리 꺼짐'}">` +
    `${label}</button>`
  );
}

function speedButtonHtml(speed, verbose = false) {
  const isFast = speed === 'fast';
  const fastClass = isFast ? ' is-fast' : '';
  const label = verbose
    ? isFast
      ? '속도 빠름'
      : '속도 보통'
    : isFast
      ? '빠름'
      : '보통';
  return (
    `<button type="button" class="ctrl-btn ctrl-btn--speed${fastClass}" data-toggle-speed="1" ` +
    `aria-pressed="${isFast}" aria-label="${isFast ? '연출 속도 보통으로 변경' : '연출 속도 빠름으로 변경'}" title="${isFast ? '연출 속도: 빠름' : '연출 속도: 보통'}">` +
    `${label}</button>`
  );
}

// 추천은 요청한 그 상태에서만 유효하다.
function hintFor(appModel) {
  return appModel.hint?.state === appModel.gameState ? appModel.hint.action : null;
}

function hintButtonHtml() {
  return '<button type="button" class="ctrl-btn ctrl-btn--hint" data-hint="1">추천</button>';
}

function autoLabel(on) {
  return on ? '자동 ON' : '자동';
}

export function createView(handlers) {
  const el = {
    app: document.getElementById('app'),
    oppInfo: document.getElementById('opp-info'),
    oppCaptured: document.getElementById('opp-captured'),
    tableTop: document.getElementById('table-top'),
    tableMidLeft: document.getElementById('table-mid-left'),
    tableMidRight: document.getElementById('table-mid-right'),
    tableBottom: document.getElementById('table-bottom'),
    tableDeck: document.getElementById('table-deck'),
    myCaptured: document.getElementById('my-captured'),
    myInfo: document.getElementById('my-info'),
    myHand: document.getElementById('my-hand'),
    fxLayer: document.getElementById('fx-layer'),
    toastLayer: document.getElementById('toast-layer'),
    calloutLayer: document.getElementById('callout-layer'),
    modalLayer: document.getElementById('modal-layer'),
    startOverlay: document.getElementById('start-overlay'),
  };

  let toastTimer = null;

  // Delegated click handling
  el.startOverlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle-speed]')) {
      handlers.onToggleSpeed();
      return;
    }
    if (e.target.closest('[data-toggle-sound]')) {
      handlers.onToggleSound();
      return;
    }
    const levelBtn = e.target.closest('[data-select-level]');
    if (levelBtn) {
      handlers.onSelectLevel(Number(levelBtn.dataset.selectLevel));
      return;
    }
    if (e.target.closest('[data-continue-game]')) {
      handlers.onContinueGame();
      return;
    }
    if (e.target.closest('[data-start-game]')) {
      handlers.onStartNewGame();
      return;
    }
    if (e.target.closest('[data-reset-records]')) {
      handlers.onRequestResetRecords();
    }
  });

  el.myHand.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-card-id]');
    if (!btn || btn.disabled) return;
    handlers.onPlayCardClick(btn.dataset.cardId);
  });

  el.myInfo.addEventListener('click', (e) => {
    const bombBtn = e.target.closest('[data-bomb-month]');
    if (bombBtn && !bombBtn.disabled) {
      handlers.onBombClick(Number(bombBtn.dataset.bombMonth));
      return;
    }
    const flipBtn = e.target.closest('[data-flip-turn]');
    if (flipBtn && !flipBtn.disabled) {
      handlers.onFlipClick();
      return;
    }
    if (e.target.closest('[data-hint]')) {
      handlers.onHint();
      return;
    }
    if (e.target.closest('[data-toggle-auto]')) {
      handlers.onToggleAuto();
    }
  });

  el.oppInfo.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle-speed]')) {
      handlers.onToggleSpeed();
      return;
    }
    if (e.target.closest('[data-toggle-sound]')) {
      handlers.onToggleSound();
      return;
    }
    if (e.target.closest('[data-restart-menu]')) {
      handlers.onOpenStartMenu();
    }
  });

  function bindCapturedClick(zoneEl, playerIdx) {
    zoneEl.addEventListener('click', () => {
      handlers.onOpenCapturedViewer(playerIdx);
    });
    zoneEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlers.onOpenCapturedViewer(playerIdx);
      }
    });
  }
  bindCapturedClick(el.myCaptured, 0);
  bindCapturedClick(el.oppCaptured, 1);

  el.modalLayer.addEventListener('click', (e) => {
    // Allow backdrop click to close captured viewer or confirm cancel
    if (e.target === el.modalLayer) {
      handlers.onBackdropClose();
      return;
    }

    if (e.target.closest('[data-close-captured]')) {
      handlers.onCloseCapturedViewer();
      return;
    }

    const confirmBtn = e.target.closest('[data-confirm-action]');
    if (confirmBtn) {
      handlers.onConfirmDialog(confirmBtn.dataset.confirmAction);
      return;
    }

    const shakeBtn = e.target.closest('[data-shake-choice]');
    if (shakeBtn) {
      const choice = shakeBtn.dataset.shakeChoice;
      if (choice === 'cancel') handlers.onCancelShake();
      else handlers.onConfirmShake(choice === 'shake');
      return;
    }

    if (e.target.closest('[data-hint]')) {
      handlers.onHint();
      return;
    }

    const matchBtn = e.target.closest('[data-match-card]');
    if (matchBtn) {
      handlers.onChooseMatch(matchBtn.dataset.matchCard);
      return;
    }

    const goStopBtn = e.target.closest('[data-gostop]');
    if (goStopBtn) {
      handlers.onChooseGoStop(goStopBtn.dataset.gostop);
      return;
    }

    if (e.target.closest('[data-toggle-auto]')) {
      handlers.onToggleAuto();
      return;
    }

    if (e.target.closest('[data-next-round]')) {
      handlers.onNextRound();
      return;
    }

    if (e.target.closest('[data-reset-match]')) {
      handlers.onResetMatch();
    }
  });

  function showToast(text, durationMs = 1150) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (!text) {
      el.toastLayer.innerHTML = '';
      return;
    }
    el.toastLayer.innerHTML = `<div class="toast-banner">${escapeHtml(text)}</div>`;
    toastTimer = setTimeout(() => {
      el.toastLayer.innerHTML = '';
      toastTimer = null;
    }, durationMs);
  }

  function updateSoundButtons(enabled) {
    const startBtn = el.startOverlay.querySelector('[data-toggle-sound]');
    if (startBtn) {
      startBtn.classList.toggle('is-muted', !enabled);
      startBtn.setAttribute('aria-pressed', String(enabled));
      startBtn.setAttribute('aria-label', enabled ? '소리 끄기' : '소리 켜기');
      startBtn.title = enabled ? '소리 켜짐' : '소리 꺼짐';
      startBtn.textContent = enabled ? '🔊 소리 ON' : '🔇 소리 OFF';
    }
    const gameBtn = el.oppInfo.querySelector('[data-toggle-sound]');
    if (gameBtn) {
      gameBtn.classList.toggle('is-muted', !enabled);
      gameBtn.setAttribute('aria-pressed', String(enabled));
      gameBtn.setAttribute('aria-label', enabled ? '소리 끄기' : '소리 켜기');
      gameBtn.title = enabled ? '소리 켜짐' : '소리 꺼짐';
      gameBtn.textContent = enabled ? '🔊' : '🔇';
    }
  }

  function updateSpeedButtons(speed) {
    const isFast = speed === 'fast';
    const startBtn = el.startOverlay.querySelector('[data-toggle-speed]');
    if (startBtn) {
      startBtn.classList.toggle('is-fast', isFast);
      startBtn.setAttribute('aria-pressed', String(isFast));
      startBtn.setAttribute('aria-label', isFast ? '연출 속도 보통으로 변경' : '연출 속도 빠름으로 변경');
      startBtn.title = isFast ? '연출 속도: 빠름' : '연출 속도: 보통';
      startBtn.textContent = isFast ? '속도 빠름' : '속도 보통';
    }
    const gameBtn = el.oppInfo.querySelector('[data-toggle-speed]');
    if (gameBtn) {
      gameBtn.classList.toggle('is-fast', isFast);
      gameBtn.setAttribute('aria-pressed', String(isFast));
      gameBtn.setAttribute('aria-label', isFast ? '연출 속도 보통으로 변경' : '연출 속도 빠름으로 변경');
      gameBtn.title = isFast ? '연출 속도: 빠름' : '연출 속도: 보통';
      gameBtn.textContent = isFast ? '빠름' : '보통';
    }
  }

  function setInputLocked(locked) {
    if (locked) {
      el.modalLayer.classList.add('hidden');
      el.modalLayer.innerHTML = '';
      el.myHand.classList.remove('has-match');
      for (const btn of el.myHand.querySelectorAll('[data-card-id]')) {
        btn.disabled = true;
      }
      for (const btn of el.myInfo.querySelectorAll('[data-bomb-month], [data-flip-turn]')) {
        btn.disabled = true;
      }
    }
  }

  function renderStartScreen(appModel) {
    if (!appModel.showStart) {
      el.startOverlay.classList.add('hidden');
      return;
    }
    el.startOverlay.classList.remove('hidden');

    const levels = [1, 2, 3];
    const levelButtons = levels
      .map((lv) => {
        const selected = appModel.selectedLevel === lv ? ' is-selected' : '';
        return (
          `<button type="button" class="level-btn${selected}" data-select-level="${lv}">` +
          `<strong>레벨 ${lv}</strong><span>${LEVEL_NAMES[lv]}</span>` +
          `</button>`
        );
      })
      .join('');

    const stats = appModel.stats;
    const levelCells = levels
      .map((lv) => {
        const rec = stats.byLevel[lv] || { wins: 0, losses: 0, draws: 0 };
        return (
          `<div class="stats-lv-cell">` +
          `<span class="stats-lv-title">Lv.${lv} ${LEVEL_NAMES[lv]}</span>` +
          `<span class="stats-lv-rec">${rec.wins}승 ${rec.losses}패 ${rec.draws}무</span>` +
          `</div>`
        );
      })
      .join('');

    const stakeNote =
      appModel.nextStakeMultiplier > 1
        ? ` · 다음 판 ×${appModel.nextStakeMultiplier}`
        : '';

    const seedNote =
      appModel.urlSeed !== null && !appModel.urlSeedConsumed
        ? ` · 시드 ${escapeHtml(appModel.urlSeed)}`
        : '';

    const balanceResetNote =
      appModel.nyang[0] <= 0 || appModel.nyang[1] <= 0 ? ' (새 게임 시 10만냥 초기화)' : '';

    const ctaHtml = appModel.hasInProgressGame
      ? `<button type="button" class="btn-primary start-cta" data-continue-game="1">` +
        `이어하기` +
        `<span class="start-cta-sub">레벨 ${appModel.inProgressLevel} (${LEVEL_NAMES[appModel.inProgressLevel]}) 진행 중</span>` +
        `</button>` +
        `<button type="button" class="btn-secondary start-cta" data-start-game="1">새 게임</button>`
      : `<button type="button" class="btn-primary start-cta" data-start-game="1">게임 시작</button>`;

    el.startOverlay.innerHTML =
      `<div class="start-top-bar">${speedButtonHtml(appModel.animSpeed, true)}${soundButtonHtml(appModel.soundEnabled, true)}</div>` +
      moonLogoSvg() +
      `<h1 class="start-title">달빛 맞고</h1>` +
      `<p class="start-sub">밤하늘 아래 컴퓨터와 겨루는 한 판 맞고</p>` +
      `<div class="stats-card">` +
      `<div class="stats-balance-row">` +
      `<span>나 ${formatNyang(appModel.nyang[0])}</span>` +
      `<span>달토끼 ${formatNyang(appModel.nyang[1])}</span>` +
      `</div>` +
      `<div class="stats-highlights">` +
      `<div class="stats-hl-box"><span class="stats-hl-label">현재 연승</span><span class="stats-hl-val">${stats.currentStreak}연승</span></div>` +
      `<div class="stats-hl-box"><span class="stats-hl-label">최고 연승</span><span class="stats-hl-val">${stats.bestStreak}연승</span></div>` +
      `<div class="stats-hl-box"><span class="stats-hl-label">최고 획득</span><span class="stats-hl-val">${formatNyang(stats.maxWinNyang)}</span></div>` +
      `</div>` +
      `<div class="stats-level-grid">${levelCells}</div>` +
      `</div>` +
      `<div class="level-picker">` +
      `<div class="level-picker-label">상대 실력 선택</div>` +
      `<div class="level-options">${levelButtons}</div>` +
      `</div>` +
      `<div class="start-rules">점당 100냥${stakeNote}${balanceResetNote}${seedNote}</div>` +
      `<div class="start-actions">${ctaHtml}</div>` +
      `<button type="button" class="start-reset-btn" data-reset-records="1">기록 초기화</button>` +
      `<p class="start-credit">화투 그림: Marcus Richert (Louie Mantia, Jr. 원화 바탕) · ` +
      `<a href="https://commons.wikimedia.org/wiki/Category:SVG_Hwatu" target="_blank" rel="noopener">Wikimedia Commons</a> · ` +
      `<a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ko" target="_blank" rel="noopener">CC BY-SA 4.0</a></p>`;
  }

  function renderGame(appModel) {
    const state = appModel.gameState;
    renderStartScreen(appModel);
    if (!state) {
      renderModal(appModel);
      return;
    }

    const me = state.players[0];
    const opp = state.players[1];
    const myScore = getBestBaseScore(me.captured);
    const oppScore = getBestBaseScore(opp.captured);
    const isMyTurn = state.phase !== 'ended' && state.currentPlayer === 0;
    const isOppTurn = state.phase !== 'ended' && state.currentPlayer === 1;

    // 1. Opponent Info (never exposes opponent hand card IDs)
    el.oppInfo.classList.toggle('is-active', isOppTurn);
    const oppSpecials = [];
    if (opp.shakeCount > 0) oppSpecials.push(`흔들×${opp.shakeCount}`);
    if (opp.bombCount > 0) oppSpecials.push(`폭탄×${opp.bombCount}`);
    if (opp.ppukCount > 0) oppSpecials.push(`${opp.ppukCount}뻑`);

    el.oppInfo.innerHTML =
      `<div class="info-primary">` +
      `<span class="player-name">달토끼</span>` +
      `<span class="badge badge--level">Lv.${appModel.roundLevel}</span>` +
      `<span class="nyang-text">${formatNyang(appModel.nyang[1])}</span>` +
      `<span class="badge badge--score">${oppScore}점</span>` +
      (opp.goCount > 0 ? `<span class="badge badge--go">${opp.goCount}고</span>` : '') +
      oppSpecials.map((s) => `<span class="badge badge--special">${s}</span>`).join('') +
      `</div>` +
      `<div class="info-right">` +
      `<span class="opp-hand-pill" title="상대 남은 손패">` +
      `<span class="opp-hand-icon">${cardBackSvg()}</span>` +
      `<span>${opp.hand.length}장</span>` +
      `</span>` +
      speedButtonHtml(appModel.animSpeed, false) +
      soundButtonHtml(appModel.soundEnabled, false) +
      `<button type="button" class="ctrl-btn ctrl-btn--ghost" data-restart-menu="1" title="처음 화면">메뉴</button>` +
      `</div>`;

    // 2. Opponent Captured
    el.oppCaptured.innerHTML = renderCapturedZoneHtml(opp.captured);

    // 3. Table & Center Deck
    const tableMonths = new Set(state.table.map((p) => p.month));
    const myMatchingMonths = new Set();
    if (!appModel.isAnimating && isMyTurn && state.phase === 'play' && !appModel.autoPlay) {
      for (const id of me.hand) {
        const m = getCard(id).month;
        if (m !== null && tableMonths.has(m)) {
          myMatchingMonths.add(m);
        }
      }
    }

    const split = splitTablePiles(state.table);
    el.tableTop.innerHTML = split.top.map((p) => renderTablePileHtml(p, myMatchingMonths)).join('');
    el.tableMidLeft.innerHTML = split.midLeft
      .map((p) => renderTablePileHtml(p, myMatchingMonths))
      .join('');
    el.tableMidRight.innerHTML = split.midRight
      .map((p) => renderTablePileHtml(p, myMatchingMonths))
      .join('');
    el.tableBottom.innerHTML = split.bottom
      .map((p) => renderTablePileHtml(p, myMatchingMonths))
      .join('');

    const deckLen = state.deck.length;
    const deckVisual =
      deckLen > 0
        ? `<div class="deck-stack">` +
          (deckLen >= 3 ? `<div class="deck-card deck-card--shadow-1">${cardBackSvg()}</div>` : '') +
          (deckLen >= 2 ? `<div class="deck-card deck-card--shadow-2">${cardBackSvg()}</div>` : '') +
          `<div class="deck-card">${cardBackSvg()}</div>` +
          `</div>`
        : `<div class="deck-empty">비어 있음</div>`;

    el.tableDeck.innerHTML =
      deckVisual +
      `<div class="deck-meta">` +
      `<span class="deck-count">더미 ${deckLen}</span>` +
      (state.stakeMultiplier > 1
        ? `<span class="stake-pill">×${state.stakeMultiplier}</span>`
        : '') +
      `</div>`;

    // 4. My Captured
    el.myCaptured.innerHTML = renderCapturedZoneHtml(me.captured);

    // 5. My Info & Controls
    el.myInfo.classList.toggle('is-active', isMyTurn);
    const legal = appModel.myLegalActions;
    const canHumanAct = !appModel.isAnimating && isMyTurn && state.phase === 'play' && !appModel.autoPlay;

    const bombMonths = canHumanAct
      ? legal.filter((a) => a.type === 'bomb').map((a) => a.month)
      : [];
    const canFlip = canHumanAct && legal.some((a) => a.type === 'flip');

    const mySpecials = [];
    if (me.shakeCount > 0) mySpecials.push(`흔들×${me.shakeCount}`);
    if (me.bombCount > 0) mySpecials.push(`폭탄×${me.bombCount}`);
    if (me.ppukCount > 0) mySpecials.push(`${me.ppukCount}뻑`);

    const bombButtonsHtml = bombMonths
      .map(
        (m) =>
          `<button type="button" class="ctrl-btn ctrl-btn--bomb" data-bomb-month="${m}">폭탄 (${m}월)</button>`,
      )
      .join('');

    const flipBtnHtml = canFlip
      ? `<button type="button" class="ctrl-btn ctrl-btn--flip" data-flip-turn="1">뒤집기만${me.freeFlipTurns > 1 ? ` (${me.freeFlipTurns})` : ''}</button>`
      : '';

    const autoBtnHtml =
      `<button type="button" class="ctrl-btn ctrl-btn--auto${appModel.autoPlay ? ' is-on' : ''}" data-toggle-auto="1" aria-pressed="${appModel.autoPlay}">` +
      `${autoLabel(appModel.autoPlay)}` +
      `</button>`;

    const hint = hintFor(appModel);
    const hintBtnHtml = canHumanAct && !appModel.autoPlay ? hintButtonHtml() : '';

    el.myInfo.innerHTML =
      `<div class="info-primary">` +
      `<span class="player-name">나</span>` +
      `<span class="nyang-text">${formatNyang(appModel.nyang[0])}</span>` +
      `<span class="badge badge--score">${myScore}점</span>` +
      (me.goCount > 0 ? `<span class="badge badge--go">${me.goCount}고</span>` : '') +
      mySpecials.map((s) => `<span class="badge badge--special">${s}</span>`).join('') +
      `</div>` +
      `<div class="info-right">${bombButtonsHtml}${flipBtnHtml}${hintBtnHtml}${autoBtnHtml}</div>`;

    // 6. My Hand (sorted by month for readability; never mutates state)
    const sortedHand = sortCardsByMonth(me.hand);
    const shakableCards = new Set(
      legal.filter((a) => a.type === 'play' && a.shake).map((a) => a.cardId),
    );

    if (sortedHand.length === 0) {
      el.myHand.classList.remove('has-match');
      el.myHand.innerHTML = `<div class="hand-empty-msg">${me.freeFlipTurns > 0 ? '손패 없음 — 뒤집기만 버튼을 누르세요' : '남은 손패가 없습니다'}</div>`;
    } else {
      let hasAnyMatch = false;
      const cardsHtml = sortedHand
        .map((id) => {
          const card = getCard(id);
          const isMatch = canHumanAct && card.month !== null && tableMonths.has(card.month);
          if (isMatch) hasAnyMatch = true;
          const isBonus = card.isBonus;
          const canShake = canHumanAct && shakableCards.has(id);
          const classes = ['hand-card-btn'];
          if (isMatch) classes.push('is-match');
          if (isBonus) classes.push('is-bonus');
          const isHint = hint?.type === 'play' && hint.cardId === id;
          if (isHint) classes.push('is-hint');

          const markerHtml = isMatch
            ? `<span class="hand-match-marker" aria-hidden="true">★</span>`
            : '';
          const tagHtml = canShake
            ? `<span class="hand-card-tag">흔들</span>`
            : '';

          return (
            `<button type="button" class="${classes.join(' ')}" data-card-id="${id}"${canHumanAct ? '' : ' disabled'} title="${escapeHtml(describeCard(id))}">` +
            cardSvg(id) +
            markerHtml +
            tagHtml +
            (isHint ? `<span class="hand-hint-tag">추천</span>` : '') +
            `</button>`
          );
        })
        .join('');
      el.myHand.classList.toggle('has-match', canHumanAct && hasAnyMatch);
      el.myHand.innerHTML = cardsHtml;
    }

    if (hint?.type === 'bomb') {
      el.myInfo.querySelector(`[data-bomb-month="${hint.month}"]`)?.classList.add('is-hint');
    } else if (hint?.type === 'flip') {
      el.myInfo.querySelector('[data-flip-turn]')?.classList.add('is-hint');
    }

    // 7. Modals
    renderModal(appModel);
  }

  // 선택창(먹을 패, 고/스톱)에 추천 버튼과 추천 표시를 붙인다.
  function addModalHint(appModel) {
    const card = el.modalLayer.querySelector('.modal-card');
    if (!card || appModel.autoPlay) return;
    card.insertAdjacentHTML('beforeend', `<div class="modal-btn-row">${hintButtonHtml()}</div>`);
    const hint = hintFor(appModel);
    if (hint?.type === 'chooseMatch') {
      card.querySelector(`[data-match-card="${hint.cardId}"]`)?.classList.add('is-hint');
    } else if (hint) {
      card.querySelector(`[data-gostop="${hint.type}"]`)?.classList.add('is-hint');
    }
  }

  function renderModal(appModel) {
    // 1. Confirmation modals (can appear over start screen)
    if (appModel.confirmDialog === 'forfeitNewGame') {
      renderForfeitConfirmModal(appModel);
      return;
    }
    if (appModel.confirmDialog === 'resetRecords') {
      renderResetRecordsConfirmModal();
      return;
    }

    const state = appModel.gameState;
    if (!state || appModel.showStart || appModel.isAnimating) {
      el.modalLayer.classList.add('hidden');
      el.modalLayer.innerHTML = '';
      return;
    }

    // 2. Captured full-view modal
    if (appModel.viewingCapturedPlayer === 0 || appModel.viewingCapturedPlayer === 1) {
      renderCapturedViewerModal(state, appModel.viewingCapturedPlayer);
      return;
    }

    // 3. Result modal (shown after animation ends, even if autoPlay was ON)
    if (state.phase === 'ended' && state.result) {
      renderResultModal(appModel);
      return;
    }

    // 4. Human interactive modals (hidden while autoPlay is ON)
    if (!appModel.autoPlay && state.currentPlayer === 0) {
      if (appModel.pendingShakeCardId) {
        renderShakeModal(state, appModel.pendingShakeCardId);
        return;
      }
      if (state.phase === 'chooseMatch') {
        renderChooseMatchModal(state);
        addModalHint(appModel);
        return;
      }
      if (state.phase === 'goStop') {
        renderGoStopModal(state);
        addModalHint(appModel);
        return;
      }
    }

    el.modalLayer.classList.add('hidden');
    el.modalLayer.innerHTML = '';
  }

  function renderForfeitConfirmModal(appModel) {
    const lv = appModel.inProgressLevel ?? appModel.roundLevel;
    const lvName = LEVEL_NAMES[lv] || '';
    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">새 게임을 시작할까요?</div>` +
      `<p class="modal-sub">진행 중인 판(<strong>레벨 ${lv} ${lvName}</strong>)을 포기하면 해당 레벨 전적에 <strong>1패</strong>가 기록되고 연승이 초기화됩니다.<br/>(보유 냥은 변하지 않습니다)</p>` +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-secondary" data-confirm-action="cancel">취소</button>` +
      `<button type="button" class="btn-danger" data-confirm-action="forfeitNewGame">포기하고 새 게임</button>` +
      `</div>` +
      `</div>`;
  }

  function renderResetRecordsConfirmModal() {
    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">기록 초기화</div>` +
      `<p class="modal-sub">레벨별 승·패·나가리, 연승, 최고 획득 냥, 보유 냥 및 진행 중인 판이 모두 초기 상태로 돌아갑니다.</p>` +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-secondary" data-confirm-action="cancel">취소</button>` +
      `<button type="button" class="btn-danger" data-confirm-action="resetRecords">초기화</button>` +
      `</div>` +
      `</div>`;
  }

  function renderCapturedViewerModal(state, playerIdx) {
    const player = state.players[playerIdx];
    const groups = groupCaptured(player.captured);
    const ownerTitle = playerIdx === 0 ? '내 먹은 패' : '달토끼 먹은 패';

    const sections = [
      { label: '광', summary: `${groups.gwang.length}장`, cards: groups.gwang },
      { label: '열끗', summary: `${groups.yeol.length}장`, cards: groups.yeol },
      { label: '띠', summary: `${groups.tti.length}장`, cards: groups.tti },
      { label: '피', summary: `${groups.piSum}피 (${groups.pi.length}장)`, cards: groups.pi },
    ];

    const sectionsHtml = sections
      .map((sec) => {
        const body =
          sec.cards.length === 0
            ? `<div class="cap-viewer-empty">없음</div>`
            : `<div class="cap-viewer-grid">` +
              sec.cards
                .map(
                  (id) =>
                    `<div class="cap-viewer-item">` +
                    `<div class="cap-viewer-card">${cardSvg(id)}</div>` +
                    `<span class="cap-viewer-label">${escapeHtml(describeCard(id))}</span>` +
                    `</div>`,
                )
                .join('') +
              `</div>`;
        return (
          `<div class="cap-viewer-section">` +
          `<div class="cap-viewer-section-title"><span>${sec.label}</span><span>${sec.summary}</span></div>` +
          body +
          `</div>`
        );
      })
      .join('');

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card modal-card--wide">` +
      `<div class="cap-viewer-header">` +
      `<div class="modal-title">${ownerTitle} (${player.captured.length}장)</div>` +
      `<button type="button" class="ctrl-btn ctrl-btn--ghost" data-close-captured="1">닫기</button>` +
      `</div>` +
      sectionsHtml +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-primary" data-close-captured="1">닫기</button>` +
      `</div>` +
      `</div>`;
  }

  function renderShakeModal(state, cardId) {
    const month = getCard(cardId).month;
    const sameMonthCards = state.players[0].hand.filter((id) => getCard(id).month === month);
    const previewHtml = sameMonthCards
      .map((id) => `<div class="shake-preview-card">${cardSvg(id)}</div>`)
      .join('');

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">${month}월 흔들기</div>` +
      `<p class="modal-sub">같은 달 3장을 들고 있습니다. 흔들기를 선언하면 승리 시 점수가 2배가 됩니다.</p>` +
      `<div class="shake-preview">${previewHtml}</div>` +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-primary" data-shake-choice="shake">흔들기 (×2)</button>` +
      `<button type="button" class="btn-secondary" data-shake-choice="normal">그냥 내기</button>` +
      `</div>` +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-secondary" data-shake-choice="cancel">취소</button>` +
      `</div>` +
      `</div>`;
  }

  function renderChooseMatchModal(state) {
    const choice = state.pendingTurn?.choices?.[0];
    if (!choice) {
      el.modalLayer.classList.add('hidden');
      return;
    }

    const sourceLabel = choice.source === 'hand' ? '낸 패' : '뒤집은 패';
    const optionsHtml = choice.options
      .map(
        (optId) =>
          `<button type="button" class="match-option-btn" data-match-card="${optId}">` +
          `<span class="match-option-card">${cardSvg(optId)}</span>` +
          `<span class="match-option-label">${escapeHtml(describeCard(optId))}</span>` +
          `</button>`,
      )
      .join('');

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">먹을 패 선택</div>` +
      `<div class="match-source-bar">` +
      `<span class="match-source-card">${cardSvg(choice.cardId)}</span>` +
      `<span>${sourceLabel} (${escapeHtml(describeCard(choice.cardId))})</span>` +
      `</div>` +
      `<div class="match-options">${optionsHtml}</div>` +
      `</div>`;
  }

  function renderGoStopModal(state) {
    const me = state.players[0];
    const opp = state.players[1];
    const asYeol = evaluateCapturedScore(me.captured, 'yeol');
    const asPi = evaluateCapturedScore(me.captured, 'pi');
    const best = asPi.baseScore > asYeol.baseScore ? asPi : asYeol;
    const oppScore = getBestBaseScore(opp.captured);

    const chips = [];
    if (best.gwang > 0) chips.push(`광 ${best.gwang}점`);
    if (best.yeol > 0) chips.push(`열끗 ${best.yeol}점`);
    if (best.godori > 0) chips.push(`고도리 ${best.godori}점`);
    if (best.tti > 0) chips.push(`띠 ${best.tti}점`);
    if (best.hongdan > 0) chips.push(`홍단 ${best.hongdan}점`);
    if (best.cheongdan > 0) chips.push(`청단 ${best.cheongdan}점`);
    if (best.chodan > 0) chips.push(`초단 ${best.chodan}점`);
    if (best.pi > 0) chips.push(`피 ${best.pi}점`);

    const nextGo = me.goCount + 1;
    const goBonusText = nextGo >= 3 ? `고 (${nextGo}고 · ×${2 ** (nextGo - 2)})` : `고 (${nextGo}고)`;

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">고 / 스톱</div>` +
      `<div class="gostop-score-box">` +
      `<div class="gostop-score-big">${best.baseScore}점${me.goCount > 0 ? ` + ${me.goCount}고` : ''}</div>` +
      `<div class="gostop-chips">${chips.map((c) => `<span class="chip">${c}</span>`).join('')}</div>` +
      `</div>` +
      `<p class="modal-sub">상대 현재 점수: ${oppScore}점 · 남은 손패 ${opp.hand.length}장</p>` +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-danger" data-gostop="go">${goBonusText}</button>` +
      `<button type="button" class="btn-primary" data-gostop="stop">스톱</button>` +
      `</div>` +
      `</div>`;
  }

  function renderResultModal(appModel) {
    const state = appModel.gameState;
    const result = state.result;
    const isNagari = result.reason === 'nagari';
    const myWin = result.winner === 0;
    const isBankrupt = appModel.nyang[0] <= 0 || appModel.nyang[1] <= 0;

    let outcomeClass = 'result-outcome--draw';
    let outcomeText = '나가리';
    let subText = `양쪽 모두 패가 끝났습니다. 다음 판 배수 ×${result.nextStakeMultiplier}`;

    if (!isNagari) {
      outcomeClass = myWin ? 'result-outcome--win' : 'result-outcome--lose';
      outcomeText = myWin ? '승리!' : '패배';
      if (result.reason === 'chongtong') {
        subText = myWin ? '총통으로 즉시 승리했습니다!' : '상대가 총통으로 즉시 승리했습니다.';
      } else if (result.reason === 'threePpuk') {
        subText = myWin ? '3뻑으로 즉시 승리했습니다!' : '상대가 3뻑으로 즉시 승리했습니다.';
      } else if (result.autoStop) {
        subText = myWin ? '마지막 패로 자동 스톱 승리!' : '상대가 마지막 패로 자동 스톱했습니다.';
      } else {
        subText = myWin ? '스톱으로 판을 가져왔습니다.' : '상대가 스톱을 선언했습니다.';
      }
    }

    let breakdownHtml = '';
    if (!isNagari && result.reason === 'stop' && result.breakdown) {
      const b = result.breakdown;
      const danParts = [];
      if (b.hongdan > 0) danParts.push(`홍단 ${b.hongdan}`);
      if (b.cheongdan > 0) danParts.push(`청단 ${b.cheongdan}`);
      if (b.chodan > 0) danParts.push(`초단 ${b.chodan}`);
      const danTotal = b.hongdan + b.cheongdan + b.chodan;
      const gukjinNote =
        b.gukjinAs === 'pi' ? ' (국진 쌍피 적용)' : b.gukjinAs === 'yeol' ? ' (국진 열끗 적용)' : '';

      const rows = [
        ['광', `${b.counts.gwang}장`, `${b.gwang}점`],
        ['열끗', `${b.counts.yeol}장`, `${b.yeol}점`],
        ['고도리', b.godori > 0 ? '달성' : '-', `${b.godori}점`],
        ['띠', `${b.counts.tti}장`, `${b.tti}점`],
        ['단', danParts.length > 0 ? danParts.join(' · ') : '-', `${danTotal}점`],
        ['피', `${b.counts.pi}피`, `${b.pi}점`],
        ['고 보너스', result.goCount > 0 ? `${result.goCount}고` : '-', `+${result.goCount}점`],
      ];

      const winnerName = myWin ? '내 점수 내역' : '달토끼 점수 내역';
      breakdownHtml =
        `<table class="result-table"><thead><tr><th colspan="2" style="color:var(--gold);padding-bottom:6px">${winnerName}</th></tr></thead><tbody>` +
        rows
          .map(
            ([label, detail, pts]) =>
              `<tr><th>${label} <span style="opacity:0.75;font-weight:400">(${detail})</span></th><td>${pts}</td></tr>`,
          )
          .join('') +
        `</tbody></table>` +
        (gukjinNote ? `<div class="result-balances">${gukjinNote}</div>` : '');
    } else if (!isNagari && (result.reason === 'chongtong' || result.reason === 'threePpuk')) {
      const specialLabel = result.reason === 'chongtong' ? '총통 기본 점수' : '3뻑 기본 점수';
      breakdownHtml =
        `<table class="result-table"><tbody>` +
        `<tr><th>${specialLabel}</th><td>${result.baseScore}점</td></tr>` +
        `</tbody></table>`;
    }

    const multHtml =
      !isNagari
        ? `<div class="result-mult-row">` +
          (result.multipliers.length > 0
            ? result.multipliers
                .map((m) => `<span class="chip chip--mult">${escapeHtml(formatMultiplierChip(m))}</span>`)
                .join('')
            : `<span class="chip">추가 배수 없음 (×1)</span>`) +
          `</div>`
        : '';

    const transfer = appModel.lastTransfer;
    const moneyText = isNagari
      ? '0냥'
      : myWin
        ? `+${formatNyang(transfer)}`
        : `-${formatNyang(transfer)}`;
    const moneyClass = isNagari ? '' : myWin ? 'result-money-win' : 'result-money-lose';
    const cappedNote =
      !isNagari && transfer < result.money
        ? ` (보유 한도 적용)`
        : '';

    const bankruptHtml = isBankrupt
      ? `<div class="bankrupt-notice">${appModel.nyang[0] <= 0 ? '보유 냥이 바닥났습니다.' : '상대가 파산했습니다!'}</div>`
      : '';

    const buttonHtml = isBankrupt
      ? `<button type="button" class="btn-primary" data-reset-match="1">처음부터</button>`
      : `<button type="button" class="ctrl-btn ctrl-btn--auto result-auto-btn${appModel.autoPlay ? ' is-on' : ''}" data-toggle-auto="1" aria-pressed="${appModel.autoPlay}">${autoLabel(appModel.autoPlay)}</button>` +
        `<button type="button" class="btn-primary" data-next-round="1">다음 판</button>`;

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="result-outcome ${outcomeClass}">${outcomeText}</div>` +
      `<p class="modal-sub">${escapeHtml(subText)}</p>` +
      breakdownHtml +
      multHtml +
      `<div class="result-summary">` +
      `<div class="result-summary-line"><span>최종 점수</span><span>${isNagari ? '-' : `${result.finalScore}점 (×${result.totalMultiplier})`}</span></div>` +
      `<div class="result-summary-line"><span>오간 냥</span><span class="${moneyClass}">${moneyText}${cappedNote}</span></div>` +
      `</div>` +
      `<div class="result-balances">나 ${formatNyang(appModel.nyang[0])} · 달토끼 ${formatNyang(appModel.nyang[1])}</div>` +
      bankruptHtml +
      `<div class="modal-btn-row">${buttonHtml}</div>` +
      `</div>`;
  }

  function updateAutoButtons(on) {
    for (const btn of el.app.querySelectorAll('[data-toggle-auto]')) {
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = autoLabel(on);
    }
  }

  return {
    elements: el,
    updateAutoButtons,
    render: renderGame,
    showToast,
    updateSoundButtons,
    updateSpeedButtons,
    setInputLocked,
  };
}
