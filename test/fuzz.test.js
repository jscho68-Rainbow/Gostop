import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_CARD_IDS, collectAllCardIdsInState, createRng } from '../src/cards.js';
import { applyAction, createGame, getLegalActions } from '../src/engine.js';

const ALL_CARD_SET = new Set(ALL_CARD_IDS);

function assertCardConservation(state, context) {
  const ids = collectAllCardIdsInState(state);
  assert.equal(ids.length, 51, `${context}: expected 51 total cards, got ${ids.length}`);
  const seen = new Set();
  for (const id of ids) {
    assert.ok(ALL_CARD_SET.has(id), `${context}: unknown card ${id}`);
    assert.equal(seen.has(id), false, `${context}: duplicate card ${id}`);
    seen.add(id);
  }
}

test('5,000판 무작위 합법 action 시뮬레이션: 예외 없음, 매 action 후 51장 보존, 모든 판 ended 도달', () => {
  const TOTAL_GAMES = 5000;
  const MAX_STEPS_PER_GAME = 200;

  let normalWins = 0;
  let nagariCount = 0;
  let chongtongCount = 0;
  let threePpukCount = 0;

  for (let gameIdx = 1; gameIdx <= TOTAL_GAMES; gameIdx += 1) {
    const firstPlayer = gameIdx % 2;
    const stakeMultiplier = gameIdx % 5 === 0 ? 2 : 1;
    let state = createGame({
      seed: gameIdx,
      firstPlayer,
      stakeMultiplier,
      pointValue: 100,
    });

    assertCardConservation(state, `game ${gameIdx} init`);

    const actionRng = createRng(`actions-${gameIdx}`);
    let steps = 0;

    while (state.phase !== 'ended') {
      assert.ok(
        steps < MAX_STEPS_PER_GAME,
        `game ${gameIdx} exceeded ${MAX_STEPS_PER_GAME} steps in phase ${state.phase}`,
      );

      const legal = getLegalActions(state);
      assert.ok(
        legal.length > 0,
        `game ${gameIdx} step ${steps}: no legal actions in phase ${state.phase}`,
      );

      const action = legal[actionRng.nextInt(legal.length)];

      // Verify state immutability on the first 50 games
      const beforeSnapshot = gameIdx <= 50 ? JSON.stringify(state) : null;
      const { state: nextState, events } = applyAction(state, action);
      if (beforeSnapshot !== null) {
        assert.equal(JSON.stringify(state), beforeSnapshot, `game ${gameIdx} step ${steps}: input state mutated`);
      }

      assert.ok(Array.isArray(events), `game ${gameIdx} step ${steps}: events should be an array`);
      assertCardConservation(nextState, `game ${gameIdx} step ${steps}`);

      state = nextState;
      steps += 1;
    }

    assert.equal(state.phase, 'ended');
    assert.deepEqual(getLegalActions(state), []);
    assert.ok(state.result !== null, `game ${gameIdx}: ended without result`);

    if (state.result.reason === 'nagari') {
      nagariCount += 1;
      assert.equal(state.result.winner, null);
      assert.equal(state.result.nextStakeMultiplier, stakeMultiplier * 2);
    } else {
      assert.ok(state.result.winner === 0 || state.result.winner === 1);
      assert.ok(state.result.finalScore > 0);
      assert.equal(state.result.money, state.result.finalScore * state.pointValue);
      if (state.result.reason === 'stop') normalWins += 1;
      else if (state.result.reason === 'chongtong') chongtongCount += 1;
      else if (state.result.reason === 'threePpuk') threePpukCount += 1;
      else assert.fail(`unexpected end reason: ${state.result.reason}`);
    }
  }

  assert.equal(normalWins + nagariCount + chongtongCount + threePpukCount, TOTAL_GAMES);
  assert.ok(normalWins > 0, 'expected at least one normal win across 5000 games');
  assert.ok(nagariCount > 0, 'expected at least one nagari across 5000 games');
});
