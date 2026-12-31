import { ALL_CARD_IDS, collectAllCardIdsInState, getCard } from '../cards.js';

export const STORAGE_KEY = 'dalbit-matgo';
export const STORE_VERSION = 1;
export const STARTING_NYANG = 100000;

const VALID_LEVELS = new Set([1, 2, 3]);
const VALID_SPEEDS = new Set(['slow', 'normal', 'fast']);
const VALID_PHASES = new Set(['play', 'chooseMatch', 'goStop', 'ended']);
const VALID_PENDING_KINDS = new Set(['play', 'bomb', 'flip']);
const MAX_SETTLED_IDS = 30;

function deepClone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegInt(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPosInt(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function isNonNegFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function createDefaultData() {
  return {
    version: STORE_VERSION,
    nyang: [STARTING_NYANG, STARTING_NYANG],
    selectedLevel: 2,
    nextFirstPlayer: 0,
    nextStakeMultiplier: 1,
    soundEnabled: true,
    animSpeed: 'normal',
    stats: {
      byLevel: {
        1: { wins: 0, losses: 0, draws: 0 },
        2: { wins: 0, losses: 0, draws: 0 },
        3: { wins: 0, losses: 0, draws: 0 },
      },
      currentStreak: 0,
      bestStreak: 0,
      maxWinNyang: 0,
    },
    activeGame: null,
    settledRoundIds: [],
  };
}

function validatePlayerState(player) {
  if (!isPlainObject(player)) return false;
  if (!Array.isArray(player.hand) || !Array.isArray(player.captured)) return false;
  if (!Array.isArray(player.shakenMonths)) return false;
  if (
    !player.hand.every((id) => typeof id === 'string') ||
    !player.captured.every((id) => typeof id === 'string') ||
    !player.shakenMonths.every((m) => Number.isInteger(m) && m >= 1 && m <= 12)
  ) {
    return false;
  }
  return (
    isNonNegInt(player.goCount) &&
    isNonNegInt(player.lastGoScore) &&
    isNonNegInt(player.ppukCount) &&
    isNonNegInt(player.shakeCount) &&
    isNonNegInt(player.bombCount) &&
    isNonNegInt(player.freeFlipTurns)
  );
}

function validatePendingTurn(pt, phase) {
  if (pt === null) {
    return phase !== 'chooseMatch';
  }
  if (!isPlainObject(pt)) return false;
  if (!VALID_PENDING_KINDS.has(pt.kind)) return false;
  if (pt.handCard !== null && typeof pt.handCard !== 'string') return false;
  if (pt.flippedCard !== null && typeof pt.flippedCard !== 'string') return false;
  if (!Array.isArray(pt.bombCards) || !pt.bombCards.every((id) => typeof id === 'string')) {
    return false;
  }
  if (pt.bombMonth !== null && (!Number.isInteger(pt.bombMonth) || pt.bombMonth < 1 || pt.bombMonth > 12)) {
    return false;
  }
  if (
    !Array.isArray(pt.flippedBonusCards) ||
    !pt.flippedBonusCards.every((id) => typeof id === 'string')
  ) {
    return false;
  }
  if (!Array.isArray(pt.choices) || !isPlainObject(pt.chosen)) return false;
  if (phase === 'chooseMatch' && pt.choices.length === 0) return false;

  for (const choice of pt.choices) {
    if (!isPlainObject(choice)) return false;
    if (choice.source !== 'hand' && choice.source !== 'flip') return false;
    if (typeof choice.cardId !== 'string') return false;
    if (!Number.isInteger(choice.month) || choice.month < 1 || choice.month > 12) return false;
    if (
      !Array.isArray(choice.options) ||
      choice.options.length === 0 ||
      !choice.options.every((id) => typeof id === 'string')
    ) {
      return false;
    }
  }
  return true;
}

export function validateGameState(state) {
  if (!isPlainObject(state)) return false;
  if (typeof state.seed !== 'number' && typeof state.seed !== 'string') return false;
  if (state.firstPlayer !== 0 && state.firstPlayer !== 1) return false;
  if (state.currentPlayer !== 0 && state.currentPlayer !== 1) return false;
  if (!isPosInt(state.stakeMultiplier)) return false;
  if (typeof state.pointValue !== 'number' || !Number.isFinite(state.pointValue) || state.pointValue <= 0) {
    return false;
  }
  if (!VALID_PHASES.has(state.phase)) return false;
  if (!isPosInt(state.turnNumber)) return false;

  if (!Array.isArray(state.deck) || !state.deck.every((id) => typeof id === 'string')) {
    return false;
  }
  if (!Array.isArray(state.table)) return false;
  for (const pile of state.table) {
    if (!isPlainObject(pile)) return false;
    if (!Number.isInteger(pile.month) || pile.month < 1 || pile.month > 12) return false;
    if (!Array.isArray(pile.cards) || !pile.cards.every((id) => typeof id === 'string')) {
      return false;
    }
    if (!Array.isArray(pile.bonusCards) || !pile.bonusCards.every((id) => typeof id === 'string')) {
      return false;
    }
    if (pile.ppukOwner !== null && pile.ppukOwner !== 0 && pile.ppukOwner !== 1) {
      return false;
    }
  }

  if (!Array.isArray(state.players) || state.players.length !== 2) return false;
  if (!validatePlayerState(state.players[0]) || !validatePlayerState(state.players[1])) {
    return false;
  }

  if (!validatePendingTurn(state.pendingTurn, state.phase)) return false;

  if (state.phase === 'ended') {
    if (!isPlainObject(state.result) || typeof state.result.reason !== 'string') {
      return false;
    }
  } else if (state.result !== null) {
    return false;
  }

  // Verify card conservation: all 51 known cards present exactly once
  try {
    const ids = collectAllCardIdsInState(state);
    if (ids.length !== ALL_CARD_IDS.length) return false;
    const seen = new Set();
    for (const id of ids) {
      getCard(id);
      if (seen.has(id)) return false;
      seen.add(id);
    }
  } catch {
    return false;
  }

  return true;
}

export function validateSavedData(raw) {
  if (!isPlainObject(raw)) return null;
  if (raw.version !== STORE_VERSION) return null;

  if (
    !Array.isArray(raw.nyang) ||
    raw.nyang.length !== 2 ||
    !isNonNegFinite(raw.nyang[0]) ||
    !isNonNegFinite(raw.nyang[1])
  ) {
    return null;
  }

  if (!VALID_LEVELS.has(raw.selectedLevel)) return null;
  if (raw.nextFirstPlayer !== 0 && raw.nextFirstPlayer !== 1) return null;
  if (!isPosInt(raw.nextStakeMultiplier)) return null;
  if (typeof raw.soundEnabled !== 'boolean') return null;

  if (!isPlainObject(raw.stats) || !isPlainObject(raw.stats.byLevel)) return null;
  const byLevel = {};
  for (const lv of [1, 2, 3]) {
    const rec = raw.stats.byLevel[lv] ?? raw.stats.byLevel[String(lv)];
    if (
      !isPlainObject(rec) ||
      !isNonNegInt(rec.wins) ||
      !isNonNegInt(rec.losses) ||
      !isNonNegInt(rec.draws)
    ) {
      return null;
    }
    byLevel[lv] = { wins: rec.wins, losses: rec.losses, draws: rec.draws };
  }
  if (
    !isNonNegInt(raw.stats.currentStreak) ||
    !isNonNegInt(raw.stats.bestStreak) ||
    !isNonNegFinite(raw.stats.maxWinNyang)
  ) {
    return null;
  }

  let activeGame = null;
  if (raw.activeGame !== null && raw.activeGame !== undefined) {
    const ag = raw.activeGame;
    if (!isPlainObject(ag)) return null;
    if (typeof ag.roundId !== 'string' || ag.roundId.length === 0) return null;
    if (!VALID_LEVELS.has(ag.aiLevel)) return null;
    if (typeof ag.settled !== 'boolean') return null;
    if (!isNonNegFinite(ag.lastTransfer)) return null;
    if (!validateGameState(ag.state)) return null;
    activeGame = {
      roundId: ag.roundId,
      aiLevel: ag.aiLevel,
      state: deepClone(ag.state),
      settled: ag.settled,
      lastTransfer: ag.lastTransfer,
    };
  }

  let settledRoundIds = [];
  if (raw.settledRoundIds !== undefined) {
    if (
      !Array.isArray(raw.settledRoundIds) ||
      !raw.settledRoundIds.every((id) => typeof id === 'string')
    ) {
      return null;
    }
    settledRoundIds = raw.settledRoundIds.slice(-MAX_SETTLED_IDS);
  }

  const animSpeed = VALID_SPEEDS.has(raw.animSpeed) ? raw.animSpeed : 'normal';

  return {
    version: STORE_VERSION,
    nyang: [Math.floor(raw.nyang[0]), Math.floor(raw.nyang[1])],
    selectedLevel: raw.selectedLevel,
    nextFirstPlayer: raw.nextFirstPlayer,
    nextStakeMultiplier: raw.nextStakeMultiplier,
    soundEnabled: raw.soundEnabled,
    animSpeed,
    stats: {
      byLevel,
      currentStreak: raw.stats.currentStreak,
      bestStreak: Math.max(raw.stats.bestStreak, raw.stats.currentStreak),
      maxWinNyang: Math.floor(raw.stats.maxWinNyang),
    },
    activeGame,
    settledRoundIds,
  };
}

function getDefaultBrowserStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function generateRoundId() {
  const rand = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `r-${Date.now().toString(36)}-${rand}`;
}

/**
 * Creates a persistence store backed by an injectable Storage-like object.
 * Works without DOM for unit testing.
 */
export function createStore(storage) {
  const backend = storage === undefined ? getDefaultBrowserStorage() : storage;
  let data = createDefaultData();

  function safeReadRaw() {
    if (!backend || typeof backend.getItem !== 'function') {
      return null;
    }
    try {
      return backend.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function safeWriteRaw(serialized) {
    if (!backend || typeof backend.setItem !== 'function') {
      return false;
    }
    try {
      backend.setItem(STORAGE_KEY, serialized);
      return true;
    } catch {
      return false;
    }
  }

  function recordSettledId(roundId) {
    if (!roundId) return;
    if (!data.settledRoundIds.includes(roundId)) {
      data.settledRoundIds.push(roundId);
      if (data.settledRoundIds.length > MAX_SETTLED_IDS) {
        data.settledRoundIds = data.settledRoundIds.slice(-MAX_SETTLED_IDS);
      }
    }
  }

  function save() {
    try {
      const serialized = JSON.stringify(data);
      return safeWriteRaw(serialized);
    } catch {
      return false;
    }
  }

  function load() {
    const rawStr = safeReadRaw();
    if (typeof rawStr !== 'string' || rawStr.trim() === '') {
      data = createDefaultData();
      return deepClone(data);
    }
    try {
      const parsed = JSON.parse(rawStr);
      const validated = validateSavedData(parsed);
      data = validated ?? createDefaultData();
    } catch {
      data = createDefaultData();
    }
    return deepClone(data);
  }

  function getData() {
    return deepClone(data);
  }

  function setSelectedLevel(level) {
    if (!VALID_LEVELS.has(level)) return getData();
    data.selectedLevel = level;
    save();
    return getData();
  }

  function setSoundEnabled(enabled) {
    data.soundEnabled = Boolean(enabled);
    save();
    return getData();
  }

  function setAnimSpeed(speed) {
    if (!VALID_SPEEDS.has(speed)) return getData();
    data.animSpeed = speed;
    save();
    return getData();
  }

  function hasInProgressGame() {
    return Boolean(
      data.activeGame &&
        !data.activeGame.settled &&
        data.activeGame.state &&
        data.activeGame.state.phase !== 'ended',
    );
  }

  function getActiveGame() {
    return data.activeGame ? deepClone(data.activeGame) : null;
  }

  /**
   * Ensures both players have positive nyang before starting a non-resumed new game.
   * Keeps existing nyang unless either side is at 0.
   */
  function prepareNewGameNyang() {
    if (data.nyang[0] <= 0 || data.nyang[1] <= 0) {
      data.nyang = [STARTING_NYANG, STARTING_NYANG];
      data.nextFirstPlayer = 0;
      data.nextStakeMultiplier = 1;
      save();
      return true;
    }
    return false;
  }

  function startRound({ state, aiLevel = data.selectedLevel, roundId = generateRoundId() }) {
    const level = VALID_LEVELS.has(aiLevel) ? aiLevel : data.selectedLevel;
    data.activeGame = {
      roundId: String(roundId),
      aiLevel: level,
      state: deepClone(state),
      settled: false,
      lastTransfer: 0,
    };
    save();
    return getActiveGame();
  }

  function updateActiveGameState(state) {
    if (!data.activeGame) return null;
    data.activeGame.state = deepClone(state);
    save();
    return getActiveGame();
  }

  /**
   * Settles the current ended round at most once.
   * Updates nyang, nextFirstPlayer, nextStakeMultiplier, and stats for activeGame.aiLevel.
   */
  function settleActiveGame() {
    const ag = data.activeGame;
    if (!ag || !ag.state || ag.state.phase !== 'ended' || !ag.state.result) {
      return { settled: false, actualTransfer: ag?.lastTransfer ?? 0, data: getData() };
    }

    if (ag.settled || data.settledRoundIds.includes(ag.roundId)) {
      ag.settled = true;
      return { settled: false, actualTransfer: ag.lastTransfer, data: getData() };
    }

    const state = ag.state;
    const result = state.result;
    const levelStats = data.stats.byLevel[ag.aiLevel];

    let actualTransfer = 0;

    if (result.winner !== null && result.loser !== null) {
      actualTransfer = Math.min(result.money, data.nyang[result.loser]);
      data.nyang[result.winner] += actualTransfer;
      data.nyang[result.loser] -= actualTransfer;
      data.nextFirstPlayer = result.winner;
      data.nextStakeMultiplier = result.nextStakeMultiplier ?? 1;

      if (result.winner === 0) {
        levelStats.wins += 1;
        data.stats.currentStreak += 1;
        if (data.stats.currentStreak > data.stats.bestStreak) {
          data.stats.bestStreak = data.stats.currentStreak;
        }
        if (actualTransfer > data.stats.maxWinNyang) {
          data.stats.maxWinNyang = actualTransfer;
        }
      } else {
        levelStats.losses += 1;
        data.stats.currentStreak = 0;
      }
    } else {
      // 나가리: 선 유지, 다음 판 배수 이월, 연승은 유지
      actualTransfer = 0;
      data.nextFirstPlayer = state.firstPlayer;
      data.nextStakeMultiplier = result.nextStakeMultiplier ?? state.stakeMultiplier * 2;
      levelStats.draws += 1;
    }

    ag.settled = true;
    ag.lastTransfer = actualTransfer;
    recordSettledId(ag.roundId);
    save();

    return { settled: true, actualTransfer, data: getData() };
  }

  /**
   * Abandons an in-progress round: records 1 loss to THAT round's aiLevel (not selectedLevel),
   * resets currentStreak to 0, leaves nyang untouched, and clears activeGame.
   */
  function forfeitActiveGame() {
    if (!hasInProgressGame()) {
      return { forfeited: false, forfeitedLevel: null, data: getData() };
    }

    const ag = data.activeGame;
    const forfeitedLevel = ag.aiLevel;
    data.stats.byLevel[forfeitedLevel].losses += 1;
    data.stats.currentStreak = 0;
    recordSettledId(ag.roundId);
    data.activeGame = null;
    save();

    return { forfeited: true, forfeitedLevel, data: getData() };
  }

  function clearActiveGame() {
    data.activeGame = null;
    save();
    return getData();
  }

  function resetBankruptMatch() {
    data.nyang = [STARTING_NYANG, STARTING_NYANG];
    data.nextFirstPlayer = 0;
    data.nextStakeMultiplier = 1;
    data.activeGame = null;
    save();
    return getData();
  }

  function resetAllRecords() {
    const keepSound = data.soundEnabled;
    const keepLevel = data.selectedLevel;
    const keepSpeed = data.animSpeed;
    data = createDefaultData();
    data.soundEnabled = keepSound;
    data.selectedLevel = keepLevel;
    data.animSpeed = keepSpeed;
    save();
    return getData();
  }

  // Initial load on creation
  load();

  return {
    load,
    save,
    getData,
    setSelectedLevel,
    setSoundEnabled,
    setAnimSpeed,
    hasInProgressGame,
    getActiveGame,
    prepareNewGameNyang,
    startRound,
    updateActiveGameState,
    settleActiveGame,
    forfeitActiveGame,
    clearActiveGame,
    resetBankruptMatch,
    resetAllRecords,
  };
}
