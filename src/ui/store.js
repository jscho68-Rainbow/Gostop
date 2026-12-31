import { collectAllCardIdsInState, getCard, getDeckIds } from '../cards.js';
import { DEFAULT_RULES, getPresetById, getPresetRules, normalizeRules } from '../rules.js';

export const STORAGE_KEY = 'dalbit-matgo';
export const STORE_VERSION = 1;
export const STARTING_NYANG = 100000;
export const VALID_POINT_VALUES = Object.freeze([50, 100, 500, 1000]);
export const MAX_CUSTOM_RULES = 5;

const VALID_LEVELS = new Set([1, 2, 3]);
const VALID_PLAYER_COUNTS = new Set([2, 3]);
const VALID_POINT_SET = new Set(VALID_POINT_VALUES);
const VALID_SPEEDS = new Set(['slow', 'normal', 'fast']);
const VALID_PHASES = new Set(['play', 'chooseMatch', 'goStop', 'ended']);
const VALID_PENDING_KINDS = new Set(['play', 'bomb', 'flip']);
const MAX_SETTLED_IDS = 30;
const MAX_CUSTOM_NAME_LEN = 20;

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

function createEmptyByLevel() {
  return {
    1: { wins: 0, losses: 0, draws: 0 },
    2: { wins: 0, losses: 0, draws: 0 },
    3: { wins: 0, losses: 0, draws: 0 },
  };
}

function createEmptyPerson() {
  const rec = () => ({ wins: 0, losses: 0, draws: 0 });
  return { 2: rec(), 3: rec(), currentStreak: 0, bestStreak: 0, maxWinNyang: 0 };
}

function sumLevels(byLevel) {
  const out = { wins: 0, losses: 0, draws: 0 };
  for (const lv of [1, 2, 3]) {
    for (const key of Object.keys(out)) out[key] += byLevel[lv][key];
  }
  return out;
}

/**
 * 컴퓨터(1: 달토끼, 2: 별여우) 성적. 저장이 없던 옛 데이터는 내 전적에서 알 수 있는 것만 옮긴다.
 * 2인은 내 전적의 반대이고, 3인은 누가 이겼는지 기록이 없어 승수는 0에서 시작한다.
 */
function normalizeOpponents(raw, byPlayerCount) {
  const me2 = sumLevels(byPlayerCount[2]);
  const me3 = sumLevels(byPlayerCount[3]);
  const out = {};
  for (const idx of [1, 2]) {
    const person = createEmptyPerson();
    if (idx === 1) person[2] = { wins: me2.losses, losses: me2.wins, draws: me2.draws };
    person[3] = { wins: 0, losses: me3.wins, draws: me3.draws };
    const saved = isPlainObject(raw) && isPlainObject(raw[idx]) ? raw[idx] : {};
    for (const pc of [2, 3]) {
      const rec = saved[pc];
      if (isPlainObject(rec) && isNonNegInt(rec.wins) && isNonNegInt(rec.losses) && isNonNegInt(rec.draws)) {
        person[pc] = { wins: rec.wins, losses: rec.losses, draws: rec.draws };
      }
    }
    for (const key of ['currentStreak', 'bestStreak', 'maxWinNyang']) {
      if (isNonNegInt(saved[key])) person[key] = saved[key];
    }
    out[idx] = person;
  }
  return out;
}

function createDefaultRuleConfig(playerCount) {
  return {
    presetId: 'standard',
    ruleName: '표준',
    rules: DEFAULT_RULES(playerCount),
  };
}

export function createDefaultData() {
  return {
    version: STORE_VERSION,
    nyang: [STARTING_NYANG, STARTING_NYANG, STARTING_NYANG],
    selectedLevel: 2,
    playerCount: 2,
    pointValue: 100,
    nextFirstPlayer: 0,
    nextStakeMultiplier: 1,
    soundEnabled: true,
    animSpeed: 'normal',
    ruleSettings: {
      2: createDefaultRuleConfig(2),
      3: createDefaultRuleConfig(3),
    },
    customRules: [],
    stats: {
      byLevel: createEmptyByLevel(),
      byPlayerCount: {
        2: createEmptyByLevel(),
        3: createEmptyByLevel(),
      },
      currentStreak: 0,
      bestStreak: 0,
      maxWinNyang: 0,
      opponents: { 1: createEmptyPerson(), 2: createEmptyPerson() },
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
  if (
    !isNonNegInt(player.goCount) ||
    !isNonNegInt(player.lastGoScore) ||
    !isNonNegInt(player.ppukCount) ||
    !isNonNegInt(player.shakeCount) ||
    !isNonNegInt(player.bombCount) ||
    !isNonNegInt(player.freeFlipTurns)
  ) {
    return false;
  }
  if (player.turnsTaken !== undefined && !isNonNegInt(player.turnsTaken)) return false;
  if (player.firstPpukStreak !== undefined && !isNonNegInt(player.firstPpukStreak)) return false;
  if (player.hasThreePairs !== undefined && typeof player.hasThreePairs !== 'boolean') return false;
  if (player.teukpiClaimed !== undefined && typeof player.teukpiClaimed !== 'boolean') return false;
  return true;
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
  if (
    pt.bombMonth !== null &&
    (!Number.isInteger(pt.bombMonth) || pt.bombMonth < 1 || pt.bombMonth > 12)
  ) {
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

  if (!Array.isArray(state.players) || (state.players.length !== 2 && state.players.length !== 3)) {
    return false;
  }
  const playerCount = state.players.length;

  if (!Number.isInteger(state.firstPlayer) || state.firstPlayer < 0 || state.firstPlayer >= playerCount) {
    return false;
  }
  if (
    !Number.isInteger(state.currentPlayer) ||
    state.currentPlayer < 0 ||
    state.currentPlayer >= playerCount
  ) {
    return false;
  }
  if (!isPosInt(state.stakeMultiplier)) return false;
  if (
    typeof state.pointValue !== 'number' ||
    !Number.isFinite(state.pointValue) ||
    state.pointValue <= 0
  ) {
    return false;
  }
  if (!VALID_PHASES.has(state.phase)) return false;
  if (!isPosInt(state.turnNumber)) return false;

  if (state.rules !== undefined && state.rules !== null && !isPlainObject(state.rules)) {
    return false;
  }
  const effectiveRules = state.rules
    ? normalizeRules(state.rules, playerCount)
    : DEFAULT_RULES(playerCount);

  if (state.sidePayments !== undefined) {
    if (
      !Array.isArray(state.sidePayments) ||
      state.sidePayments.length !== playerCount ||
      !state.sidePayments.every((v) => typeof v === 'number' && Number.isFinite(v))
    ) {
      return false;
    }
  }
  if (state.turnCaptured !== undefined) {
    if (!Array.isArray(state.turnCaptured) || !state.turnCaptured.every((id) => typeof id === 'string')) {
      return false;
    }
  }
  if (state.openingEvents !== undefined && !Array.isArray(state.openingEvents)) {
    return false;
  }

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
    if (
      pile.ppukOwner !== null &&
      (!Number.isInteger(pile.ppukOwner) || pile.ppukOwner < 0 || pile.ppukOwner >= playerCount)
    ) {
      return false;
    }
  }

  for (let i = 0; i < playerCount; i += 1) {
    if (!validatePlayerState(state.players[i])) return false;
  }

  if (!validatePendingTurn(state.pendingTurn, state.phase)) return false;

  if (state.phase === 'ended') {
    if (!isPlainObject(state.result) || typeof state.result.reason !== 'string') {
      return false;
    }
  } else if (state.result !== null) {
    return false;
  }

  // Verify card conservation: all cards matching rules.bonusCards present exactly once
  try {
    const expectedIds = getDeckIds(effectiveRules.bonusCards);
    const expectedSet = new Set(expectedIds);
    const ids = collectAllCardIdsInState(state);
    if (ids.length !== expectedIds.length) return false;
    const seen = new Set();
    for (const id of ids) {
      getCard(id);
      if (!expectedSet.has(id)) return false;
      if (seen.has(id)) return false;
      seen.add(id);
    }
  } catch {
    return false;
  }

  return true;
}

function parseByLevelObject(rawByLevel) {
  if (!isPlainObject(rawByLevel)) return null;
  const out = {};
  for (const lv of [1, 2, 3]) {
    const rec = rawByLevel[lv] ?? rawByLevel[String(lv)];
    if (
      !isPlainObject(rec) ||
      !isNonNegInt(rec.wins) ||
      !isNonNegInt(rec.losses) ||
      !isNonNegInt(rec.draws)
    ) {
      return null;
    }
    out[lv] = { wins: rec.wins, losses: rec.losses, draws: rec.draws };
  }
  return out;
}

function normalizeCustomRules(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seenIds = new Set();
  for (const item of rawList) {
    if (out.length >= MAX_CUSTOM_RULES) break;
    if (!isPlainObject(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim() || seenIds.has(item.id)) continue;
    if (typeof item.name !== 'string') continue;
    const name = item.name.trim().slice(0, MAX_CUSTOM_NAME_LEN);
    if (!name) continue;
    const pc = VALID_PLAYER_COUNTS.has(item.playerCount) ? item.playerCount : 2;
    const rules = normalizeRules(item.rules, pc);
    seenIds.add(item.id);
    out.push({ id: item.id, name, playerCount: pc, rules });
  }
  return out;
}

function normalizeRuleConfig(rawConfig, playerCount, customRules) {
  if (!isPlainObject(rawConfig)) {
    return createDefaultRuleConfig(playerCount);
  }
  const rules = normalizeRules(rawConfig.rules, playerCount);
  const presetId = typeof rawConfig.presetId === 'string' ? rawConfig.presetId : 'custom';

  const preset = getPresetById(presetId);
  if (preset) {
    return {
      presetId: preset.id,
      ruleName: preset.name,
      rules,
    };
  }

  const custom = customRules.find((c) => c.id === presetId);
  if (custom) {
    return {
      presetId: custom.id,
      ruleName: custom.name,
      rules,
    };
  }

  const fallbackName =
    typeof rawConfig.ruleName === 'string' && rawConfig.ruleName.trim()
      ? rawConfig.ruleName.trim().slice(0, MAX_CUSTOM_NAME_LEN)
      : '직접 설정';
  return {
    presetId: 'custom',
    ruleName: fallbackName,
    rules,
  };
}

export function validateSavedData(raw) {
  if (!isPlainObject(raw)) return null;
  if (raw.version !== STORE_VERSION) return null;

  // Backward-compatible: accept 2-element (old) or 3-element nyang
  if (
    !Array.isArray(raw.nyang) ||
    (raw.nyang.length !== 2 && raw.nyang.length !== 3) ||
    !raw.nyang.every((v) => isNonNegFinite(v))
  ) {
    return null;
  }
  const nyang = [
    Math.floor(raw.nyang[0]),
    Math.floor(raw.nyang[1]),
    raw.nyang.length === 3 ? Math.floor(raw.nyang[2]) : STARTING_NYANG,
  ];

  if (!VALID_LEVELS.has(raw.selectedLevel)) return null;
  if (!Number.isInteger(raw.nextFirstPlayer) || raw.nextFirstPlayer < 0 || raw.nextFirstPlayer > 2) {
    return null;
  }
  if (!isPosInt(raw.nextStakeMultiplier)) return null;
  if (typeof raw.soundEnabled !== 'boolean') return null;

  if (!isPlainObject(raw.stats)) return null;
  const byLevel = parseByLevelObject(raw.stats.byLevel);
  if (!byLevel) return null;

  let byPlayerCount;
  if (isPlainObject(raw.stats.byPlayerCount)) {
    const pc2 = parseByLevelObject(raw.stats.byPlayerCount[2] ?? raw.stats.byPlayerCount['2']);
    const pc3 = parseByLevelObject(raw.stats.byPlayerCount[3] ?? raw.stats.byPlayerCount['3']);
    byPlayerCount = {
      2: pc2 ?? deepClone(byLevel),
      3: pc3 ?? createEmptyByLevel(),
    };
  } else {
    byPlayerCount = {
      2: deepClone(byLevel),
      3: createEmptyByLevel(),
    };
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

    let lastPayments = null;
    if (
      Array.isArray(ag.lastPayments) &&
      ag.lastPayments.length === ag.state.players.length &&
      ag.lastPayments.every((v) => typeof v === 'number' && Number.isFinite(v))
    ) {
      lastPayments = ag.lastPayments.map((v) => Math.trunc(v));
    }

    const ruleName =
      typeof ag.ruleName === 'string' && ag.ruleName.trim()
        ? ag.ruleName.trim().slice(0, MAX_CUSTOM_NAME_LEN)
        : '표준';

    activeGame = {
      roundId: ag.roundId,
      aiLevel: ag.aiLevel,
      ruleName,
      state: deepClone(ag.state),
      settled: ag.settled,
      lastTransfer: ag.lastTransfer,
      lastPayments,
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
  const playerCount = VALID_PLAYER_COUNTS.has(raw.playerCount) ? raw.playerCount : 2;
  const pointValue = VALID_POINT_SET.has(raw.pointValue) ? raw.pointValue : 100;
  const customRules = normalizeCustomRules(raw.customRules);

  const rawRuleSettings = isPlainObject(raw.ruleSettings) ? raw.ruleSettings : {};
  const ruleSettings = {
    2: normalizeRuleConfig(rawRuleSettings[2] ?? rawRuleSettings['2'], 2, customRules),
    3: normalizeRuleConfig(rawRuleSettings[3] ?? rawRuleSettings['3'], 3, customRules),
  };

  return {
    version: STORE_VERSION,
    nyang,
    selectedLevel: raw.selectedLevel,
    playerCount,
    pointValue,
    nextFirstPlayer: raw.nextFirstPlayer,
    nextStakeMultiplier: raw.nextStakeMultiplier,
    soundEnabled: raw.soundEnabled,
    animSpeed,
    ruleSettings,
    customRules,
    stats: {
      byLevel: deepClone(byPlayerCount[2]),
      byPlayerCount,
      currentStreak: raw.stats.currentStreak,
      bestStreak: Math.max(raw.stats.bestStreak, raw.stats.currentStreak),
      maxWinNyang: Math.floor(raw.stats.maxWinNyang),
      opponents: normalizeOpponents(raw.stats.opponents, byPlayerCount),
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

function generateCustomRuleId() {
  const rand = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `custom-${Date.now().toString(36)}-${rand}`;
}

/**
 * Applies `payments` (length N, sum 0) to `nyang` without letting any player drop below 0.
 * Mirrors 2-player bankruptcy clamping while conserving total nyang across 2 or 3 players.
 */
function computeCappedDeltas(rawPayments, nyang, preferredWinner = null) {
  const n = rawPayments.length;
  const deltas = Array(n).fill(0);
  let totalOwed = 0;
  let totalPaid = 0;
  const receivers = [];

  for (let i = 0; i < n; i += 1) {
    const p = Math.trunc(rawPayments[i] || 0);
    if (p < 0) {
      const owed = -p;
      const paid = Math.min(owed, Math.max(0, nyang[i]));
      deltas[i] = -paid;
      totalOwed += owed;
      totalPaid += paid;
    } else if (p > 0) {
      receivers.push({ index: i, expected: p });
    }
  }

  if (receivers.length === 0 || totalPaid === 0) {
    return deltas;
  }

  if (totalPaid >= totalOwed) {
    for (const r of receivers) {
      deltas[r.index] = r.expected;
    }
    return deltas;
  }

  if (receivers.length === 1) {
    deltas[receivers[0].index] = totalPaid;
    return deltas;
  }

  const totalExpected = receivers.reduce((s, r) => s + r.expected, 0);
  let distributed = 0;
  for (const r of receivers) {
    const share = Math.floor((totalPaid * r.expected) / totalExpected);
    deltas[r.index] = share;
    distributed += share;
  }

  const remainder = totalPaid - distributed;
  if (remainder > 0) {
    const preferred =
      receivers.find((r) => r.index === preferredWinner) || receivers[0];
    deltas[preferred.index] += remainder;
  }

  return deltas;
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

  function setPlayerCount(count) {
    if (!VALID_PLAYER_COUNTS.has(count)) return getData();
    data.playerCount = count;
    save();
    return getData();
  }

  function setPointValue(value) {
    if (!VALID_POINT_SET.has(value)) return getData();
    data.pointValue = value;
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

  function getRuleConfig(playerCount = data.playerCount) {
    const pc = VALID_PLAYER_COUNTS.has(playerCount) ? playerCount : 2;
    return deepClone(data.ruleSettings[pc]);
  }

  function applyPreset(playerCount, presetId) {
    const pc = VALID_PLAYER_COUNTS.has(playerCount) ? playerCount : 2;
    const preset = getPresetById(presetId);
    if (!preset) return getData();
    data.ruleSettings[pc] = {
      presetId: preset.id,
      ruleName: preset.name,
      rules: getPresetRules(preset.id, pc),
    };
    save();
    return getData();
  }

  function setRuleOption(playerCount, key, value) {
    const pc = VALID_PLAYER_COUNTS.has(playerCount) ? playerCount : 2;
    const current = data.ruleSettings[pc]?.rules || DEFAULT_RULES(pc);
    const nextRules = normalizeRules({ ...current, [key]: value }, pc);
    data.ruleSettings[pc] = {
      presetId: 'custom',
      ruleName: '직접 설정',
      rules: nextRules,
    };
    save();
    return getData();
  }

  function resetRulesToStandard(playerCount = data.playerCount) {
    return applyPreset(playerCount, 'standard');
  }

  function saveCustomRule({ name, playerCount = data.playerCount, rules = null }) {
    const pc = VALID_PLAYER_COUNTS.has(playerCount) ? playerCount : 2;
    const trimmed = typeof name === 'string' ? name.trim().slice(0, MAX_CUSTOM_NAME_LEN) : '';
    if (!trimmed) {
      return { ok: false, reason: 'empty', data: getData() };
    }

    const normalized = normalizeRules(rules ?? data.ruleSettings[pc]?.rules, pc);
    const existingIdx = data.customRules.findIndex(
      (c) => c.name === trimmed && c.playerCount === pc,
    );

    let item;
    if (existingIdx !== -1) {
      item = {
        ...data.customRules[existingIdx],
        rules: normalized,
      };
      data.customRules[existingIdx] = item;
    } else {
      if (data.customRules.length >= MAX_CUSTOM_RULES) {
        return { ok: false, reason: 'limit', data: getData() };
      }
      item = {
        id: generateCustomRuleId(),
        name: trimmed,
        playerCount: pc,
        rules: normalized,
      };
      data.customRules.push(item);
    }

    data.ruleSettings[pc] = {
      presetId: item.id,
      ruleName: item.name,
      rules: deepClone(normalized),
    };
    save();
    return { ok: true, item: deepClone(item), data: getData() };
  }

  function applyCustomRule(playerCount, customId) {
    const pc = VALID_PLAYER_COUNTS.has(playerCount) ? playerCount : 2;
    const item = data.customRules.find((c) => c.id === customId);
    if (!item) return getData();
    data.ruleSettings[pc] = {
      presetId: item.id,
      ruleName: item.name,
      rules: normalizeRules(item.rules, pc),
    };
    save();
    return getData();
  }

  function deleteCustomRule(customId) {
    const idx = data.customRules.findIndex((c) => c.id === customId);
    if (idx === -1) return getData();
    data.customRules.splice(idx, 1);
    for (const pc of [2, 3]) {
      if (data.ruleSettings[pc]?.presetId === customId) {
        data.ruleSettings[pc].presetId = 'custom';
        data.ruleSettings[pc].ruleName = '직접 설정';
      }
    }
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
   * Ensures all participating players have positive nyang before starting a non-resumed new game.
   * Keeps existing nyang unless any participating player is at 0.
   */
  function prepareNewGameNyang(playerCount = data.playerCount) {
    const pc = VALID_PLAYER_COUNTS.has(playerCount) ? playerCount : 2;
    let bankrupt = false;
    for (let i = 0; i < pc; i += 1) {
      if (data.nyang[i] <= 0) {
        bankrupt = true;
        break;
      }
    }
    if (bankrupt) {
      data.nyang = [STARTING_NYANG, STARTING_NYANG, STARTING_NYANG];
      data.nextFirstPlayer = 0;
      data.nextStakeMultiplier = 1;
      save();
      return true;
    }
    return false;
  }

  function startRound({
    state,
    aiLevel = data.selectedLevel,
    ruleName = null,
    roundId = generateRoundId(),
  }) {
    const level = VALID_LEVELS.has(aiLevel) ? aiLevel : data.selectedLevel;
    const pc = Array.isArray(state?.players) && state.players.length === 3 ? 3 : 2;
    const resolvedRuleName =
      typeof ruleName === 'string' && ruleName.trim()
        ? ruleName.trim().slice(0, MAX_CUSTOM_NAME_LEN)
        : data.ruleSettings[pc]?.ruleName || '표준';

    data.activeGame = {
      roundId: String(roundId),
      aiLevel: level,
      ruleName: resolvedRuleName,
      state: deepClone(state),
      settled: false,
      lastTransfer: 0,
      lastPayments: null,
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
   * Applies result.payments (clamping so no player goes below 0),
   * updates nextFirstPlayer, nextStakeMultiplier, and stats for activeGame's playerCount & aiLevel.
   */
  function settleActiveGame() {
    const ag = data.activeGame;
    if (!ag || !ag.state || ag.state.phase !== 'ended' || !ag.state.result) {
      return {
        settled: false,
        actualTransfer: ag?.lastTransfer ?? 0,
        actualPayments: ag?.lastPayments ? ag.lastPayments.slice() : null,
        data: getData(),
      };
    }

    if (ag.settled || data.settledRoundIds.includes(ag.roundId)) {
      ag.settled = true;
      return {
        settled: false,
        actualTransfer: ag.lastTransfer,
        actualPayments: ag.lastPayments ? ag.lastPayments.slice() : null,
        data: getData(),
      };
    }

    const state = ag.state;
    const result = state.result;
    const playerCount = state.players.length === 3 ? 3 : 2;
    const levelStats = data.stats.byPlayerCount[playerCount][ag.aiLevel];

    let rawPayments;
    if (Array.isArray(result.payments) && result.payments.length === playerCount) {
      rawPayments = result.payments;
    } else if (result.winner !== null && result.loser !== null) {
      rawPayments = Array(playerCount).fill(0);
      rawPayments[result.winner] = result.money;
      rawPayments[result.loser] = -result.money;
    } else {
      rawPayments = Array(playerCount).fill(0);
    }

    const actualPayments = computeCappedDeltas(rawPayments, data.nyang, result.winner);
    for (let i = 0; i < playerCount; i += 1) {
      data.nyang[i] += actualPayments[i];
    }

    for (let i = 1; i < playerCount; i += 1) {
      const person = data.stats.opponents[i];
      if (result.winner === i) {
        person[playerCount].wins += 1;
        person.currentStreak += 1;
        person.bestStreak = Math.max(person.bestStreak, person.currentStreak);
        person.maxWinNyang = Math.max(person.maxWinNyang, actualPayments[i]);
      } else if (result.winner === null || result.winner === undefined) {
        person[playerCount].draws += 1;
      } else {
        person[playerCount].losses += 1;
        person.currentStreak = 0;
      }
    }

    let actualTransfer = 0;
    if (result.winner !== null && result.winner !== undefined) {
      actualTransfer = Math.max(0, actualPayments[result.winner]);
      data.nextFirstPlayer = result.winner;
      data.nextStakeMultiplier = result.nextStakeMultiplier ?? 1;

      if (result.winner === 0) {
        levelStats.wins += 1;
        data.stats.currentStreak += 1;
        if (data.stats.currentStreak > data.stats.bestStreak) {
          data.stats.bestStreak = data.stats.currentStreak;
        }
        if (actualPayments[0] > data.stats.maxWinNyang) {
          data.stats.maxWinNyang = actualPayments[0];
        }
      } else {
        levelStats.losses += 1;
        data.stats.currentStreak = 0;
      }
    } else {
      // 나가리: 선 유지, 다음 판 배수 이월, 연승은 유지 (즉시 보상은 위에서 이미 반영)
      actualTransfer = Math.max(0, actualPayments[0]);
      data.nextFirstPlayer = state.firstPlayer;
      const defaultNextStake =
        state.rules?.nagariDouble === false ? state.stakeMultiplier : state.stakeMultiplier * 2;
      data.nextStakeMultiplier = result.nextStakeMultiplier ?? defaultNextStake;
      levelStats.draws += 1;
    }

    if (playerCount === 2) {
      data.stats.byLevel[ag.aiLevel] = { ...levelStats };
    }

    ag.settled = true;
    ag.lastTransfer = actualTransfer;
    ag.lastPayments = actualPayments.slice();
    recordSettledId(ag.roundId);
    save();

    return { settled: true, actualTransfer, actualPayments, data: getData() };
  }

  /**
   * Abandons an in-progress round: records 1 loss to THAT round's playerCount & aiLevel
   * (not selectedLevel), resets currentStreak to 0, leaves nyang untouched, and clears activeGame.
   */
  function forfeitActiveGame() {
    if (!hasInProgressGame()) {
      return { forfeited: false, forfeitedLevel: null, forfeitedPlayerCount: null, data: getData() };
    }

    const ag = data.activeGame;
    const forfeitedLevel = ag.aiLevel;
    const forfeitedPlayerCount = ag.state.players.length === 3 ? 3 : 2;
    const levelStats = data.stats.byPlayerCount[forfeitedPlayerCount][forfeitedLevel];
    levelStats.losses += 1;
    if (forfeitedPlayerCount === 2) {
      data.stats.byLevel[forfeitedLevel] = { ...levelStats };
    }
    data.stats.currentStreak = 0;
    // 2인 판을 포기하면 달토끼의 1승이다. 3인 판은 이긴 사람이 없다.
    if (forfeitedPlayerCount === 2) {
      const person = data.stats.opponents[1];
      person[2].wins += 1;
      person.currentStreak += 1;
      person.bestStreak = Math.max(person.bestStreak, person.currentStreak);
    }
    recordSettledId(ag.roundId);
    data.activeGame = null;
    save();

    return { forfeited: true, forfeitedLevel, forfeitedPlayerCount, data: getData() };
  }

  function clearActiveGame() {
    data.activeGame = null;
    save();
    return getData();
  }

  function resetBankruptMatch() {
    data.nyang = [STARTING_NYANG, STARTING_NYANG, STARTING_NYANG];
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
    const keepPlayerCount = data.playerCount;
    const keepPointValue = data.pointValue;
    const keepRuleSettings = deepClone(data.ruleSettings);
    const keepCustomRules = deepClone(data.customRules);

    data = createDefaultData();
    data.soundEnabled = keepSound;
    data.selectedLevel = keepLevel;
    data.animSpeed = keepSpeed;
    data.playerCount = keepPlayerCount;
    data.pointValue = keepPointValue;
    data.ruleSettings = keepRuleSettings;
    data.customRules = keepCustomRules;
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
    setPlayerCount,
    setPointValue,
    setSoundEnabled,
    setAnimSpeed,
    getRuleConfig,
    applyPreset,
    setRuleOption,
    resetRulesToStandard,
    saveCustomRule,
    applyCustomRule,
    deleteCustomRule,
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
