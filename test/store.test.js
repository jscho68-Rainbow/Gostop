import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_CARD_IDS, collectAllCardIdsInState, createRng, getDeckIds } from '../src/cards.js';
import { applyAction, createGame, getLegalActions, createCustomState } from '../src/engine.js';
import { chooseAction, makeView } from '../src/ai.js';
import { getPresetRules } from '../src/rules.js';
import {
  MAX_CUSTOM_RULES,
  STARTING_NYANG,
  STORAGE_KEY,
  STORE_VERSION,
  createDefaultData,
  validateSavedData,
  createStore,
  validateGameState,
} from '../src/ui/store.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

function playToEnd(seed, firstPlayer = 0, level0 = 2, level1 = 2) {
  let state = createGame({ seed, firstPlayer, stakeMultiplier: 1, pointValue: 100 });
  const rng = createRng(seed * 313 + 7);
  let steps = 0;
  while (state.phase !== 'ended') {
    steps += 1;
    assert.ok(steps < 250, `Exceeded step limit on seed ${seed}`);
    const p = state.currentPlayer;
    const action = chooseAction(makeView(state, p), p === 0 ? level0 : level1, rng);
    ({ state } = applyAction(state, action));
  }
  return state;
}

function findEndedGame(predicate, maxSeed = 2000) {
  for (let seed = 1; seed <= maxSeed; seed += 1) {
    const state = playToEnd(seed, seed % 2, 2, 1);
    if (predicate(state)) return state;
  }
  throw new Error('Could not find matching ended game within seed budget');
}

// 나가리는 실제 대국에서 매우 드물어 상태를 직접 만든다.
function makeNagariState() {
  const used = ['5-pi-1', '7-pi-1', '8-pi-1'];
  const rest = ALL_CARD_IDS.filter((id) => !used.includes(id));
  const start = createCustomState({
    hands: [['5-pi-1'], []],
    captured: [[], rest],
    table: ['7-pi-1'],
    deck: ['8-pi-1'],
  });
  // 상대가 먹은 패는 점수 판정에 쓰이지 않는 상황(내 차례에 끝남)
  const { state } = applyAction(start, { type: 'play', cardId: '5-pi-1' });
  assert.equal(state.result.reason, 'nagari');
  return state;
}

function findGameAtPhase(targetPhase, maxSeed = 300) {
  for (let seed = 1; seed <= maxSeed; seed += 1) {
    let state = createGame({ seed, firstPlayer: 0, stakeMultiplier: 1, pointValue: 100 });
    const rng = createRng(seed * 911);
    while (state.phase !== 'ended') {
      if (state.phase === targetPhase) {
        return state;
      }
      const p = state.currentPlayer;
      const action = chooseAction(makeView(state, p), 2, rng);
      ({ state } = applyAction(state, action));
    }
  }
  throw new Error(`Could not find state with phase=${targetPhase}`);
}

test('store saves under key dalbit-matgo and restores all fields accurately', () => {
  const storage = createMemoryStorage();
  const store1 = createStore(storage);

  store1.setSelectedLevel(3);
  store1.setSoundEnabled(false);
  store1.setAnimSpeed('fast');

  let state = createGame({ seed: 101, firstPlayer: 0, stakeMultiplier: 1, pointValue: 100 });
  const rng = createRng(101);
  for (let i = 0; i < 4 && state.phase !== 'ended'; i += 1) {
    const action = chooseAction(makeView(state, state.currentPlayer), 2, rng);
    ({ state } = applyAction(state, action));
  }

  store1.startRound({ state, aiLevel: 3, roundId: 'round-save-restore' });

  const rawJson = storage.getItem(STORAGE_KEY);
  assert.ok(typeof rawJson === 'string' && rawJson.length > 0, 'Expected data under dalbit-matgo key');

  const store2 = createStore(storage);
  const restored = store2.getData();

  assert.equal(restored.version, STORE_VERSION);
  assert.deepEqual(restored.nyang, [STARTING_NYANG, STARTING_NYANG, STARTING_NYANG]);
  assert.equal(restored.selectedLevel, 3);
  assert.equal(restored.soundEnabled, false);
  assert.equal(restored.animSpeed, 'fast');
  assert.equal(restored.nextFirstPlayer, 0);
  assert.equal(restored.nextStakeMultiplier, 1);
  assert.equal(store2.hasInProgressGame(), state.phase !== 'ended');
  assert.equal(restored.activeGame.roundId, 'round-save-restore');
  assert.equal(restored.activeGame.aiLevel, 3);
  assert.equal(restored.activeGame.settled, false);
  assert.deepEqual(restored.activeGame.state, state);
});

test('store falls back to defaults on corrupted JSON, wrong version, or invalid card state', () => {
  const defaults = createDefaultData();

  const corruptedInputs = [
    '{not valid json',
    'null',
    '[]',
    JSON.stringify({ ...defaults, version: STORE_VERSION + 1 }),
    JSON.stringify({ ...defaults, nyang: [-500, 100000] }),
    JSON.stringify({ ...defaults, selectedLevel: 99 }),
    JSON.stringify({
      ...defaults,
      activeGame: {
        roundId: 'bad-state',
        aiLevel: 2,
        settled: false,
        lastTransfer: 0,
        state: {
          ...createGame({ seed: 5, firstPlayer: 0 }),
          deck: ['non-existent-card'],
        },
      },
    }),
  ];

  for (const raw of corruptedInputs) {
    const storage = createMemoryStorage({ [STORAGE_KEY]: raw });
    const store = createStore(storage);
    const data = store.getData();
    assert.deepEqual(data, defaults);
    assert.equal(store.hasInProgressGame(), false);
  }
});

test('store operates normally when storage throws exceptions or is unavailable', () => {
  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError: storage blocked');
    },
    setItem() {
      throw new Error('QuotaExceededError: storage full');
    },
    removeItem() {
      throw new Error('SecurityError: remove blocked');
    },
  };

  for (const backend of [throwingStorage, null]) {
    const store = createStore(backend);
    assert.deepEqual(store.getData(), createDefaultData());

    store.setSelectedLevel(1);
    store.setSoundEnabled(false);
    const state = createGame({ seed: 77, firstPlayer: 0 });
    store.startRound({ state, aiLevel: 1, roundId: 'mem-round' });

    const data = store.getData();
    assert.equal(data.selectedLevel, 1);
    assert.equal(data.soundEnabled, false);
    assert.equal(data.activeGame.roundId, 'mem-round');
  }
});

test('store prevents double settlement across repeated calls and reloads', () => {
  const storage = createMemoryStorage();
  const store1 = createStore(storage);

  const p0WinState = findEndedGame((s) => s.result.winner === 0 && s.result.money > 0);
  store1.startRound({ state: p0WinState, aiLevel: 2, roundId: 'no-double-settle' });

  const first = store1.settleActiveGame();
  assert.equal(first.settled, true);
  assert.ok(first.actualTransfer > 0);
  assert.equal(first.data.nyang[0], STARTING_NYANG + first.actualTransfer);
  assert.equal(first.data.nyang[1], STARTING_NYANG - first.actualTransfer);
  assert.equal(first.data.stats.byLevel[2].wins, 1);
  assert.equal(first.data.stats.currentStreak, 1);

  // Calling settleActiveGame a second time must be a no-op
  const second = store1.settleActiveGame();
  assert.equal(second.settled, false);
  assert.deepEqual(second.data.nyang, first.data.nyang);
  assert.equal(second.data.stats.byLevel[2].wins, 1);
  assert.equal(second.data.stats.currentStreak, 1);

  // Reloading from storage and trying to settle again must also be a no-op
  const store2 = createStore(storage);
  const third = store2.settleActiveGame();
  assert.equal(third.settled, false);
  assert.deepEqual(third.data.nyang, first.data.nyang);
  assert.equal(third.data.stats.byLevel[2].wins, 1);

  // Even if activeGame.settled were flipped to false externally, settledRoundIds guards it
  const tampered = JSON.parse(storage.getItem(STORAGE_KEY));
  tampered.activeGame.settled = false;
  storage.setItem(STORAGE_KEY, JSON.stringify(tampered));

  const store3 = createStore(storage);
  const fourth = store3.settleActiveGame();
  assert.equal(fourth.settled, false);
  assert.deepEqual(fourth.data.nyang, first.data.nyang);
  assert.equal(fourth.data.stats.byLevel[2].wins, 1);
});

test('store tracks per-level stats, streaks, maxWinNyang, nagari, and bankrupt nyang reset', () => {
  const storage = createMemoryStorage();
  const store = createStore(storage);

  const winStateA = findEndedGame((s) => s.result.winner === 0 && s.result.money > 0);
  const winStateB = findEndedGame(
    (s) => s.result.winner === 0 && s.result.money > 0 && s.seed !== winStateA.seed,
  );
  const loseState = findEndedGame((s) => s.result.winner === 1 && s.result.money > 0);
  const nagariState = makeNagariState();

  // Win #1 against Lv.1
  store.startRound({ state: winStateA, aiLevel: 1, roundId: 'w1' });
  const r1 = store.settleActiveGame();
  assert.equal(r1.data.stats.byLevel[1].wins, 1);
  assert.equal(r1.data.stats.currentStreak, 1);
  assert.equal(r1.data.stats.bestStreak, 1);
  assert.equal(r1.data.nextFirstPlayer, 0);

  // Win #2 against Lv.3
  store.startRound({ state: winStateB, aiLevel: 3, roundId: 'w2' });
  const r2 = store.settleActiveGame();
  assert.equal(r2.data.stats.byLevel[3].wins, 1);
  assert.equal(r2.data.stats.currentStreak, 2);
  assert.equal(r2.data.stats.bestStreak, 2);
  assert.equal(r2.data.stats.maxWinNyang, Math.max(r1.actualTransfer, r2.actualTransfer));

  // Nagari against Lv.2: increments draws, doubles stake multiplier, keeps streak
  store.startRound({ state: nagariState, aiLevel: 2, roundId: 'd1' });
  const r3 = store.settleActiveGame();
  assert.equal(r3.data.stats.byLevel[2].draws, 1);
  assert.equal(r3.data.stats.currentStreak, 2);
  assert.equal(r3.data.nextStakeMultiplier, nagariState.result.nextStakeMultiplier);

  // Loss against Lv.2: increments Lv.2 losses, breaks currentStreak, preserves bestStreak
  store.startRound({ state: loseState, aiLevel: 2, roundId: 'l1' });
  const r4 = store.settleActiveGame();
  assert.equal(r4.data.stats.byLevel[2].losses, 1);
  assert.equal(r4.data.stats.currentStreak, 0);
  assert.equal(r4.data.stats.bestStreak, 2);
  assert.equal(r4.data.nextFirstPlayer, 1);

  // Non-bankrupt new game keeps carried-over nyang
  const nyangBefore = r4.data.nyang.slice();
  const wasResetNonBankrupt = store.prepareNewGameNyang();
  assert.equal(wasResetNonBankrupt, false);
  assert.deepEqual(store.getData().nyang, nyangBefore);

  // Bankrupt side resets both players to 100,000 nyang on new game
  const raw = JSON.parse(storage.getItem(STORAGE_KEY));
  raw.nyang = [0, 200000];
  raw.nextFirstPlayer = 1;
  raw.nextStakeMultiplier = 4;
  storage.setItem(STORAGE_KEY, JSON.stringify(raw));

  const storeBankrupt = createStore(storage);
  const wasResetBankrupt = storeBankrupt.prepareNewGameNyang();
  assert.equal(wasResetBankrupt, true);
  assert.deepEqual(storeBankrupt.getData().nyang, [STARTING_NYANG, STARTING_NYANG, STARTING_NYANG]);
  assert.equal(storeBankrupt.getData().nextFirstPlayer, 0);
  assert.equal(storeBankrupt.getData().nextStakeMultiplier, 1);
});

test('forfeit records 1 loss to the abandoned round level (not selectedLevel), breaks streak, and keeps nyang', () => {
  const storage = createMemoryStorage();
  const store = createStore(storage);

  // Establish a 2-win streak and non-default nyang
  const win1 = findEndedGame((s) => s.result.winner === 0 && s.result.money > 0);
  const win2 = findEndedGame(
    (s) => s.result.winner === 0 && s.result.money > 0 && s.seed !== win1.seed,
  );
  store.startRound({ state: win1, aiLevel: 1, roundId: 'pre-w1' });
  store.settleActiveGame();
  store.startRound({ state: win2, aiLevel: 1, roundId: 'pre-w2' });
  store.settleActiveGame();

  const beforeForfeit = store.getData();
  assert.equal(beforeForfeit.stats.currentStreak, 2);
  assert.equal(beforeForfeit.stats.bestStreak, 2);
  const savedNyang = beforeForfeit.nyang.slice();

  // Start an in-progress round at Level 3
  const inProgress = findGameAtPhase('play');
  store.startRound({ state: inProgress, aiLevel: 3, roundId: 'abandon-lv3' });
  assert.equal(store.hasInProgressGame(), true);

  // User changes dropdown/selector on start screen to Level 1 before clicking New Game
  store.setSelectedLevel(1);

  const res = store.forfeitActiveGame();
  assert.equal(res.forfeited, true);
  assert.equal(res.forfeitedLevel, 3);

  const after = store.getData();
  assert.equal(after.stats.byLevel[3].losses, 1, 'Loss must be recorded on the round level (Lv.3)');
  assert.equal(after.stats.byLevel[1].losses, 0, 'Loss must NOT be recorded on newly selected level (Lv.1)');
  assert.equal(after.stats.currentStreak, 0, 'Forfeit must break current streak');
  assert.equal(after.stats.bestStreak, 2, 'Forfeit must preserve best streak');
  assert.deepEqual(after.nyang, savedNyang, 'Forfeit must not move nyang');
  assert.equal(store.hasInProgressGame(), false);

  // Calling forfeit again does nothing
  const secondForfeit = store.forfeitActiveGame();
  assert.equal(secondForfeit.forfeited, false);
  assert.equal(store.getData().stats.byLevel[3].losses, 1);
});

test('restored state from storage continues cleanly with applyAction across play, chooseMatch, and goStop phases', () => {
  for (const targetPhase of ['play', 'chooseMatch', 'goStop']) {
    const storage = createMemoryStorage();
    const store1 = createStore(storage);

    const midState = findGameAtPhase(targetPhase);
    store1.startRound({ state: midState, aiLevel: 2, roundId: `resume-${targetPhase}` });

    // Reload from serialized JSON in a fresh store instance
    const store2 = createStore(storage);
    assert.equal(store2.hasInProgressGame(), true);
    let state = store2.getActiveGame().state;
    assert.equal(state.phase, targetPhase);

    const rng = createRng(777);
    let steps = 0;
    while (state.phase !== 'ended') {
      steps += 1;
      assert.ok(steps < 250, `Exceeded step limit resuming from ${targetPhase}`);
      const legal = getLegalActions(state);
      assert.ok(legal.length > 0, `Expected legal actions in phase ${state.phase}`);

      const action = chooseAction(makeView(state, state.currentPlayer), 2, rng);
      ({ state } = applyAction(state, action));
      store2.updateActiveGameState(state);

      // Verify 51-card conservation at every step after restore
      const allIds = collectAllCardIdsInState(state);
      assert.equal(allIds.length, ALL_CARD_IDS.length);
      assert.equal(new Set(allIds).size, ALL_CARD_IDS.length);
    }

    const settled = store2.settleActiveGame();
    assert.equal(settled.settled, true);
    assert.equal(store2.hasInProgressGame(), false);
  }
});

test('old saved data without animSpeed loads unchanged and defaults animSpeed to normal', () => {
  const inProgress = findGameAtPhase('play');
  const legacyPayload = {
    version: STORE_VERSION,
    nyang: [134500, 65500],
    selectedLevel: 3,
    nextFirstPlayer: 1,
    nextStakeMultiplier: 2,
    soundEnabled: false,
    stats: {
      byLevel: {
        1: { wins: 2, losses: 1, draws: 0 },
        2: { wins: 4, losses: 2, draws: 1 },
        3: { wins: 1, losses: 0, draws: 0 },
      },
      currentStreak: 3,
      bestStreak: 5,
      maxWinNyang: 24000,
    },
    activeGame: {
      roundId: 'legacy-round-1',
      aiLevel: 3,
      state: inProgress,
      settled: false,
      lastTransfer: 0,
    },
    settledRoundIds: ['old-r1'],
  };
  assert.equal('animSpeed' in legacyPayload, false);

  const storage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify(legacyPayload),
  });
  const store = createStore(storage);
  const data = store.getData();

  assert.equal(data.animSpeed, 'normal');
  assert.deepEqual(data.nyang, [134500, 65500, STARTING_NYANG]);
  assert.equal(data.playerCount, 2);
  assert.equal(data.pointValue, 100);
  assert.equal(data.selectedLevel, 3);
  assert.equal(data.nextFirstPlayer, 1);
  assert.equal(data.nextStakeMultiplier, 2);
  assert.equal(data.soundEnabled, false);
  assert.equal(data.stats.currentStreak, 3);
  assert.equal(data.stats.bestStreak, 5);
  assert.equal(data.stats.maxWinNyang, 24000);
  assert.deepEqual(data.stats.byLevel[2], { wins: 4, losses: 2, draws: 1 });
  assert.deepEqual(data.stats.byPlayerCount[2][2], { wins: 4, losses: 2, draws: 1 });
  assert.equal(store.hasInProgressGame(), true);
  assert.equal(data.activeGame.roundId, 'legacy-round-1');
  assert.deepEqual(data.activeGame.state, inProgress);
});

test('resetAllRecords preserves animSpeed alongside soundEnabled and selectedLevel', () => {
  const storage = createMemoryStorage();
  const store = createStore(storage);

  store.setSelectedLevel(3);
  store.setSoundEnabled(false);
  store.setAnimSpeed('fast');

  const winState = findEndedGame((s) => s.result.winner === 0 && s.result.money > 0);
  store.startRound({ state: winState, aiLevel: 3, roundId: 'before-reset' });
  store.settleActiveGame();

  store.resetAllRecords();

  const reloaded = createStore(storage).getData();
  assert.equal(reloaded.animSpeed, 'fast');
  assert.equal(reloaded.soundEnabled, false);
  assert.equal(reloaded.selectedLevel, 3);
  assert.deepEqual(reloaded.nyang, [STARTING_NYANG, STARTING_NYANG, STARTING_NYANG]);
  assert.equal(reloaded.stats.currentStreak, 0);
  assert.equal(reloaded.stats.bestStreak, 0);
  assert.equal(reloaded.stats.maxWinNyang, 0);
  assert.deepEqual(reloaded.stats.byLevel[3], { wins: 0, losses: 0, draws: 0 });
  assert.equal(reloaded.activeGame, null);
});

test('legacy saved state without rules/sidePayments/openingEvents loads and continues cleanly', () => {
  const fullState = findGameAtPhase('play');
  const legacyState = JSON.parse(JSON.stringify(fullState));
  delete legacyState.rules;
  delete legacyState.sidePayments;
  delete legacyState.openingEvents;
  delete legacyState.turnCaptured;
  for (const p of legacyState.players) {
    delete p.turnsTaken;
    delete p.firstPpukStreak;
    delete p.hasThreePairs;
    delete p.teukpiClaimed;
  }

  const legacyPayload = {
    version: STORE_VERSION,
    nyang: [120000, 80000],
    selectedLevel: 2,
    nextFirstPlayer: 0,
    nextStakeMultiplier: 1,
    soundEnabled: true,
    stats: {
      byLevel: {
        1: { wins: 1, losses: 0, draws: 0 },
        2: { wins: 3, losses: 2, draws: 1 },
        3: { wins: 0, losses: 1, draws: 0 },
      },
      currentStreak: 1,
      bestStreak: 2,
      maxWinNyang: 9000,
    },
    activeGame: {
      roundId: 'very-old-round',
      aiLevel: 2,
      state: legacyState,
      settled: false,
      lastTransfer: 0,
    },
    settledRoundIds: [],
  };

  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(legacyPayload) });
  const store = createStore(storage);
  const data = store.getData();

  assert.equal(store.hasInProgressGame(), true);
  assert.deepEqual(data.nyang, [120000, 80000, STARTING_NYANG]);
  assert.equal(data.playerCount, 2);
  assert.deepEqual(data.stats.byPlayerCount[2][2], { wins: 3, losses: 2, draws: 1 });
  assert.deepEqual(data.stats.byPlayerCount[3][2], { wins: 0, losses: 0, draws: 0 });

  // Resumed legacy state plays cleanly to completion
  let state = store.getActiveGame().state;
  const rng = createRng(404);
  let steps = 0;
  while (state.phase !== 'ended') {
    steps += 1;
    assert.ok(steps < 250);
    const action = chooseAction(makeView(state, state.currentPlayer), 2, rng);
    ({ state } = applyAction(state, action));
  }
  store.updateActiveGameState(state);
  const settled = store.settleActiveGame();
  assert.equal(settled.settled, true);
  // 2-player round must not touch 3rd player's nyang
  assert.equal(settled.data.nyang[2], STARTING_NYANG);
});

test('3-player game with 5 bonus cards saves, validates, reloads, and resumes to completion', () => {
  const storage = createMemoryStorage();
  const store1 = createStore(storage);
  const gangwonRules = getPresetRules('gangwon', 3);
  assert.equal(gangwonRules.bonusCards, 5);

  let state = createGame({
    seed: 55,
    players: 3,
    firstPlayer: 0,
    stakeMultiplier: 1,
    pointValue: 500,
    rules: gangwonRules,
  });
  const rng = createRng(55);
  for (let i = 0; i < 6 && state.phase !== 'ended'; i += 1) {
    const action = chooseAction(makeView(state, state.currentPlayer), 2, rng);
    ({ state } = applyAction(state, action));
  }

  assert.equal(validateGameState(state), true);

  // Missing a card must fail validation
  const broken = JSON.parse(JSON.stringify(state));
  broken.deck.pop();
  assert.equal(validateGameState(broken), false);

  store1.setPlayerCount(3);
  store1.startRound({ state, aiLevel: 2, ruleName: '강원식', roundId: 'round-3p-gangwon' });

  const store2 = createStore(storage);
  assert.equal(store2.getData().playerCount, 3);
  assert.equal(store2.hasInProgressGame(), state.phase !== 'ended');

  let resumed = store2.getActiveGame().state;
  assert.equal(resumed.players.length, 3);
  assert.equal(resumed.rules.bonusCards, 5);
  assert.equal(store2.getActiveGame().ruleName, '강원식');

  let steps = 0;
  const expectedIds = getDeckIds(5);
  while (resumed.phase !== 'ended') {
    steps += 1;
    assert.ok(steps < 300);
    const action = chooseAction(makeView(resumed, resumed.currentPlayer), 2, rng);
    ({ state: resumed } = applyAction(resumed, action));
    store2.updateActiveGameState(resumed);

    const allIds = collectAllCardIdsInState(resumed);
    assert.equal(allIds.length, expectedIds.length);
    assert.equal(new Set(allIds).size, expectedIds.length);
  }

  const settled = store2.settleActiveGame();
  assert.equal(settled.settled, true);
  assert.equal(
    settled.data.nyang[0] + settled.data.nyang[1] + settled.data.nyang[2],
    STARTING_NYANG * 3,
  );
  // 3p settlement updates 3p stats only (2p byLevel stays untouched)
  assert.deepEqual(settled.data.stats.byLevel[2], { wins: 0, losses: 0, draws: 0 });
  const rec3 = settled.data.stats.byPlayerCount[3][2];
  assert.equal(rec3.wins + rec3.losses + rec3.draws, 1);
});

test('3-player settlement applies result.payments, nagari sidePayments, bankruptcy cap, and prevents double settle', () => {
  // 1. 3p win with payments (including gobak payer paying both shares)
  const storage = createMemoryStorage();
  const store = createStore(storage);

  let state3p = null;
  for (let seed = 1; seed <= 200; seed += 1) {
    let s = createGame({ seed, players: 3, firstPlayer: 0, pointValue: 100 });
    const rng = createRng(seed * 419 + 3);
    while (s.phase !== 'ended') {
      const action = chooseAction(makeView(s, s.currentPlayer), 2, rng);
      ({ state: s } = applyAction(s, action));
    }
    if (s.result.winner === 0 && s.result.payments[0] > 0) {
      state3p = s;
      break;
    }
  }
  assert.ok(state3p, 'Expected a 3p game won by player 0');

  store.startRound({ state: state3p, aiLevel: 3, roundId: 'settle-3p-1' });
  const res1 = store.settleActiveGame();
  assert.equal(res1.settled, true);
  assert.deepEqual(res1.actualPayments, state3p.result.payments);
  for (let i = 0; i < 3; i += 1) {
    assert.equal(res1.data.nyang[i], STARTING_NYANG + state3p.result.payments[i]);
  }
  assert.equal(res1.data.stats.byPlayerCount[3][3].wins, 1);
  assert.equal(res1.data.stats.byLevel[3].wins, 0);

  // Double settle is a no-op
  const res2 = store.settleActiveGame();
  assert.equal(res2.settled, false);
  assert.deepEqual(res2.data.nyang, res1.data.nyang);

  // 2. 3p nagari with sidePayments still transfers immediate rewards
  const base3p = createGame({ seed: 10, players: 3, firstPlayer: 1, pointValue: 100 });
  const nagariWithSide = JSON.parse(JSON.stringify(base3p));
  nagariWithSide.phase = 'ended';
  nagariWithSide.sidePayments = [2000, -1000, -1000];
  nagariWithSide.result = {
    winner: null,
    loser: null,
    losers: [],
    reason: 'nagari',
    declaredBy: null,
    autoStop: false,
    baseScore: 0,
    goCount: 0,
    scoreBeforeMultipliers: 0,
    winnerBreakdown: null,
    breakdown: null,
    perLoser: [],
    loserBreakdown: null,
    multipliers: [],
    totalMultiplier: 1,
    finalScore: 0,
    pointValue: 100,
    money: 0,
    winPayments: [0, 0, 0],
    sidePayments: [2000, -1000, -1000],
    payments: [2000, -1000, -1000],
    gobakPayer: null,
    nextStakeMultiplier: 2,
  };

  const nyangBeforeNagari = store.getData().nyang.slice();
  store.startRound({ state: nagariWithSide, aiLevel: 1, roundId: 'settle-3p-nagari-side' });
  const resNagari = store.settleActiveGame();
  assert.equal(resNagari.settled, true);
  assert.equal(resNagari.data.nyang[0], nyangBeforeNagari[0] + 2000);
  assert.equal(resNagari.data.nyang[1], nyangBeforeNagari[1] - 1000);
  assert.equal(resNagari.data.nyang[2], nyangBeforeNagari[2] - 1000);
  assert.equal(resNagari.data.stats.byPlayerCount[3][1].draws, 1);

  // 3. 3p bankruptcy clamping prevents negative nyang while conserving total
  const raw = JSON.parse(storage.getItem(STORAGE_KEY));
  raw.nyang = [100000, 300, 50000];
  storage.setItem(STORAGE_KEY, JSON.stringify(raw));

  const storeClamp = createStore(storage);
  const bigWin3p = JSON.parse(JSON.stringify(base3p));
  bigWin3p.phase = 'ended';
  bigWin3p.result = {
    ...nagariWithSide.result,
    winner: 0,
    reason: 'stop',
    money: 5000,
    payments: [5000, -2500, -2500],
    sidePayments: [0, 0, 0],
    nextStakeMultiplier: 1,
  };
  storeClamp.startRound({ state: bigWin3p, aiLevel: 2, roundId: 'settle-3p-clamp' });
  const resClamp = storeClamp.settleActiveGame();
  assert.equal(resClamp.settled, true);
  assert.deepEqual(resClamp.actualPayments, [2800, -300, -2500]);
  assert.deepEqual(resClamp.data.nyang, [102800, 0, 47500]);

  // prepareNewGameNyang(3) detects player 1 bankruptcy and resets all 3
  assert.equal(storeClamp.prepareNewGameNyang(3), true);
  assert.deepEqual(storeClamp.getData().nyang, [STARTING_NYANG, STARTING_NYANG, STARTING_NYANG]);
});

test('store manages per-player-count rule settings, presets, pointValue, and custom rules (max 5)', () => {
  const storage = createMemoryStorage();
  const store1 = createStore(storage);

  // Separate presets for 2p and 3p
  store1.applyPreset(3, 'gyeongsang');
  store1.setPointValue(500);

  const cfg2 = store1.getRuleConfig(2);
  const cfg3 = store1.getRuleConfig(3);
  assert.equal(cfg2.presetId, 'standard');
  assert.equal(cfg2.rules.winScore, 7);
  assert.equal(cfg2.rules.pibakMax, 7);
  assert.equal(cfg3.presetId, 'gyeongsang');
  assert.equal(cfg3.ruleName, '경상식');
  assert.equal(cfg3.rules.winScore, 3);
  assert.equal(cfg3.rules.pibakMax, 5);
  assert.equal(cfg3.rules.choPigSsangpi, true);
  assert.equal(cfg3.rules.biGodori, true);

  // Changing an option switches name to "직접 설정"
  store1.setRuleOption(3, 'danScore', 5);
  const customEdited = store1.getRuleConfig(3);
  assert.equal(customEdited.presetId, 'custom');
  assert.equal(customEdited.ruleName, '직접 설정');
  assert.equal(customEdited.rules.danScore, 5);

  // Save custom rules up to MAX_CUSTOM_RULES (5)
  const savedIds = [];
  for (let i = 1; i <= MAX_CUSTOM_RULES; i += 1) {
    const res = store1.saveCustomRule({ name: `우리 집 규칙 ${i}`, playerCount: 3 });
    assert.equal(res.ok, true);
    savedIds.push(res.item.id);
  }
  const overLimit = store1.saveCustomRule({ name: '초과 규칙', playerCount: 3 });
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.reason, 'limit');

  // Empty name rejected
  const emptyRes = store1.saveCustomRule({ name: '   ', playerCount: 3 });
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.reason, 'empty');

  // Reload from storage and verify everything persisted
  const store2 = createStore(storage);
  const d2 = store2.getData();
  assert.equal(d2.pointValue, 500);
  assert.equal(d2.customRules.length, MAX_CUSTOM_RULES);
  assert.equal(d2.ruleSettings[3].ruleName, '우리 집 규칙 5');

  // Reset to standard, then load a saved custom rule, then delete it
  store2.resetRulesToStandard(3);
  assert.equal(store2.getRuleConfig(3).presetId, 'standard');
  assert.equal(store2.getRuleConfig(3).rules.danScore, 3);

  store2.applyCustomRule(3, savedIds[0]);
  assert.equal(store2.getRuleConfig(3).ruleName, '우리 집 규칙 1');
  assert.equal(store2.getRuleConfig(3).rules.danScore, 5);

  store2.deleteCustomRule(savedIds[0]);
  assert.equal(store2.getData().customRules.length, MAX_CUSTOM_RULES - 1);
  assert.equal(store2.getRuleConfig(3).presetId, 'custom');
  assert.equal(store2.getRuleConfig(3).ruleName, '직접 설정');

  // resetAllRecords preserves rules, customRules, pointValue, playerCount
  store2.setPlayerCount(3);
  store2.resetAllRecords();
  const afterReset = createStore(storage).getData();
  assert.equal(afterReset.playerCount, 3);
  assert.equal(afterReset.pointValue, 500);
  assert.equal(afterReset.customRules.length, MAX_CUSTOM_RULES - 1);
  assert.equal(afterReset.ruleSettings[3].rules.danScore, 5);
});

test('사람별 성적: 옛 저장은 내 전적에서 옮기고, 3인 승자는 그 컴퓨터에게 기록한다', () => {
  const data = createDefaultData();
  delete data.stats.opponents;
  data.stats.byPlayerCount[2][2] = { wins: 3, losses: 2, draws: 1 };
  data.stats.byPlayerCount[3][1] = { wins: 4, losses: 5, draws: 0 };
  const loaded = validateSavedData(data);
  assert.deepEqual(loaded.stats.opponents[1][2], { wins: 2, losses: 3, draws: 1 });
  assert.deepEqual(loaded.stats.opponents[2][3], { wins: 0, losses: 4, draws: 0 });
  assert.deepEqual(validateSavedData(loaded).stats.opponents, loaded.stats.opponents);
});
