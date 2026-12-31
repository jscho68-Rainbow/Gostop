import { createGame, applyAction, getLegalActions } from '../engine.js';
import { chooseAction, makeView } from '../ai.js';
import { getCard } from '../cards.js';
import { createView } from './view.js';
import { createStore } from './store.js';
import { createSoundEngine } from './sound.js';
import { SPEED_SCALES, buildAnimationPlan, createAnimator } from './anim.js';

const OPPONENT_DELAY_MS = 450;
const AUTO_PLAYER_DELAY_MS = 350;

function parseUrlSeed() {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('seed');
    if (raw === null || raw.trim() === '') return null;
    const trimmed = raw.trim();
    if (/^-?\d+$/.test(trimmed)) {
      return Number.parseInt(trimmed, 10);
    }
    return trimmed;
  } catch {
    return null;
  }
}

function generateFreshSeed() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] || 1;
  }
  return Math.floor(Math.random() * 0xffffffff) + 1;
}

const store = createStore();
const initialSaved = store.getData();
const sound = createSoundEngine({ initialEnabled: initialSaved.soundEnabled });

// Unlock WebAudio lazily after the first user gesture
function unlockSoundOnGesture() {
  sound.unlock();
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', unlockSoundOnGesture, { passive: true });
  document.addEventListener('keydown', unlockSoundOnGesture, { passive: true });
}

const initialActive = store.getActiveGame();

const model = {
  showStart: true,
  showSettings: false,
  settingsPlayerCount: initialSaved.playerCount,
  settingsMessage: '',
  showGameMenu: false,
  showRoundRules: false,
  selectedLevel: initialSaved.selectedLevel,
  playerCount: initialSaved.playerCount,
  pointValue: initialSaved.pointValue,
  ruleSettings: initialSaved.ruleSettings,
  customRules: initialSaved.customRules,
  roundLevel: initialSaved.selectedLevel,
  roundPlayerCount: initialSaved.playerCount,
  roundRuleName: initialActive?.ruleName || initialSaved.ruleSettings[initialSaved.playerCount]?.ruleName || '표준',
  autoPlay: false,
  soundEnabled: initialSaved.soundEnabled,
  animSpeed: initialSaved.animSpeed,
  nyang: initialSaved.nyang,
  nextFirstPlayer: initialSaved.nextFirstPlayer,
  nextStakeMultiplier: initialSaved.nextStakeMultiplier,
  stats: initialSaved.stats,
  hasInProgressGame: store.hasInProgressGame(),
  inProgressLevel: initialActive?.aiLevel ?? null,
  inProgressPlayerCount: initialActive?.state?.players?.length ?? null,
  urlSeed: parseUrlSeed(),
  urlSeedConsumed: false,
  gameState: null,
  myLegalActions: [],
  pendingShakeCardId: null,
  viewingCapturedPlayer: null,
  confirmDialog: null,
  lastTransfer: 0,
  lastPayments: null,
  isAnimating: false,
  hint: null,
};

let aiTimerId = null;

function clearScheduledTurn() {
  if (aiTimerId !== null) {
    clearTimeout(aiTimerId);
    aiTimerId = null;
  }
}

function syncModelFromStore() {
  const saved = store.getData();
  model.selectedLevel = saved.selectedLevel;
  model.playerCount = saved.playerCount;
  model.pointValue = saved.pointValue;
  model.ruleSettings = saved.ruleSettings;
  model.customRules = saved.customRules;
  model.soundEnabled = saved.soundEnabled;
  model.animSpeed = saved.animSpeed;
  model.nyang = saved.nyang;
  model.nextFirstPlayer = saved.nextFirstPlayer;
  model.nextStakeMultiplier = saved.nextStakeMultiplier;
  model.stats = saved.stats;
  model.hasInProgressGame = store.hasInProgressGame();
  const active = store.getActiveGame();
  model.inProgressLevel = active?.aiLevel ?? null;
  model.inProgressPlayerCount = active?.state?.players?.length ?? null;
  if (active) {
    model.lastTransfer = active.lastTransfer;
    model.lastPayments = active.lastPayments ?? null;
    if (active.ruleName) {
      model.roundRuleName = active.ruleName;
    }
  }
}

function syncLegalActions() {
  if (!model.gameState || model.gameState.phase === 'ended') {
    model.myLegalActions = [];
    return;
  }
  if (model.gameState.currentPlayer === 0) {
    model.myLegalActions = getLegalActions(model.gameState);
  } else {
    model.myLegalActions = [];
  }
}

function playEndOutcomeSound(result) {
  if (!result || result.reason === 'nagari') return;
  if (result.winner === 0) sound.play('win');
  else if (result.winner !== null && result.winner !== undefined) sound.play('lose');
}

function scheduleAutomatedTurnIfNeeded() {
  clearScheduledTurn();
  const state = model.gameState;
  if (
    !state ||
    model.showStart ||
    model.showSettings ||
    model.showGameMenu ||
    model.showRoundRules ||
    model.isAnimating ||
    model.viewingCapturedPlayer !== null ||
    model.confirmDialog !== null ||
    state.phase === 'ended'
  ) {
    return;
  }

  const isOpponentTurn = state.currentPlayer !== 0;
  const isAutoHumanTurn = state.currentPlayer === 0 && model.autoPlay;

  if (!isOpponentTurn && !isAutoHumanTurn) {
    return;
  }

  const baseDelay = isOpponentTurn ? OPPONENT_DELAY_MS : AUTO_PLAYER_DELAY_MS;
  const delay = Math.round(baseDelay * SPEED_SCALES[model.animSpeed]);
  aiTimerId = setTimeout(() => {
    aiTimerId = null;
    runAutomatedStep();
  }, delay);
}

function describeHint(safeView, action) {
  if (action.type === 'go') return '추천: 고 — 점수를 더 노려 볼 만합니다.';
  if (action.type === 'stop') return '추천: 스톱 — 지금 끝내는 편이 안전합니다.';
  if (action.type === 'nagari') return '추천: 나가리 — 승자 없이 다음 판 배수를 2배로 넘깁니다.';
  if (action.type === 'chooseMatch') return '추천 표시한 패를 먹는 것이 좋습니다.';
  if (action.type === 'bomb') return `추천: ${action.month}월 폭탄`;
  if (action.type === 'flip') return '추천: 손패를 아끼고 뒤집기만';
  const card = getCard(action.cardId);
  if (card.isBonus) return '추천: 보너스패 — 먼저 챙기고 한 장을 더 받습니다.';
  if (action.shake) return `추천: ${card.month}월 패를 흔들고 내기`;
  const matches = safeView.table.some((pile) => pile.month === card.month);
  return matches
    ? `추천: ${card.month}월 패 — 바닥의 짝을 먹습니다.`
    : `추천: ${card.month}월 패 — 지금 내놓기에 손해가 적습니다.`;
}

function runAutomatedStep() {
  const state = model.gameState;
  if (
    !state ||
    model.showStart ||
    model.showSettings ||
    model.showGameMenu ||
    model.showRoundRules ||
    model.isAnimating ||
    model.viewingCapturedPlayer !== null ||
    model.confirmDialog !== null ||
    state.phase === 'ended'
  ) {
    return;
  }

  const playerIdx = state.currentPlayer;
  if (playerIdx === 0 && !model.autoPlay) {
    return;
  }

  const level = playerIdx !== 0 ? model.roundLevel : 2;
  const safeView = makeView(state, playerIdx);
  const action = chooseAction(safeView, level, Math.random);
  executeAction(action);
}

async function executeAction(action) {
  const prevState = model.gameState;
  if (!prevState || prevState.phase === 'ended' || model.isAnimating) return;

  clearScheduledTurn();
  model.pendingShakeCardId = null;
  model.viewingCapturedPlayer = null;
  model.showGameMenu = false;
  model.showRoundRules = false;

  // Capture DOM coordinates BEFORE state updates
  const positions = animator.capturePositions();

  // Compute next state immediately and persist before animation starts
  const { state: nextState, events } = applyAction(prevState, action);
  model.gameState = nextState;
  store.updateActiveGameState(nextState);

  if (nextState.phase === 'ended') {
    store.settleActiveGame();
  }
  syncModelFromStore();

  const plan = buildAnimationPlan(events, {
    reducedMotion: animator.isReducedMotion(),
    speed: model.animSpeed,
    pointValue: prevState.pointValue,
    playerCount: prevState.players.length,
  });

  model.isAnimating = true;
  view.setInputLocked(true);

  const animResult = await animator.runPlan(plan, {
    positions,
    prevState,
    onScoreUpdate() {
      // Update board & scores at the scoreUpdate step while keeping modals suppressed
      view.render(model);
    },
  });

  if (animResult.cancelled) {
    return;
  }

  model.isAnimating = false;
  syncLegalActions();
  view.render(model);

  if (nextState.phase === 'ended' && nextState.result) {
    playEndOutcomeSound(nextState.result);
  }

  scheduleAutomatedTurnIfNeeded();
}

async function startNewRound() {
  animator.cancel();
  clearScheduledTurn();
  model.pendingShakeCardId = null;
  model.viewingCapturedPlayer = null;
  model.confirmDialog = null;
  model.showGameMenu = false;
  model.showRoundRules = false;
  model.lastTransfer = 0;
  model.lastPayments = null;

  const playerCount = model.roundPlayerCount === 3 ? 3 : 2;

  // Carry over saved nyang; reset to 100,000 each only if any participating side is 0
  store.prepareNewGameNyang(playerCount);
  syncModelFromStore();

  let seed;
  if (model.urlSeed !== null && !model.urlSeedConsumed) {
    seed = model.urlSeed;
    model.urlSeedConsumed = true;
  } else {
    seed = generateFreshSeed();
  }

  const ruleCfg = store.getRuleConfig(playerCount);
  model.roundRuleName = ruleCfg.ruleName;

  const firstPlayer = model.nextFirstPlayer < playerCount ? model.nextFirstPlayer : 0;

  const gameState = createGame({
    seed,
    players: playerCount,
    firstPlayer,
    stakeMultiplier: model.nextStakeMultiplier,
    pointValue: model.pointValue,
    rules: ruleCfg.rules,
  });

  model.gameState = gameState;
  store.startRound({
    state: gameState,
    aiLevel: model.roundLevel,
    ruleName: ruleCfg.ruleName,
  });

  if (gameState.phase === 'ended') {
    store.settleActiveGame();
  }
  syncModelFromStore();

  model.isAnimating = true;
  view.showToast('');
  view.render(model);

  const positions = animator.capturePositions();
  const dealResult = await animator.runDeal({
    positions,
    speed: model.animSpeed,
    playerCount,
  });
  if (dealResult.cancelled) {
    return;
  }

  // Opening reward events (e.g. openingPiReward) announced right after dealing
  if (Array.isArray(gameState.openingEvents) && gameState.openingEvents.length > 0) {
    const openPlan = buildAnimationPlan(gameState.openingEvents, {
      reducedMotion: animator.isReducedMotion(),
      speed: model.animSpeed,
      pointValue: gameState.pointValue,
      playerCount,
    });
    const openRes = await animator.runPlan(openPlan, { positions });
    if (openRes.cancelled) {
      return;
    }
  }

  // If immediate chongtong win occurred on deal, play chongtong callout
  if (gameState.phase === 'ended' && gameState.result?.reason === 'chongtong') {
    const ctPlan = buildAnimationPlan([{ type: 'gameEnded', result: gameState.result }], {
      reducedMotion: animator.isReducedMotion(),
      speed: model.animSpeed,
      pointValue: gameState.pointValue,
      playerCount,
    });
    const ctRes = await animator.runPlan(ctPlan, { positions });
    if (ctRes.cancelled) {
      return;
    }
  }

  model.isAnimating = false;
  syncLegalActions();
  view.render(model);

  if (gameState.phase === 'ended' && gameState.result) {
    playEndOutcomeSound(gameState.result);
  }

  scheduleAutomatedTurnIfNeeded();
}

function beginNewGameFromMenu() {
  model.showStart = false;
  model.showSettings = false;
  model.autoPlay = false;
  model.roundLevel = model.selectedLevel;
  model.roundPlayerCount = model.playerCount;
  startNewRound();
}

const view = createView({
  onSelectPlayerCount(count) {
    store.setPlayerCount(count);
    syncModelFromStore();
    model.settingsPlayerCount = model.playerCount;
    view.render(model);
  },

  onSelectLevel(level) {
    store.setSelectedLevel(level);
    syncModelFromStore();
    view.render(model);
  },

  onToggleSound() {
    sound.unlock();
    const next = !model.soundEnabled;
    sound.setEnabled(next);
    store.setSoundEnabled(next);
    syncModelFromStore();
    if (model.isAnimating) {
      view.updateSoundButtons(next);
    } else {
      view.render(model);
    }
  },

  onToggleSpeed() {
    const next = { normal: 'slow', slow: 'fast', fast: 'normal' }[model.animSpeed];
    store.setAnimSpeed(next);
    syncModelFromStore();
    if (model.isAnimating) {
      view.updateSpeedButtons(next);
    } else {
      view.render(model);
    }
  },

  onOpenSettings() {
    model.settingsPlayerCount = model.playerCount;
    model.settingsMessage = '';
    model.showSettings = true;
    view.render(model);
  },

  onCloseSettings() {
    model.showSettings = false;
    model.settingsMessage = '';
    view.render(model);
  },

  onSwitchSettingsPlayerCount(count) {
    if (count !== 2 && count !== 3) return;
    model.settingsPlayerCount = count;
    model.settingsMessage = '';
    store.setPlayerCount(count);
    syncModelFromStore();
    view.render(model);
  },

  onSelectPointValue(value) {
    store.setPointValue(value);
    model.settingsMessage = '';
    syncModelFromStore();
    view.render(model);
  },

  onApplyPreset(presetId) {
    store.applyPreset(model.settingsPlayerCount, presetId);
    model.settingsMessage = '';
    syncModelFromStore();
    view.render(model);
  },

  onChangeRuleOption(key, value) {
    store.setRuleOption(model.settingsPlayerCount, key, value);
    model.settingsMessage = '';
    syncModelFromStore();
    view.render(model);
  },

  onResetRulesToStandard() {
    store.resetRulesToStandard(model.settingsPlayerCount);
    model.settingsMessage = '';
    syncModelFromStore();
    view.render(model);
  },

  onSaveCustomRule(name) {
    const res = store.saveCustomRule({
      name,
      playerCount: model.settingsPlayerCount,
    });
    if (!res.ok) {
      model.settingsMessage =
        res.reason === 'limit'
          ? '우리 집 규칙은 최대 5개까지 저장할 수 있습니다. 기존 규칙을 삭제한 뒤 저장하세요.'
          : '규칙 이름을 입력하세요.';
      view.render(model);
      return false;
    }
    model.settingsMessage = `'${res.item.name}' 규칙을 저장했습니다.`;
    syncModelFromStore();
    view.render(model);
    return true;
  },

  onApplyCustomRule(customId) {
    store.applyCustomRule(model.settingsPlayerCount, customId);
    model.settingsMessage = '';
    syncModelFromStore();
    view.render(model);
  },

  onDeleteCustomRule(customId) {
    store.deleteCustomRule(customId);
    model.settingsMessage = '';
    syncModelFromStore();
    view.render(model);
  },

  onContinueGame() {
    animator.cancel();
    clearScheduledTurn();
    const active = store.getActiveGame();
    if (!active || !store.hasInProgressGame()) {
      syncModelFromStore();
      view.render(model);
      return;
    }

    model.isAnimating = false;
    model.showStart = false;
    model.showSettings = false;
    model.showGameMenu = false;
    model.showRoundRules = false;
    model.autoPlay = false;
    model.pendingShakeCardId = null;
    model.viewingCapturedPlayer = null;
    model.confirmDialog = null;
    model.roundLevel = active.aiLevel;
    model.roundPlayerCount = active.state.players.length;
    model.roundRuleName = active.ruleName || '표준';
    model.gameState = active.state;
    model.lastTransfer = active.lastTransfer;
    model.lastPayments = active.lastPayments ?? null;
    syncModelFromStore();
    syncLegalActions();
    view.showToast('');
    view.render(model);
    scheduleAutomatedTurnIfNeeded();
  },

  onStartNewGame() {
    if (store.hasInProgressGame()) {
      model.confirmDialog = 'forfeitNewGame';
      view.render(model);
      return;
    }
    beginNewGameFromMenu();
  },

  onRequestResetRecords() {
    model.confirmDialog = 'resetRecords';
    view.render(model);
  },

  onConfirmDialog(action) {
    if (action === 'cancel') {
      model.confirmDialog = null;
      view.render(model);
      return;
    }

    if (action === 'forfeitNewGame') {
      animator.cancel();
      clearScheduledTurn();
      model.isAnimating = false;
      store.forfeitActiveGame();
      syncModelFromStore();
      model.confirmDialog = null;
      beginNewGameFromMenu();
      return;
    }

    if (action === 'resetRecords') {
      animator.cancel();
      clearScheduledTurn();
      model.isAnimating = false;
      model.autoPlay = false;
      model.gameState = null;
      model.myLegalActions = [];
      model.pendingShakeCardId = null;
      model.viewingCapturedPlayer = null;
      model.confirmDialog = null;
      model.showGameMenu = false;
      model.showRoundRules = false;
      store.resetAllRecords();
      syncModelFromStore();
      view.showToast('');
      view.render(model);
    }
  },

  onOpenGameMenu() {
    if (!model.gameState || model.showStart) return;
    animator.cancel();
    clearScheduledTurn();
    model.isAnimating = false;
    model.pendingShakeCardId = null;
    model.viewingCapturedPlayer = null;
    model.showRoundRules = false;
    model.showGameMenu = true;
    syncLegalActions();
    view.render(model);
  },

  onCloseGameMenu() {
    if (!model.showGameMenu) return;
    model.showGameMenu = false;
    view.render(model);
    scheduleAutomatedTurnIfNeeded();
  },

  onOpenRoundRules() {
    if (!model.gameState || model.showStart) return;
    animator.cancel();
    clearScheduledTurn();
    model.isAnimating = false;
    model.showGameMenu = false;
    model.showRoundRules = true;
    syncLegalActions();
    view.render(model);
  },

  onCloseRoundRules() {
    if (!model.showRoundRules) return;
    model.showRoundRules = false;
    view.render(model);
    scheduleAutomatedTurnIfNeeded();
  },

  onOpenStartMenu() {
    animator.cancel();
    clearScheduledTurn();
    model.isAnimating = false;
    model.pendingShakeCardId = null;
    model.viewingCapturedPlayer = null;
    model.confirmDialog = null;
    model.showGameMenu = false;
    model.showRoundRules = false;
    model.showStart = true;
    syncModelFromStore();
    view.showToast('');
    view.render(model);
  },

  onOpenCapturedViewer(playerIdx) {
    if (model.showStart || model.isAnimating || !model.gameState) return;
    if (playerIdx < 0 || playerIdx >= model.gameState.players.length) return;
    clearScheduledTurn();
    model.viewingCapturedPlayer = playerIdx;
    view.render(model);
  },

  onCloseCapturedViewer() {
    if (model.viewingCapturedPlayer === null) return;
    model.viewingCapturedPlayer = null;
    view.render(model);
    scheduleAutomatedTurnIfNeeded();
  },

  onBackdropClose() {
    if (model.confirmDialog !== null) {
      model.confirmDialog = null;
      view.render(model);
      return;
    }
    if (model.showSettings) {
      model.showSettings = false;
      model.settingsMessage = '';
      view.render(model);
      return;
    }
    if (model.showRoundRules) {
      model.showRoundRules = false;
      view.render(model);
      scheduleAutomatedTurnIfNeeded();
      return;
    }
    if (model.showGameMenu) {
      model.showGameMenu = false;
      view.render(model);
      scheduleAutomatedTurnIfNeeded();
      return;
    }
    if (model.viewingCapturedPlayer !== null) {
      model.viewingCapturedPlayer = null;
      view.render(model);
      scheduleAutomatedTurnIfNeeded();
    }
  },

  // 컴퓨터 고수(레벨 3)의 판단을 내 시점에 적용한다. 상대 손패와 더미는 보지 않는다.
  onHint() {
    const state = model.gameState;
    if (!state || state.phase === 'ended' || state.currentPlayer !== 0) return;
    if (model.isAnimating || model.autoPlay) return;
    const safeView = makeView(state, 0);
    const action = chooseAction(safeView, 3, Math.random);
    model.hint = { state, action };
    view.render(model);
    view.showToast(describeHint(safeView, action));
  },

  onPlayCardClick(cardId) {
    const state = model.gameState;
    if (
      model.isAnimating ||
      !state ||
      state.phase !== 'play' ||
      state.currentPlayer !== 0 ||
      model.autoPlay
    ) {
      return;
    }

    const canShake = model.myLegalActions.some(
      (a) => a.type === 'play' && a.cardId === cardId && a.shake === true,
    );
    if (canShake) {
      model.pendingShakeCardId = cardId;
      view.render(model);
      return;
    }

    const canPlay = model.myLegalActions.some(
      (a) => a.type === 'play' && a.cardId === cardId && !a.shake,
    );
    if (!canPlay) return;

    executeAction({ type: 'play', cardId });
  },

  onConfirmShake(shouldShake) {
    if (model.isAnimating) return;
    const cardId = model.pendingShakeCardId;
    if (!cardId) return;
    model.pendingShakeCardId = null;
    executeAction(shouldShake ? { type: 'play', cardId, shake: true } : { type: 'play', cardId });
  },

  onCancelShake() {
    model.pendingShakeCardId = null;
    view.render(model);
  },

  onBombClick(month) {
    const state = model.gameState;
    if (
      model.isAnimating ||
      !state ||
      state.phase !== 'play' ||
      state.currentPlayer !== 0 ||
      model.autoPlay
    ) {
      return;
    }
    executeAction({ type: 'bomb', month });
  },

  onFlipClick() {
    const state = model.gameState;
    if (
      model.isAnimating ||
      !state ||
      state.phase !== 'play' ||
      state.currentPlayer !== 0 ||
      model.autoPlay
    ) {
      return;
    }
    executeAction({ type: 'flip' });
  },

  onChooseMatch(cardId) {
    const state = model.gameState;
    if (
      model.isAnimating ||
      !state ||
      state.phase !== 'chooseMatch' ||
      state.currentPlayer !== 0 ||
      model.autoPlay
    ) {
      return;
    }
    executeAction({ type: 'chooseMatch', cardId });
  },

  onChooseGoStop(decision) {
    const state = model.gameState;
    if (
      model.isAnimating ||
      !state ||
      state.phase !== 'goStop' ||
      state.currentPlayer !== 0 ||
      model.autoPlay
    ) {
      return;
    }
    if (decision !== 'go' && decision !== 'stop' && decision !== 'nagari') return;
    if (decision === 'nagari' && !state.rules?.nagariDeclare) return;
    executeAction({ type: decision });
  },

  onToggleAuto() {
    model.autoPlay = !model.autoPlay;
    if (model.autoPlay) {
      model.pendingShakeCardId = null;
    }
    // 연출 중이거나 결과창에서는 버튼 표시만 바꾼다. 다음 진행은 연출이 끝날 때 이 값을 따른다.
    if (model.isAnimating || model.gameState?.phase === 'ended') {
      view.updateAutoButtons(model.autoPlay);
      return;
    }
    clearScheduledTurn();
    view.render(model);
    scheduleAutomatedTurnIfNeeded();
  },

  onNextRound() {
    if (model.isAnimating) return;
    if (!model.gameState || model.gameState.phase !== 'ended') return;
    if (model.nyang.slice(0, model.roundPlayerCount).some((v) => v <= 0)) return;
    startNewRound();
  },

  onResetMatch() {
    animator.cancel();
    clearScheduledTurn();
    model.isAnimating = false;
    model.autoPlay = false;
    model.pendingShakeCardId = null;
    model.viewingCapturedPlayer = null;
    model.confirmDialog = null;
    model.showGameMenu = false;
    model.showRoundRules = false;
    model.gameState = null;
    model.myLegalActions = [];
    model.showStart = true;
    store.resetBankruptMatch();
    syncModelFromStore();
    view.showToast('');
    view.render(model);
  },
});

const animator = createAnimator({
  appEl: view.elements.app,
  fxLayerEl: view.elements.fxLayer,
  calloutLayerEl: view.elements.calloutLayer,
  sound,
});

// Initial render shows start screen (with "이어하기" if an in-progress round was saved)
view.render(model);
