import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng, shuffle } from '../src/cards.js';
import {
  applyAction,
  createCustomState,
  createGame,
  getLegalActions,
} from '../src/engine.js';
import { chooseAction, makeView } from '../src/ai.js';

function collectStringsDeep(value, out = []) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStringsDeep(item, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectStringsDeep(v, out);
  }
  return out;
}

function isSameAction(a, b) {
  if (a.type !== b.type) return false;
  if (a.type === 'play') {
    return a.cardId === b.cardId && Boolean(a.shake) === Boolean(b.shake);
  }
  if (a.type === 'bomb') {
    return a.month === b.month;
  }
  if (a.type === 'chooseMatch') {
    return a.cardId === b.cardId;
  }
  return true;
}

function playSingleGame(seed, firstPlayer, levelP0, levelP1, aiSeed) {
  let state = createGame({ seed, firstPlayer, stakeMultiplier: 1, pointValue: 100 });
  const aiRng = createRng(aiSeed);
  let steps = 0;

  while (state.phase !== 'ended') {
    steps += 1;
    assert.ok(steps < 200, `Game exceeded step limit (seed=${seed})`);

    const playerIdx = state.currentPlayer;
    const level = playerIdx === 0 ? levelP0 : levelP1;
    const view = makeView(state, playerIdx);
    const legal = getLegalActions(state);
    const action = chooseAction(view, level, aiRng);

    assert.ok(
      legal.some((candidate) => isSameAction(candidate, action)),
      `Illegal action returned by Lv.${level} in phase ${state.phase}: ${JSON.stringify(action)}`,
    );

    ({ state } = applyAction(state, action));
  }

  return state.result;
}

test('makeView never contains opponent hand card IDs or deck card IDs', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    let state = createGame({ seed, firstPlayer: seed % 2 });
    const aiRng = createRng(seed * 997);

    while (state.phase !== 'ended') {
      for (const playerIdx of [0, 1]) {
        const view = makeView(state, playerIdx);
        const strings = new Set(collectStringsDeep(view));
        const oppHand = state.players[1 - playerIdx].hand;

        assert.equal(view.opponent.handCount, oppHand.length);
        assert.equal(view.deckCount, state.deck.length);
        assert.equal('hand' in view.opponent, false);
        assert.equal('deck' in view, false);
        assert.equal('seed' in view, false);

        for (const hiddenId of oppHand) {
          assert.equal(
            strings.has(hiddenId),
            false,
            `Opponent hand card ${hiddenId} leaked into view (seed=${seed}, phase=${state.phase})`,
          );
        }
        for (const deckId of state.deck) {
          assert.equal(
            strings.has(deckId),
            false,
            `Deck card ${deckId} leaked into view (seed=${seed}, phase=${state.phase})`,
          );
        }
      }

      const activeView = makeView(state, state.currentPlayer);
      const action = chooseAction(activeView, 2, aiRng);
      ({ state } = applyAction(state, action));
    }
  }
});

test('chooseAction returns the exact same action for identical views with different hidden cards', () => {
  let baseState = null;
  for (let s = 12345; s < 13000; s += 1) {
    const candidate = createGame({ seed: s, firstPlayer: 0 });
    if (candidate.phase === 'play') {
      baseState = candidate;
      break;
    }
  }
  assert.ok(baseState, 'Failed to find non-chongtong starting state');

  // Re-deal opponent hand and deck arbitrarily while keeping player 0 hand, table, captured identical
  const hiddenPool = [...baseState.players[1].hand, ...baseState.deck];
  const reshuffled = shuffle(hiddenPool, createRng(99999));
  const altOppHand = reshuffled.slice(0, baseState.players[1].hand.length);
  const altDeck = reshuffled.slice(baseState.players[1].hand.length);

  const altState = createCustomState({
    seed: 54321,
    firstPlayer: baseState.firstPlayer,
    currentPlayer: baseState.currentPlayer,
    hands: [baseState.players[0].hand, altOppHand],
    captured: [baseState.players[0].captured, baseState.players[1].captured],
    table: baseState.table,
    deck: altDeck,
  });

  const viewA = makeView(baseState, 0);
  const viewB = makeView(altState, 0);
  assert.deepEqual(viewA, viewB);

  for (const level of [1, 2, 3]) {
    for (let trial = 1; trial <= 10; trial += 1) {
      const actionA = chooseAction(viewA, level, createRng(trial * 31));
      const actionB = chooseAction(viewB, level, createRng(trial * 31));
      assert.deepEqual(
        actionA,
        actionB,
        `Lv.${level} differed on identical views with different hidden cards`,
      );
    }
  }
});

test('Levels 1, 2, and 3 each finish 1,000 games with always legal actions', () => {
  for (const level of [1, 2, 3]) {
    for (let i = 0; i < 1000; i += 1) {
      const result = playSingleGame(
        level * 100000 + i + 1,
        i % 2,
        level,
        level,
        level * 700000 + i + 1,
      );
      assert.ok(result, `Expected game result for Lv.${level} game #${i}`);
    }
  }
});

test('Over 2,000 alternating-first games, Level 2 beats Level 1 in both wins and net money', () => {
  const TOTAL_GAMES = 2000;
  let lv2Wins = 0;
  let lv1Wins = 0;
  let lv2NetMoney = 0;

  for (let i = 0; i < TOTAL_GAMES; i += 1) {
    const firstPlayer = i % 2;
    const result = playSingleGame(
      200000 + i + 1,
      firstPlayer,
      2, // player 0 = Lv.2
      1, // player 1 = Lv.1
      500000 + i + 1,
    );

    if (result.winner === 0) {
      lv2Wins += 1;
      lv2NetMoney += result.money;
    } else if (result.winner === 1) {
      lv1Wins += 1;
      lv2NetMoney -= result.money;
    }
  }

  assert.ok(
    lv2Wins > lv1Wins,
    `Expected Lv.2 wins (${lv2Wins}) > Lv.1 wins (${lv1Wins})`,
  );
  assert.ok(
    lv2NetMoney > 0,
    `Expected Lv.2 net money (${lv2NetMoney}) > 0 against Lv.1`,
  );
});

test('Over 2,000 alternating-first games, Level 3 beats Level 1 in both wins and net money', () => {
  const TOTAL_GAMES = 2000;
  let lv3Wins = 0;
  let lv1Wins = 0;
  let lv3NetMoney = 0;

  for (let i = 0; i < TOTAL_GAMES; i += 1) {
    const firstPlayer = i % 2;
    const result = playSingleGame(
      300000 + i + 1,
      firstPlayer,
      3, // player 0 = Lv.3
      1, // player 1 = Lv.1
      800000 + i + 1,
    );

    if (result.winner === 0) {
      lv3Wins += 1;
      lv3NetMoney += result.money;
    } else if (result.winner === 1) {
      lv1Wins += 1;
      lv3NetMoney -= result.money;
    }
  }

  assert.ok(
    lv3Wins > lv1Wins,
    `Expected Lv.3 wins (${lv3Wins}) > Lv.1 wins (${lv1Wins})`,
  );
  assert.ok(
    lv3NetMoney > 0,
    `Expected Lv.3 net money (${lv3NetMoney}) > 0 against Lv.1`,
  );
});
