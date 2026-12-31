import { getCard } from '../cards.js';
import {
  DEFAULT_RULES,
  PRESETS,
  PRESET_DISCLAIMER,
  RULE_OPTIONS,
} from '../rules.js';
import { getBestBaseScore, getBestBreakdown } from '../scoring.js';
import { cardBackSvg, cardSvg, getBonusInfo } from './art.js';
import { MAX_CUSTOM_RULES, VALID_POINT_VALUES } from './store.js';

const LEVEL_NAMES = Object.freeze({
  1: '초보',
  2: '중수',
  3: '고수',
});

const PLAYER_NAMES = Object.freeze(['나', '달토끼', '별여우']);

export function getPlayerName(playerIdx) {
  return PLAYER_NAMES[playerIdx] || `상대 ${playerIdx}`;
}

function formatNyang(amount) {
  return `${Number(amount).toLocaleString('ko-KR')}냥`;
}

function formatSignedNyang(amount) {
  const n = Number(amount) || 0;
  if (n > 0) return `+${n.toLocaleString('ko-KR')}냥`;
  if (n < 0) return `-${Math.abs(n).toLocaleString('ko-KR')}냥`;
  return '0냥';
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
    const info = getBonusInfo(cardId);
    if (info?.name) return info.name;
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

function renderCapturedZoneHtml(capturedIds, { compact = false } = {}) {
  const groups = groupCaptured(capturedIds);
  const defs = [
    { key: 'gwang', label: '광', count: groups.gwang.length, cards: groups.gwang },
    { key: 'yeol', label: '열끗', count: groups.yeol.length, cards: groups.yeol },
    { key: 'tti', label: '띠', count: groups.tti.length, cards: groups.tti },
    { key: 'pi', label: '피', count: groups.piSum, cards: groups.pi },
  ];

  // In compact mode (3p opponents), keep each group to 1 tight row so the board & hand never clip.
  return defs
    .map((group) => {
      const len = group.cards.length;
      const useTwoRows = !compact && len > 5;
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

function renderTablePileHtml(pile, highlightMonths, playerCount) {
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
    const who =
      pile.ppukOwner === 0
        ? '내 뻑'
        : playerCount === 3
          ? `${getPlayerName(pile.ppukOwner)} 뻑`
          : '상대 뻑';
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
    case 'threePairs':
      return `세 쌍 ×${mult.factor}`;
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

const SPEED_LABELS = { slow: '느림', normal: '보통', fast: '빠름' };

function speedTitle(speed) {
  return `연출 속도: ${SPEED_LABELS[speed]} (눌러서 변경)`;
}

function speedButtonHtml(speed, verbose = false) {
  const activeClass = speed === 'normal' ? '' : ' is-fast';
  const label = verbose ? `속도 ${SPEED_LABELS[speed]}` : SPEED_LABELS[speed];
  return (
    `<button type="button" class="ctrl-btn ctrl-btn--speed${activeClass}" data-toggle-speed="1" ` +
    `aria-label="${speedTitle(speed)}" title="${speedTitle(speed)}">${label}</button>`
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

function groupRuleOptionsByCategory() {
  const groups = [];
  const map = new Map();
  for (const opt of RULE_OPTIONS) {
    let bucket = map.get(opt.category);
    if (!bucket) {
      bucket = { category: opt.category, options: [] };
      map.set(opt.category, bucket);
      groups.push(bucket);
    }
    bucket.options.push(opt);
  }
  return groups;
}

const RULE_OPTION_GROUPS = groupRuleOptionsByCategory();
const RULE_OPTION_BY_KEY = Object.fromEntries(RULE_OPTIONS.map((o) => [o.key, o]));

function getChoiceLabel(opt, value) {
  const found = opt.choices.find((c) => c.value === value);
  return found ? found.label : String(value);
}

function filterPresets(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return PRESETS;
  return PRESETS.filter((preset) => {
    if (preset.name.toLowerCase().includes(q)) return true;
    if (preset.summary.toLowerCase().includes(q)) return true;
    if (preset.notes && preset.notes.toLowerCase().includes(q)) return true;
    return preset.regions.some((r) => r.toLowerCase().includes(q));
  });
}

function renderPresetListHtml(query, activePresetId) {
  const matches = filterPresets(query);
  if (matches.length === 0) {
    return `<div class="preset-empty">해당 지역 자료가 없습니다</div>`;
  }

  return matches
    .map((preset) => {
      const isSelected = activePresetId === preset.id;
      const sourcesHtml = preset.sources
        .map(
          (src) =>
            `<a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(src.title)}</a>`,
        )
        .join('');
      const notesHtml = preset.notes
        ? `<p class="preset-notes">${escapeHtml(preset.notes)}</p>`
        : '';

      return (
        `<div class="preset-card${isSelected ? ' is-selected' : ''}">` +
        `<div class="preset-card-head">` +
        `<span class="preset-name">${escapeHtml(preset.name)}</span>` +
        `<button type="button" class="ctrl-btn${isSelected ? ' ctrl-btn--auto is-on' : ''}" data-apply-preset="${escapeHtml(preset.id)}">${isSelected ? '적용 중' : '적용'}</button>` +
        `</div>` +
        `<div class="preset-summary">${escapeHtml(preset.summary)}</div>` +
        `<details class="preset-details">` +
        `<summary>해석 · 출처 보기</summary>` +
        notesHtml +
        `<div class="preset-sources">${sourcesHtml}</div>` +
        `</details>` +
        `</div>`
      );
    })
    .join('');
}

export function createView(handlers) {
  const el = {
    app: document.getElementById('app'),
    topToolbar: document.getElementById('top-toolbar'),
    oppInfo: document.getElementById('opp-info'),
    oppCaptured: document.getElementById('opp-captured'),
    opp2Block: document.getElementById('opp2-block'),
    opp2Info: document.getElementById('opp2-info'),
    opp2Captured: document.getElementById('opp2-captured'),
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
  let presetSearchQuery = '';
  let customRuleDraft = '';
  let latestModel = null;

  // Delegated click handling on start screen
  el.startOverlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle-speed]')) {
      handlers.onToggleSpeed();
      return;
    }
    if (e.target.closest('[data-toggle-sound]')) {
      handlers.onToggleSound();
      return;
    }
    const modeBtn = e.target.closest('[data-select-players]');
    if (modeBtn) {
      handlers.onSelectPlayerCount(Number(modeBtn.dataset.selectPlayers));
      return;
    }
    const levelBtn = e.target.closest('[data-select-level]');
    if (levelBtn) {
      handlers.onSelectLevel(Number(levelBtn.dataset.selectLevel));
      return;
    }
    if (e.target.closest('[data-open-settings]')) {
      handlers.onOpenSettings();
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

  function handleTopControlsClick(e) {
    if (e.target.closest('[data-toggle-speed]')) {
      handlers.onToggleSpeed();
      return;
    }
    if (e.target.closest('[data-toggle-sound]')) {
      handlers.onToggleSound();
      return;
    }
    if (e.target.closest('[data-open-round-rules]')) {
      handlers.onOpenRoundRules();
      return;
    }
    if (e.target.closest('[data-open-game-menu]') || e.target.closest('[data-restart-menu]')) {
      handlers.onOpenGameMenu();
    }
  }

  el.oppInfo.addEventListener('click', handleTopControlsClick);
  if (el.topToolbar) {
    el.topToolbar.addEventListener('click', handleTopControlsClick);
  }

  function bindCapturedClick(zoneEl, playerIdx) {
    if (!zoneEl) return;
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
  bindCapturedClick(el.opp2Captured, 2);

  // Live search & draft input handling inside settings modal without breaking Korean IME focus
  el.modalLayer.addEventListener('input', (e) => {
    if (e.target.id === 'preset-search-input') {
      presetSearchQuery = e.target.value;
      const listEl = el.modalLayer.querySelector('#preset-list');
      if (listEl && latestModel) {
        const pc = latestModel.settingsPlayerCount;
        const activePresetId = latestModel.ruleSettings?.[pc]?.presetId || 'standard';
        listEl.innerHTML = renderPresetListHtml(presetSearchQuery, activePresetId);
      }
      return;
    }
    if (e.target.id === 'custom-rule-name-input') {
      customRuleDraft = e.target.value;
    }
  });

  el.modalLayer.addEventListener('keydown', (e) => {
    if (e.target.id === 'custom-rule-name-input' && e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value;
      const ok = handlers.onSaveCustomRule(val);
      if (ok) customRuleDraft = '';
    }
  });

  el.modalLayer.addEventListener('click', (e) => {
    if (e.target === el.modalLayer) {
      handlers.onBackdropClose();
      return;
    }

    // Settings modal actions
    if (e.target.closest('[data-close-settings]')) {
      handlers.onCloseSettings();
      return;
    }
    const settingsPcTab = e.target.closest('[data-settings-pc]');
    if (settingsPcTab) {
      handlers.onSwitchSettingsPlayerCount(Number(settingsPcTab.dataset.settingsPc));
      return;
    }
    const pointBtn = e.target.closest('[data-point-value]');
    if (pointBtn) {
      handlers.onSelectPointValue(Number(pointBtn.dataset.pointValue));
      return;
    }
    if (e.target.closest('[data-reset-standard]')) {
      handlers.onResetRulesToStandard();
      return;
    }
    const applyPresetBtn = e.target.closest('[data-apply-preset]');
    if (applyPresetBtn) {
      handlers.onApplyPreset(applyPresetBtn.dataset.applyPreset);
      return;
    }
    const ruleChoiceBtn = e.target.closest('[data-rule-key]');
    if (ruleChoiceBtn) {
      const key = ruleChoiceBtn.dataset.ruleKey;
      const idx = Number(ruleChoiceBtn.dataset.ruleChoiceIdx);
      const opt = RULE_OPTION_BY_KEY[key];
      if (opt && opt.choices[idx]) {
        handlers.onChangeRuleOption(key, opt.choices[idx].value);
      }
      return;
    }
    if (e.target.closest('[data-save-custom-rule]')) {
      const inputEl = el.modalLayer.querySelector('#custom-rule-name-input');
      const val = inputEl ? inputEl.value : customRuleDraft;
      const ok = handlers.onSaveCustomRule(val);
      if (ok) customRuleDraft = '';
      return;
    }
    const applyCustomBtn = e.target.closest('[data-apply-custom-rule]');
    if (applyCustomBtn) {
      handlers.onApplyCustomRule(applyCustomBtn.dataset.applyCustomRule);
      return;
    }
    const delCustomBtn = e.target.closest('[data-delete-custom-rule]');
    if (delCustomBtn) {
      handlers.onDeleteCustomRule(delCustomBtn.dataset.deleteCustomRule);
      return;
    }

    // Game menu & active round rules actions
    if (e.target.closest('[data-close-game-menu]')) {
      handlers.onCloseGameMenu();
      return;
    }
    if (e.target.closest('[data-open-round-rules]')) {
      handlers.onOpenRoundRules();
      return;
    }
    if (e.target.closest('[data-close-round-rules]')) {
      handlers.onCloseRoundRules();
      return;
    }
    if (e.target.closest('[data-back-to-game-menu]')) {
      handlers.onOpenGameMenu();
      return;
    }
    if (e.target.closest('[data-go-start-menu]')) {
      handlers.onOpenStartMenu();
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
    for (const btn of el.app.querySelectorAll('[data-toggle-sound]')) {
      btn.classList.toggle('is-muted', !enabled);
      btn.setAttribute('aria-pressed', String(enabled));
      btn.setAttribute('aria-label', enabled ? '소리 끄기' : '소리 켜기');
      btn.title = enabled ? '소리 켜짐' : '소리 꺼짐';
      const verbose = el.startOverlay.contains(btn);
      btn.textContent = verbose
        ? enabled
          ? '🔊 소리 ON'
          : '🔇 소리 OFF'
        : enabled
          ? '🔊'
          : '🔇';
    }
  }

  function updateSpeedButtons(speed) {
    for (const btn of el.app.querySelectorAll('[data-toggle-speed]')) {
      btn.classList.toggle('is-fast', speed !== 'normal');
      btn.setAttribute('aria-label', speedTitle(speed));
      btn.title = speedTitle(speed);
      btn.textContent = el.startOverlay.contains(btn)
        ? `속도 ${SPEED_LABELS[speed]}`
        : SPEED_LABELS[speed];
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

    const pc = appModel.playerCount === 3 ? 3 : 2;
    const ruleCfg = appModel.ruleSettings?.[pc] || {
      presetId: 'standard',
      ruleName: '표준',
      rules: DEFAULT_RULES(pc),
    };
    const activeRules = ruleCfg.rules || DEFAULT_RULES(pc);
    const handCount = pc === 3 ? 7 : 10;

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
    const pcStats = stats.byPlayerCount?.[pc] || stats.byLevel;
    const levelCells = levels
      .map((lv) => {
        const rec = pcStats[lv] || { wins: 0, losses: 0, draws: 0 };
        return (
          `<div class="stats-lv-cell">` +
          `<span class="stats-lv-title">Lv.${lv} ${LEVEL_NAMES[lv]}</span>` +
          `<span class="stats-lv-rec">${rec.wins}승 ${rec.losses}패 ${rec.draws}무</span>` +
          `</div>`
        );
      })
      .join('');

    const balanceRowHtml =
      pc === 3
        ? `<div class="stats-balance-row stats-balance-row--3p">` +
          `<span>나 ${formatNyang(appModel.nyang[0])}</span>` +
          `<span>달토끼 ${formatNyang(appModel.nyang[1])}</span>` +
          `<span>별여우 ${formatNyang(appModel.nyang[2])}</span>` +
          `</div>`
        : `<div class="stats-balance-row">` +
          `<span>나 ${formatNyang(appModel.nyang[0])}</span>` +
          `<span>달토끼 ${formatNyang(appModel.nyang[1])}</span>` +
          `</div>`;

    const stakeNote =
      appModel.nextStakeMultiplier > 1
        ? ` · 다음 판 ×${appModel.nextStakeMultiplier}`
        : '';

    const seedNote =
      appModel.urlSeed !== null && !appModel.urlSeedConsumed
        ? ` · 시드 ${escapeHtml(appModel.urlSeed)}`
        : '';

    const anyActiveBankrupt = appModel.nyang.slice(0, pc).some((v) => v <= 0);
    const balanceResetNote = anyActiveBankrupt ? ' (새 게임 시 10만냥 초기화)' : '';

    const inProgPc = appModel.inProgressPlayerCount || 2;
    const inProgLabel = `${inProgPc}인 · 레벨 ${appModel.inProgressLevel} (${LEVEL_NAMES[appModel.inProgressLevel] || ''}) 진행 중`;

    const ctaHtml = appModel.hasInProgressGame
      ? `<button type="button" class="btn-primary start-cta" data-continue-game="1">` +
        `이어하기` +
        `<span class="start-cta-sub">${escapeHtml(inProgLabel)}</span>` +
        `</button>` +
        `<button type="button" class="btn-secondary start-cta" data-start-game="1">새 게임</button>`
      : `<button type="button" class="btn-primary start-cta" data-start-game="1">게임 시작</button>`;

    el.startOverlay.innerHTML =
      `<div class="start-top-bar">${speedButtonHtml(appModel.animSpeed, true)}${soundButtonHtml(appModel.soundEnabled, true)}</div>` +
      `<div class="start-inner">` +
      moonLogoSvg() +
      `<h1 class="start-title">달빛 맞고</h1>` +
      `<p class="start-sub">밤하늘 아래 컴퓨터와 겨루는 ${pc === 3 ? '3인 고스톱' : '한 판 맞고'}</p>` +
      `<div class="stats-card">` +
      balanceRowHtml +
      `<div class="stats-highlights">` +
      `<div class="stats-hl-box"><span class="stats-hl-label">현재 연승</span><span class="stats-hl-val">${stats.currentStreak}연승</span></div>` +
      `<div class="stats-hl-box"><span class="stats-hl-label">최고 연승</span><span class="stats-hl-val">${stats.bestStreak}연승</span></div>` +
      `<div class="stats-hl-box"><span class="stats-hl-label">최고 획득</span><span class="stats-hl-val">${formatNyang(stats.maxWinNyang)}</span></div>` +
      `</div>` +
      `<div class="stats-mode-tag">${pc}인 전적</div>` +
      `<div class="stats-level-grid">${levelCells}</div>` +
      `</div>` +
      `<div class="mode-picker">` +
      `<div class="level-picker-label">인원 선택</div>` +
      `<div class="mode-options">` +
      `<button type="button" class="mode-btn${pc === 2 ? ' is-selected' : ''}" data-select-players="2"><strong>2인 맞고</strong><span>달토끼와 1:1</span></button>` +
      `<button type="button" class="mode-btn${pc === 3 ? ' is-selected' : ''}" data-select-players="3"><strong>3인 고스톱</strong><span>달토끼 · 별여우</span></button>` +
      `</div>` +
      `</div>` +
      `<div class="level-picker">` +
      `<div class="level-picker-label">상대 실력 선택</div>` +
      `<div class="level-options">${levelButtons}</div>` +
      `</div>` +
      `<div class="settings-entry">` +
      `<button type="button" class="btn-secondary settings-open-btn" data-open-settings="1">게임 설정</button>` +
      `<div class="current-rule-label">현재 규칙: ${escapeHtml(ruleCfg.ruleName)}</div>` +
      `</div>` +
      `<div class="start-rules">점당 ${formatNyang(appModel.pointValue)} · 손패 ${handCount}장 · ${activeRules.winScore}점 나기${stakeNote}${balanceResetNote}${seedNote}</div>` +
      `<div class="start-actions">${ctaHtml}</div>` +
      `<button type="button" class="start-reset-btn" data-reset-records="1">기록 초기화</button>` +
      `<p class="start-credit">화투 그림: Marcus Richert (Louie Mantia, Jr. 원화 바탕) · ` +
      `<a href="https://commons.wikimedia.org/wiki/Category:SVG_Hwatu" target="_blank" rel="noopener">Wikimedia Commons</a> · ` +
      `<a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ko" target="_blank" rel="noopener">CC BY-SA 4.0</a></p>` +
      `</div>`;
  }

  function renderOpponentRowHtml(appModel, playerIdx, player, score, isCompact3p) {
    const specials = [];
    if (player.shakeCount > 0) specials.push(`흔들×${player.shakeCount}`);
    if (player.bombCount > 0) specials.push(`폭탄×${player.bombCount}`);
    if (player.ppukCount > 0) specials.push(`${player.ppukCount}뻑`);

    const name = getPlayerName(playerIdx);
    const levelBadge = isCompact3p
      ? ''
      : `<span class="badge badge--level">Lv.${appModel.roundLevel}</span>`;

    const handPillHtml =
      `<span class="opp-hand-pill" data-player-hand="${playerIdx}" title="${escapeHtml(name)} 남은 손패">` +
      `<span class="opp-hand-icon">${cardBackSvg()}</span>` +
      `<span>${player.hand.length}장</span>` +
      `</span>`;

    const controlsHtml = isCompact3p
      ? ''
      : speedButtonHtml(appModel.animSpeed, false) +
        soundButtonHtml(appModel.soundEnabled, false) +
        `<button type="button" class="ctrl-btn ctrl-btn--ghost" data-open-game-menu="1" title="게임 메뉴">메뉴</button>`;

    return (
      `<div class="info-primary">` +
      `<span class="player-name">${escapeHtml(name)}</span>` +
      levelBadge +
      `<span class="nyang-text">${formatNyang(appModel.nyang[playerIdx])}</span>` +
      `<span class="badge badge--score">${score}점</span>` +
      (player.goCount > 0 ? `<span class="badge badge--go">${player.goCount}고</span>` : '') +
      specials.map((s) => `<span class="badge badge--special">${s}</span>`).join('') +
      `</div>` +
      `<div class="info-right">${handPillHtml}${controlsHtml}</div>`
    );
  }

  function renderGame(appModel) {
    latestModel = appModel;
    const state = appModel.gameState;
    renderStartScreen(appModel);
    if (!state) {
      el.app.classList.remove('is-3p');
      el.topToolbar?.classList.add('hidden');
      el.opp2Block?.classList.add('hidden');
      renderModal(appModel);
      return;
    }

    const playerCount = state.players.length;
    const is3p = playerCount === 3;
    const rules = state.rules || DEFAULT_RULES(playerCount);

    el.app.classList.toggle('is-3p', is3p);
    el.topToolbar?.classList.toggle('hidden', !is3p);
    el.opp2Block?.classList.toggle('hidden', !is3p);

    if (is3p && el.topToolbar) {
      el.topToolbar.innerHTML =
        `<div class="top-toolbar-left">` +
        `<span class="top-toolbar-title">3인 고스톱 · Lv.${appModel.roundLevel}</span>` +
        `<button type="button" class="rule-chip-btn" data-open-round-rules="1" title="이번 판 규칙 보기">${escapeHtml(appModel.roundRuleName || '표준')}</button>` +
        `</div>` +
        `<div class="info-right">` +
        speedButtonHtml(appModel.animSpeed, false) +
        soundButtonHtml(appModel.soundEnabled, false) +
        `<button type="button" class="ctrl-btn ctrl-btn--ghost" data-open-game-menu="1" title="게임 메뉴">메뉴</button>` +
        `</div>`;
    }

    const me = state.players[0];
    const opp1 = state.players[1];
    const myScore = getBestBaseScore(me.captured, rules);
    const opp1Score = getBestBaseScore(opp1.captured, rules);
    const isMyTurn = state.phase !== 'ended' && state.currentPlayer === 0;
    const isOpp1Turn = state.phase !== 'ended' && state.currentPlayer === 1;

    // 1. Opponent 1 (달토끼) Info & Captured (never exposes opponent hand card IDs)
    el.oppInfo.classList.toggle('is-active', isOpp1Turn);
    el.oppInfo.innerHTML = renderOpponentRowHtml(appModel, 1, opp1, opp1Score, is3p);
    el.oppCaptured.innerHTML = renderCapturedZoneHtml(opp1.captured, { compact: is3p });

    // 2. Opponent 2 (별여우) in 3p mode
    if (is3p && el.opp2Info && el.opp2Captured) {
      const opp2 = state.players[2];
      const opp2Score = getBestBaseScore(opp2.captured, rules);
      const isOpp2Turn = state.phase !== 'ended' && state.currentPlayer === 2;
      el.opp2Info.classList.toggle('is-active', isOpp2Turn);
      el.opp2Info.innerHTML = renderOpponentRowHtml(appModel, 2, opp2, opp2Score, true);
      el.opp2Captured.innerHTML = renderCapturedZoneHtml(opp2.captured, { compact: true });
    }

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
    el.tableTop.innerHTML = split.top
      .map((p) => renderTablePileHtml(p, myMatchingMonths, playerCount))
      .join('');
    el.tableMidLeft.innerHTML = split.midLeft
      .map((p) => renderTablePileHtml(p, myMatchingMonths, playerCount))
      .join('');
    el.tableMidRight.innerHTML = split.midRight
      .map((p) => renderTablePileHtml(p, myMatchingMonths, playerCount))
      .join('');
    el.tableBottom.innerHTML = split.bottom
      .map((p) => renderTablePileHtml(p, myMatchingMonths, playerCount))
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
    el.myCaptured.innerHTML = renderCapturedZoneHtml(me.captured, { compact: false });

    // 5. My Info & Controls
    el.myInfo.classList.toggle('is-active', isMyTurn);
    const legal = appModel.myLegalActions;
    const canHumanAct =
      !appModel.isAnimating && isMyTurn && state.phase === 'play' && !appModel.autoPlay;

    const bombMonths = canHumanAct
      ? legal.filter((a) => a.type === 'bomb').map((a) => a.month)
      : [];
    const canFlip = canHumanAct && legal.some((a) => a.type === 'flip');

    const mySpecials = [];
    if (me.shakeCount > 0) mySpecials.push(`흔들×${me.shakeCount}`);
    if (me.bombCount > 0) mySpecials.push(`폭탄×${me.bombCount}`);
    if (me.ppukCount > 0) mySpecials.push(`${me.ppukCount}뻑`);
    if (rules.threePairs && me.hasThreePairs) mySpecials.push('세쌍×3');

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
          const tagHtml = canShake ? `<span class="hand-card-tag">흔들</span>` : '';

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

    // 2. Settings modal (opened from start screen)
    if (appModel.showSettings) {
      renderSettingsModal(appModel);
      return;
    }

    const state = appModel.gameState;
    if (!state || appModel.showStart || appModel.isAnimating) {
      el.modalLayer.classList.add('hidden');
      el.modalLayer.innerHTML = '';
      return;
    }

    // 3. Active round rules modal / Game menu modal
    if (appModel.showRoundRules) {
      renderRoundRulesModal(appModel);
      return;
    }
    if (appModel.showGameMenu) {
      renderGameMenuModal(appModel);
      return;
    }

    // 4. Captured full-view modal
    if (
      appModel.viewingCapturedPlayer !== null &&
      appModel.viewingCapturedPlayer >= 0 &&
      appModel.viewingCapturedPlayer < state.players.length
    ) {
      renderCapturedViewerModal(state, appModel.viewingCapturedPlayer);
      return;
    }

    // 5. Result modal (shown after animation ends, even if autoPlay was ON)
    if (state.phase === 'ended' && state.result) {
      renderResultModal(appModel);
      return;
    }

    // 6. Human interactive modals (hidden while autoPlay is ON)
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

  function renderSettingsModal(appModel) {
    const prevScroll = el.modalLayer.querySelector('.settings-body')?.scrollTop ?? 0;
    const pc = appModel.settingsPlayerCount === 3 ? 3 : 2;
    const cfg = appModel.ruleSettings?.[pc] || {
      presetId: 'standard',
      ruleName: '표준',
      rules: DEFAULT_RULES(pc),
    };
    const rules = cfg.rules || DEFAULT_RULES(pc);
    const customRules = Array.isArray(appModel.customRules) ? appModel.customRules : [];

    const pointButtonsHtml = VALID_POINT_VALUES.map((val) => {
      const selected = appModel.pointValue === val ? ' is-selected' : '';
      return `<button type="button" class="choice-pill${selected}" data-point-value="${val}">${formatNyang(val)}</button>`;
    }).join('');

    const customListHtml =
      customRules.length === 0
        ? `<div class="cap-viewer-empty">저장된 우리 집 규칙이 없습니다.</div>`
        : customRules
            .map((item) => {
              const isSelected = cfg.presetId === item.id;
              return (
                `<div class="custom-rule-item${isSelected ? ' is-selected' : ''}">` +
                `<div class="custom-rule-meta">` +
                `<span class="badge badge--level">${item.playerCount}인</span>` +
                `<span class="custom-rule-name">${escapeHtml(item.name)}</span>` +
                `</div>` +
                `<div class="custom-rule-actions">` +
                `<button type="button" class="ctrl-btn${isSelected ? ' ctrl-btn--auto is-on' : ''}" data-apply-custom-rule="${escapeHtml(item.id)}">${isSelected ? '적용 중' : '불러오기'}</button>` +
                `<button type="button" class="ctrl-btn ctrl-btn--ghost" data-delete-custom-rule="${escapeHtml(item.id)}">삭제</button>` +
                `</div>` +
                `</div>`
              );
            })
            .join('');

    const customMsgHtml = appModel.settingsMessage
      ? `<div class="custom-rule-msg">${escapeHtml(appModel.settingsMessage)}</div>`
      : '';

    const detailGroupsHtml = RULE_OPTION_GROUPS.map((group) => {
      const optsHtml = group.options
        .map((opt) => {
          const currentVal = rules[opt.key];
          const choicesHtml = opt.choices
            .map((choice, idx) => {
              const selected = currentVal === choice.value ? ' is-selected' : '';
              return `<button type="button" class="choice-pill${selected}" data-rule-key="${escapeHtml(opt.key)}" data-rule-choice-idx="${idx}">${escapeHtml(choice.label)}</button>`;
            })
            .join('');
          return (
            `<div class="rule-opt-card">` +
            `<div class="rule-opt-name">${escapeHtml(opt.name)}</div>` +
            `<div class="rule-opt-desc">${escapeHtml(opt.description)}</div>` +
            `<div class="rule-opt-choices">${choicesHtml}</div>` +
            `</div>`
          );
        })
        .join('');
      return (
        `<div class="rule-cat-block">` +
        `<div class="rule-cat-title">${escapeHtml(group.category)}</div>` +
        optsHtml +
        `</div>`
      );
    }).join('');

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card modal-card--settings">` +
      `<div class="settings-header">` +
      `<div class="settings-header-top">` +
      `<div class="modal-title">게임 설정</div>` +
      `<button type="button" class="ctrl-btn ctrl-btn--ghost" data-close-settings="1">닫기</button>` +
      `</div>` +
      `<div class="settings-pc-tabs">` +
      `<button type="button" class="settings-pc-tab${pc === 2 ? ' is-active' : ''}" data-settings-pc="2">2인 맞고 규칙</button>` +
      `<button type="button" class="settings-pc-tab${pc === 3 ? ' is-active' : ''}" data-settings-pc="3">3인 고스톱 규칙</button>` +
      `</div>` +
      `<div class="settings-active-row">` +
      `<span class="settings-active-name">현재 규칙: ${escapeHtml(cfg.ruleName)}</span>` +
      `<button type="button" class="ctrl-btn" data-reset-standard="1">표준으로</button>` +
      `</div>` +
      `<div class="settings-notice">설정 변경은 <strong>다음 새 판부터</strong> 적용됩니다. 진행 중인 판은 시작할 때의 규칙을 유지합니다.</div>` +
      `</div>` +
      `<div class="settings-body">` +
      `<div class="settings-section">` +
      `<div class="settings-section-title"><span>점당 금액</span><span class="settings-section-sub">공통 적용</span></div>` +
      `<div class="point-options">${pointButtonsHtml}</div>` +
      `</div>` +
      `<div class="settings-section">` +
      `<div class="settings-section-title"><span>우리 집 규칙</span><span class="settings-section-sub">${customRules.length}/${MAX_CUSTOM_RULES}</span></div>` +
      `<div class="custom-rule-form">` +
      `<input id="custom-rule-name-input" type="text" class="text-input" maxlength="20" placeholder="규칙 이름 입력 (예: 우리 집 규칙)" value="${escapeHtml(customRuleDraft)}" />` +
      `<button type="button" class="ctrl-btn" data-save-custom-rule="1">저장</button>` +
      `</div>` +
      customMsgHtml +
      `<div class="custom-rule-list">${customListHtml}</div>` +
      `</div>` +
      `<div class="settings-section">` +
      `<div class="settings-section-title"><span>지역 규칙</span><span class="settings-section-sub">${pc}인 기본값 바탕</span></div>` +
      `<div class="preset-disclaimer">${escapeHtml(PRESET_DISCLAIMER)}</div>` +
      `<input id="preset-search-input" type="search" class="text-input preset-search" placeholder="지역·이름·규칙 검색 (예: 경상, 부산, 특피)" value="${escapeHtml(presetSearchQuery)}" />` +
      `<div id="preset-list" class="preset-list">${renderPresetListHtml(presetSearchQuery, cfg.presetId)}</div>` +
      `</div>` +
      `<div class="settings-section">` +
      `<div class="settings-section-title"><span>세부 규칙</span><span class="settings-section-sub">변경 시 '직접 설정'</span></div>` +
      detailGroupsHtml +
      `</div>` +
      `</div>` +
      `<div class="modal-btn-row" style="margin-top:8px;flex:0 0 auto">` +
      `<button type="button" class="btn-primary" data-close-settings="1">완료</button>` +
      `</div>` +
      `</div>`;

    const bodyEl = el.modalLayer.querySelector('.settings-body');
    if (bodyEl) {
      bodyEl.scrollTop = prevScroll;
    }
  }

  function renderGameMenuModal(appModel) {
    const state = appModel.gameState;
    const pc = state.players.length;
    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">게임 메뉴</div>` +
      `<p class="modal-sub">${pc === 3 ? '3인 고스톱' : '2인 맞고'} · 레벨 ${appModel.roundLevel} (${LEVEL_NAMES[appModel.roundLevel] || ''}) · ${escapeHtml(appModel.roundRuleName || '표준')}</p>` +
      `<div class="game-menu-actions">` +
      `<button type="button" class="btn-secondary" data-open-round-rules="1">이번 판 규칙 보기</button>` +
      `<button type="button" class="btn-secondary" data-go-start-menu="1">처음 화면으로</button>` +
      `<button type="button" class="btn-primary" data-close-game-menu="1">계속하기</button>` +
      `</div>` +
      `</div>`;
  }

  function renderRoundRulesModal(appModel) {
    const state = appModel.gameState;
    const pc = state.players.length;
    const rules = state.rules || DEFAULT_RULES(pc);
    const defaults = DEFAULT_RULES(pc);

    const groupsHtml = RULE_OPTION_GROUPS.map((group) => {
      const rowsHtml = group.options
        .map((opt) => {
          const val = rules[opt.key];
          const isModified = val !== defaults[opt.key];
          return (
            `<div class="round-rule-row${isModified ? ' is-modified' : ''}">` +
            `<span class="round-rule-key">${escapeHtml(opt.name)}</span>` +
            `<span class="round-rule-val">${escapeHtml(getChoiceLabel(opt, val))}</span>` +
            `</div>`
          );
        })
        .join('');
      return (
        `<div class="rule-cat-block">` +
        `<div class="rule-cat-title">${escapeHtml(group.category)}</div>` +
        rowsHtml +
        `</div>`
      );
    }).join('');

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card modal-card--settings">` +
      `<div class="settings-header">` +
      `<div class="settings-header-top">` +
      `<div class="modal-title">이번 판 규칙</div>` +
      `<button type="button" class="ctrl-btn ctrl-btn--ghost" data-close-round-rules="1">닫기</button>` +
      `</div>` +
      `<div class="round-rules-meta">` +
      `<span class="chip">${pc === 3 ? '3인 고스톱' : '2인 맞고'}</span>` +
      `<span class="chip">${escapeHtml(appModel.roundRuleName || '표준')}</span>` +
      `<span class="chip">점당 ${formatNyang(state.pointValue)}</span>` +
      `</div>` +
      `</div>` +
      `<div class="settings-body">${groupsHtml}</div>` +
      `<div class="modal-btn-row" style="margin-top:8px;flex:0 0 auto">` +
      `<button type="button" class="btn-secondary" data-back-to-game-menu="1">메뉴로</button>` +
      `<button type="button" class="btn-primary" data-close-round-rules="1">닫기</button>` +
      `</div>` +
      `</div>`;
  }

  function renderForfeitConfirmModal(appModel) {
    const lv = appModel.inProgressLevel ?? appModel.roundLevel;
    const lvName = LEVEL_NAMES[lv] || '';
    const pc = appModel.inProgressPlayerCount || 2;
    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">새 게임을 시작할까요?</div>` +
      `<p class="modal-sub">진행 중인 판(<strong>${pc}인 · 레벨 ${lv} ${lvName}</strong>)을 포기하면 해당 전적에 <strong>1패</strong>가 기록되고 연승이 초기화됩니다.<br/>(보유 냥은 변하지 않습니다)</p>` +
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
      `<p class="modal-sub">인원·레벨별 승·패·나가리, 연승, 최고 획득 냥, 보유 냥 및 진행 중인 판이 모두 초기 상태로 돌아갑니다.<br/>(규칙 설정은 유지됩니다)</p>` +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-secondary" data-confirm-action="cancel">취소</button>` +
      `<button type="button" class="btn-danger" data-confirm-action="resetRecords">초기화</button>` +
      `</div>` +
      `</div>`;
  }

  function renderCapturedViewerModal(state, playerIdx) {
    const player = state.players[playerIdx];
    const groups = groupCaptured(player.captured);
    const ownerTitle =
      playerIdx === 0 ? '내 먹은 패' : `${getPlayerName(playerIdx)} 먹은 패`;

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
      `<div class="modal-title">${escapeHtml(ownerTitle)} (${player.captured.length}장)</div>` +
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
    const playerCount = state.players.length;
    const rules = state.rules || DEFAULT_RULES(playerCount);
    const me = state.players[0];
    const best = getBestBreakdown(me.captured, rules);

    const chips = [];
    if (best.gwang > 0) chips.push(`광 ${best.gwang}점`);
    if (best.yeol > 0) chips.push(`열끗 ${best.yeol}점`);
    if (best.godori > 0) chips.push(`고도리 ${best.godori}점`);
    if (best.tti > 0) chips.push(`띠 ${best.tti}점`);
    if (best.hongdan > 0) chips.push(`홍단 ${best.hongdan}점`);
    if (best.cheongdan > 0) chips.push(`청단 ${best.cheongdan}점`);
    if (best.chodan > 0) chips.push(`초단 ${best.chodan}점`);
    if (best.pi > 0) chips.push(`피 ${best.pi}점`);
    if (best.teukpi > 0) chips.push(`특피 ${best.teukpi}점`);

    const nextGo = me.goCount + 1;
    const goBonusText =
      nextGo >= 3 ? `고 (${nextGo}고 · ×${2 ** (nextGo - 2)})` : `고 (${nextGo}고)`;

    let oppSummary;
    if (playerCount === 3) {
      const s1 = getBestBaseScore(state.players[1].captured, rules);
      const s2 = getBestBaseScore(state.players[2].captured, rules);
      oppSummary = `달토끼 ${s1}점(${state.players[1].hand.length}장) · 별여우 ${s2}점(${state.players[2].hand.length}장)`;
    } else {
      const opp = state.players[1];
      const oppScore = getBestBaseScore(opp.captured, rules);
      oppSummary = `상대 현재 점수: ${oppScore}점 · 남은 손패 ${opp.hand.length}장`;
    }

    const nagariBtnHtml = rules.nagariDeclare
      ? `<button type="button" class="btn-secondary" data-gostop="nagari">나가리</button>`
      : '';

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="modal-title">고 / 스톱</div>` +
      `<div class="gostop-score-box">` +
      `<div class="gostop-score-big">${best.baseScore}점${me.goCount > 0 ? ` + ${me.goCount}고` : ''}</div>` +
      `<div class="gostop-chips">${chips.map((c) => `<span class="chip">${c}</span>`).join('')}</div>` +
      `</div>` +
      `<p class="modal-sub">${escapeHtml(oppSummary)}</p>` +
      `<div class="modal-btn-row">` +
      `<button type="button" class="btn-danger" data-gostop="go">${goBonusText}</button>` +
      `<button type="button" class="btn-primary" data-gostop="stop">스톱</button>` +
      nagariBtnHtml +
      `</div>` +
      `</div>`;
  }

  function renderResultModal(appModel) {
    const state = appModel.gameState;
    const result = state.result;
    const playerCount = state.players.length;
    const is3p = playerCount === 3;
    const rules = state.rules || DEFAULT_RULES(playerCount);
    const isNagari = result.reason === 'nagari';
    const myWin = result.winner === 0;
    const winnerName = result.winner !== null && result.winner !== undefined
      ? getPlayerName(result.winner)
      : '';
    const isBankrupt = appModel.nyang.slice(0, playerCount).some((v) => v <= 0);

    let outcomeClass = 'result-outcome--draw';
    let outcomeText = '나가리';
    let subText;

    if (isNagari) {
      if (result.declaredBy !== null && result.declaredBy !== undefined) {
        subText = `${getPlayerName(result.declaredBy)}님이 나가리를 선언했습니다. 다음 판 배수 ×${result.nextStakeMultiplier}`;
      } else {
        subText = `모두 패가 끝났습니다. 다음 판 배수 ×${result.nextStakeMultiplier}`;
      }
    } else {
      outcomeClass = myWin ? 'result-outcome--win' : 'result-outcome--lose';
      outcomeText = myWin ? '승리!' : is3p ? `${winnerName} 승리` : '패배';
      if (result.reason === 'chongtong') {
        subText = myWin
          ? '총통으로 즉시 승리했습니다!'
          : `${winnerName}님이 총통으로 즉시 승리했습니다.`;
      } else if (result.reason === 'threePpuk') {
        subText = myWin
          ? '3뻑으로 즉시 승리했습니다!'
          : `${winnerName}님이 3뻑으로 즉시 승리했습니다.`;
      } else if (result.autoStop) {
        subText = myWin
          ? '마지막 패로 자동 스톱 승리!'
          : `${winnerName}님이 마지막 패로 자동 스톱했습니다.`;
      } else {
        subText = myWin
          ? '스톱으로 판을 가져왔습니다.'
          : `${winnerName}님이 스톱을 선언했습니다.`;
      }
    }

    // Winner score breakdown (in 3p, result.breakdown is an ARRAY -> use result.winnerBreakdown!)
    const wb =
      result.winnerBreakdown || (!Array.isArray(result.breakdown) ? result.breakdown : null);

    let breakdownHtml = '';
    if (!isNagari && result.reason === 'stop' && wb && wb.counts) {
      const danParts = [];
      if (wb.hongdan > 0) danParts.push(`홍단 ${wb.hongdan}`);
      if (wb.cheongdan > 0) danParts.push(`청단 ${wb.cheongdan}`);
      if (wb.chodan > 0) danParts.push(`초단 ${wb.chodan}`);
      const danTotal = wb.hongdan + wb.cheongdan + wb.chodan;

      const specialNotes = [];
      if (wb.gukjinAs === 'pi') specialNotes.push('국진 쌍피 적용');
      else if (wb.gukjinAs === 'yeol') specialNotes.push('국진 열끗 적용');
      if (Array.isArray(wb.ssangpiYeolIds) && wb.ssangpiYeolIds.length > 0) {
        specialNotes.push('5·7월 열끗 쌍피 적용');
      }

      const rows = [
        ['광', `${wb.counts.gwang}장`, `${wb.gwang}점`],
        ['열끗', `${wb.counts.yeol}장`, `${wb.yeol}점`],
        ['고도리', wb.godori > 0 ? '달성' : '-', `${wb.godori}점`],
        ['띠', `${wb.counts.tti}장`, `${wb.tti}점`],
        ['단', danParts.length > 0 ? danParts.join(' · ') : '-', `${danTotal}점`],
        ['피', `${wb.counts.pi}피`, `${wb.pi}점`],
      ];
      if (wb.teukpi > 0 || rules.teukpi) {
        rows.push(['특피', wb.teukpi > 0 ? '달성' : '-', `${wb.teukpi || 0}점`]);
      }
      rows.push([
        '고 보너스',
        result.goCount > 0 ? `${result.goCount}고` : '-',
        `+${result.goCount}점`,
      ]);

      const titleLabel = myWin ? '내 점수 내역' : `${winnerName} 점수 내역`;
      breakdownHtml =
        `<table class="result-table"><thead><tr><th colspan="2" style="color:var(--gold);padding-bottom:6px">${escapeHtml(titleLabel)}</th></tr></thead><tbody>` +
        rows
          .map(
            ([label, detail, pts]) =>
              `<tr><th>${label} <span style="opacity:0.75;font-weight:400">(${detail})</span></th><td>${pts}</td></tr>`,
          )
          .join('') +
        `</tbody></table>` +
        (specialNotes.length > 0
          ? `<div class="result-balances">(${escapeHtml(specialNotes.join(' · '))})</div>`
          : '');
    } else if (!isNagari && (result.reason === 'chongtong' || result.reason === 'threePpuk')) {
      const specialLabel = result.reason === 'chongtong' ? '총통 기본 점수' : '3뻑 기본 점수';
      breakdownHtml =
        `<table class="result-table"><tbody>` +
        `<tr><th>${specialLabel}</th><td>${result.baseScore}점</td></tr>` +
        `</tbody></table>`;
    }

    // Multipliers & Per-loser breakdown
    let multHtml = '';
    if (!isNagari && !is3p) {
      const mults = Array.isArray(result.multipliers) ? result.multipliers : [];
      multHtml =
        `<div class="result-mult-row">` +
        (mults.length > 0
          ? mults
              .map(
                (m) =>
                  `<span class="chip chip--mult">${escapeHtml(formatMultiplierChip(m))}</span>`,
              )
              .join('')
          : `<span class="chip">추가 배수 없음 (×1)</span>`) +
        `</div>`;
    } else if (!isNagari && is3p && Array.isArray(result.perLoser) && result.perLoser.length > 0) {
      const perLoserRows = result.perLoser
        .map((entry) => {
          const lname = getPlayerName(entry.player);
          const multChips =
            Array.isArray(entry.multipliers) && entry.multipliers.length > 0
              ? entry.multipliers
                  .map(
                    (m) =>
                      `<span class="chip chip--mult">${escapeHtml(formatMultiplierChip(m))}</span>`,
                  )
                  .join('')
              : `<span class="chip">×1</span>`;
          const paidNote =
            result.gobakPayer !== null && result.gobakPayer !== undefined
              ? entry.player === result.gobakPayer
                ? `고박 대납 ${formatNyang(entry.paidAmount)}`
                : '고박 면제 (0냥)'
              : formatNyang(entry.money);

          return (
            `<div class="per-loser-row">` +
            `<div class="per-loser-top">` +
            `<span>${escapeHtml(lname)} (${entry.finalScore}점)</span>` +
            `<span>${escapeHtml(paidNote)}</span>` +
            `</div>` +
            `<div class="per-loser-chips">${multChips}</div>` +
            `</div>`
          );
        })
        .join('');

      const gobakBannerHtml =
        result.gobakPayer !== null && result.gobakPayer !== undefined
          ? `<div class="gobak-banner">고박 대납: ${escapeHtml(getPlayerName(result.gobakPayer))}님이 다른 패자 몫까지 합계 ${formatNyang(result.money)} 지불</div>`
          : '';

      multHtml =
        `<div class="per-loser-box">` +
        `<div class="result-sub-heading">패자별 배수 · 정산</div>` +
        perLoserRows +
        gobakBannerHtml +
        `</div>`;
    }

    // Immediate side payments (shown even on nagari!)
    const sidePayments =
      Array.isArray(result.sidePayments) && result.sidePayments.length === playerCount
        ? result.sidePayments
        : null;
    const hasSidePayments = Boolean(sidePayments && sidePayments.some((v) => v !== 0));
    const sidePaymentsHtml = hasSidePayments
      ? `<div class="side-payment-box">` +
        `<div class="result-sub-heading">즉시 보상 (첫뻑 · 첫 손패 피)</div>` +
        sidePayments
          .map((amt, idx) => {
            const cls = amt > 0 ? 'result-money-win' : amt < 0 ? 'result-money-lose' : '';
            return (
              `<div class="payment-row">` +
              `<span>${escapeHtml(getPlayerName(idx))}</span>` +
              `<span class="${cls}" style="font-weight:800">${formatSignedNyang(amt)}</span>` +
              `</div>`
            );
          })
          .join('') +
        `</div>`
      : '';

    // Actual payments & balances per player
    const expectedPayments =
      Array.isArray(result.payments) && result.payments.length === playerCount
        ? result.payments
        : isNagari
          ? Array(playerCount).fill(0)
          : [myWin ? result.money : -result.money, myWin ? -result.money : result.money];

    const actualPayments =
      Array.isArray(appModel.lastPayments) && appModel.lastPayments.length === playerCount
        ? appModel.lastPayments
        : is3p
          ? expectedPayments
          : isNagari
            ? expectedPayments
            : [
                myWin ? appModel.lastTransfer : -appModel.lastTransfer,
                myWin ? -appModel.lastTransfer : appModel.lastTransfer,
              ];

    const anyCapped = actualPayments.some(
      (actual, idx) => Math.abs(actual) < Math.abs(expectedPayments[idx]),
    );

    const paymentRowsHtml = actualPayments
      .map((delta, idx) => {
        const cls = delta > 0 ? 'result-money-win' : delta < 0 ? 'result-money-lose' : '';
        return (
          `<div class="payment-row">` +
          `<span>${escapeHtml(getPlayerName(idx))}</span>` +
          `<span class="payment-row-right">` +
          `<span class="${cls}">${formatSignedNyang(delta)}</span>` +
          `<span class="payment-bal">(${formatNyang(appModel.nyang[idx])})</span>` +
          `</span>` +
          `</div>`
        );
      })
      .join('');

    const finalScoreText = isNagari
      ? '-'
      : is3p
        ? `합계 ${result.finalScore}점`
        : `${result.finalScore}점 (×${result.totalMultiplier})`;

    let bankruptMsg = '';
    if (isBankrupt) {
      if (appModel.nyang[0] <= 0) {
        bankruptMsg = '보유 냥이 바닥났습니다.';
      } else {
        const bankruptNames = [];
        for (let i = 1; i < playerCount; i += 1) {
          if (appModel.nyang[i] <= 0) bankruptNames.push(getPlayerName(i));
        }
        bankruptMsg = `${bankruptNames.join(', ')}님이 파산했습니다!`;
      }
    }
    const bankruptHtml = bankruptMsg
      ? `<div class="bankrupt-notice">${escapeHtml(bankruptMsg)}</div>`
      : '';

    const buttonHtml = isBankrupt
      ? `<button type="button" class="btn-primary" data-reset-match="1">처음부터</button>`
      : `<button type="button" class="ctrl-btn ctrl-btn--auto result-auto-btn${appModel.autoPlay ? ' is-on' : ''}" data-toggle-auto="1" aria-pressed="${appModel.autoPlay}">${autoLabel(appModel.autoPlay)}</button>` +
        `<button type="button" class="btn-primary" data-next-round="1">다음 판</button>`;

    el.modalLayer.classList.remove('hidden');
    el.modalLayer.innerHTML =
      `<div class="modal-card">` +
      `<div class="result-outcome ${outcomeClass}">${escapeHtml(outcomeText)}</div>` +
      `<p class="modal-sub">${escapeHtml(subText)}</p>` +
      breakdownHtml +
      multHtml +
      sidePaymentsHtml +
      `<div class="result-summary">` +
      `<div class="result-summary-line"><span>최종 점수</span><span>${escapeHtml(finalScoreText)}</span></div>` +
      paymentRowsHtml +
      (anyCapped ? `<div class="result-balances">(보유 한도 적용)</div>` : '') +
      `</div>` +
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
