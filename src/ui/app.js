import { createGame, applyAction, getLegalActions } from '../engine.js';
import { chooseAction, makeView } from '../ai.js';
import { getCard } from '../cards.js';
import { createView } from './view.js';
import { createStore } from './store.js';
import { createSoundEngine } from './sound.js';
import { FAST_SPEED_SCALE, buildAnimationPlan, createAnimator } from './anim.js';

const POINT_VALUE = 100;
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

const model = {
  showStart: true,
  selectedLevel: initialSaved.selectedLevel,
  roundLevel: initialSaved.selectedLevel,
  autoPlay: false,
  soundEnabled: initialSaved.soundEnabled,
  animSpeed: initialSaved.animSpeed,
  nyang: initialSaved.nyang,
  nextFirstPlayer: initialSaved.nextFirstPlayer,
  nextStakeMultiplier: initialSaved.nextStakeMultiplier,
  stats: initialSaved.stats,
  hasInProgressGame: store.hasInProgressGame(),
  inProgressLevel: store.getActiveGame()?.aiLevel ?? null,
  urlSeed: parseUrlSeed(),
  urlSeedConsumed: false,
  gameState: null,
  myLegalActions: [],
  pendingShakeCardId: null,
  viewingCapturedPlayer: null,
  confirmDialog: null,
  lastTransfer: 0,
  isAnimating: false,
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
  model.soundEnabled = saved.soundEnabled;
  model.animSpeed = saved.animSpeed;
  model.nyang = saved.nyang;
  model.nextFirstPlayer = saved.nextFirstPlayer;
  model.nextStakeMultiplier = saved.nextStakeMultiplier;
  model.stats = saved.stats;
  model.hasInProgressGame = store.hasInProgressGame();
  model.inProgressLevel = store.getActiveGame()?.aiLevel ?? null;
  if (saved.activeGame) {
    model.lastTransfer = saved.activeGame.lastTransfer;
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
  else if (result.winner === 1) sound.play('lose');
}

function scheduleAutomatedTurnIfNeeded() {
  clearScheduledTurn();
  const state = model.gameState;
  if (
    !state ||
    model.showStart ||
    model.isAnimating ||
    model.viewingCapturedPlayer !== null ||
    model.confirmDialog !== null ||
    state.phase === 'ended'
  ) {
    return;
  }

  const isOpponentTurn = state.currentPlayer === 1;
  const isAutoHumanTurn = state.currentPlayer === 0 && model.autoPlay;

  if (!isOpponentTurn && !isAutoHumanTurn) {
    return;
  }

  const baseDelay = isOpponentTurn ? OPPONENT_DELAY_MS : AUTO_PLAYER_DELAY_MS;
  const delay =
    model.animSpeed === 'fast' ? Math.round(baseDelay * FAST_SPEED_SCALE) : baseDelay;
  aiTimerId = setTimeout(() => {
    aiTimerId = null;
    runAutomatedStep();
  }, delay);
}

function describeHint(safeView, action) {
  if (action.type === 'go') return '추천: 고 — 점수를 더 노려 볼 만합니다.';
  if (action.type === 'stop') return '추천: 스톱 — 지금 끝내는 편이 안전합니다.';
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

  const level = playerIdx === 1 ? model.roundLevel : 2;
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
  model.lastTransfer = 0;

  // Carry over saved nyang; reset to 100,000 each only if either side is 0
  store.prepareNewGameNyang();
  syncModelFromStore();

  let seed;
  if (model.urlSeed !== null && !model.urlSeedConsumed) {
    seed = model.urlSeed;
    model.urlSeedConsumed = true;
  } else {
    seed = generateFreshSeed();
  }

  const gameState = createGame({
    seed,
    firstPlayer: model.nextFirstPlayer,
    stakeMultiplier: model.nextStakeMultiplier,
    pointValue: POINT_VALUE,
  });

  model.gameState = gameState;
  store.startRound({ state: gameState, aiLevel: model.roundLevel });

  if (gameState.phase === 'ended') {
    store.settleActiveGame();
  }
  syncModelFromStore();

  model.isAnimating = true;
  view.showToast('');
  view.render(model);

  const positions = animator.capturePositions();
  const dealResult = await animator.runDeal({ positions, speed: model.animSpeed });
  if (dealResult.cancelled) {
    return;
  }

  // If immediate chongtong win occurred on deal, play chongtong callout
  if (gameState.phase === 'ended' && gameState.result?.reason === 'chongtong') {
    const ctPlan = buildAnimationPlan([{ type: 'gameEnded', result: gameState.result }], {
      reducedMotion: animator.isReducedMotion(),
      speed: model.animSpeed,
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
  model.autoPlay = false;
  model.roundLevel = model.selectedLevel;
  startNewRound();
}

const view = createView({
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
    const next = model.animSpeed === 'fast' ? 'normal' : 'fast';
    store.setAnimSpeed(next);
    syncModelFromStore();
    if (model.isAnimating) {
      view.updateSpeedButtons(next);
    } else {
      view.render(model);
    }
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
    model.autoPlay = false;
    model.pendingShakeCardId = null;
    model.viewingCapturedPlayer = null;
    model.confirmDialog = null;
    model.roundLevel = active.aiLevel;
    model.gameState = active.state;
    model.lastTransfer = active.lastTransfer;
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
      store.resetAllRecords();
      syncModelFromStore();
      view.showToast('');
      view.render(model);
    }
  },

  onOpenStartMenu() {
    animator.cancel();
    clearScheduledTurn();
    model.isAnimating = false;
    model.pendingShakeCardId = null;
    model.viewingCapturedPlayer = null;
    model.confirmDialog = null;
    model.showStart = true;
    syncModelFromStore();
    view.showToast('');
    view.render(model);
  },

  onOpenCapturedViewer(playerIdx) {
    if (model.showStart || model.isAnimating || !model.gameState) return;
    if (playerIdx !== 0 && playerIdx !== 1) return;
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
    if (decision !== 'go' && decision !== 'stop') return;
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
    if (model.nyang[0] <= 0 || model.nyang[1] <= 0) return;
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
