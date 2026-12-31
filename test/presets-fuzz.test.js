import test from 'node:test';
import assert from 'node:assert/strict';

import { collectAllCardIdsInState, createRng, getDeckIds } from '../src/cards.js';
import { PRESETS, getPresetRules } from '../src/rules.js';
import { applyAction, createGame, getLegalActions } from '../src/engine.js';
import { chooseAction, makeView } from '../src/ai.js';

function assertCardConservation(state, expectedDeckIds, context) {
  const ids = collectAllCardIdsInState(state);
  assert.equal(
    ids.length,
    expectedDeckIds.length,
    `${context}: expected ${expectedDeckIds.length} cards, got ${ids.length}`,
  );
  const expectedSet = new Set(expectedDeckIds);
  const seen = new Set();
  for (const id of ids) {
    assert.ok(expectedSet.has(id), `${context}: unexpected card ${id}`);
    assert.equal(seen.has(id), false, `${context}: duplicate card ${id}`);
    seen.add(id);
  }
}

function assertZeroSum(arr, expectedLen, context) {
  assert.equal(arr.length, expectedLen, `${context}: expected array length ${expectedLen}`);
  const sum = arr.reduce((a, b) => a + b, 0);
  assert.equal(sum, 0, `${context}: expected zero sum, got ${sum} (${JSON.stringify(arr)})`);
}

test('무작위 진행: 2인·3인 × 모든 PRESETS 각 500판 이상 예외 없이 ended, 카드 보존, payments 합 0', () => {
  const GAMES_PER_COMBO = 500;
  const MAX_STEPS = 250;

  for (const playerCount of [2, 3]) {
    for (const preset of PRESETS) {
      const rules = getPresetRules(preset.id, playerCount);
      const expectedDeckIds = getDeckIds(rules.bonusCards);

      for (let g = 1; g <= GAMES_PER_COMBO; g += 1) {
        const seed = `${preset.id}-${playerCount}p-${g}`;
        const firstPlayer = g % playerCount;
        const stakeMultiplier = g % 7 === 0 ? 2 : 1;

        let state = createGame({
          seed,
          players: playerCount,
          firstPlayer,
          stakeMultiplier,
          pointValue: 100,
          rules,
        });

        assertCardConservation(state, expectedDeckIds, `${seed} init`);
        assertZeroSum(state.sidePayments, playerCount, `${seed} init sidePayments`);

        const actionRng = createRng(`act-${seed}`);
        let steps = 0;

        while (state.phase !== 'ended') {
          assert.ok(steps < MAX_STEPS, `${seed}: exceeded ${MAX_STEPS} steps`);
          const legal = getLegalActions(state);
          assert.ok(legal.length > 0, `${seed} step ${steps}: no legal actions`);

          const action = legal[actionRng.nextInt(legal.length)];
          const res = applyAction(state, action);
          state = res.state;
          steps += 1;

          assertCardConservation(state, expectedDeckIds, `${seed} step ${steps}`);
          assertZeroSum(state.sidePayments, playerCount, `${seed} step ${steps} sidePayments`);
        }

        assert.equal(state.phase, 'ended');
        assert.deepEqual(getLegalActions(state), []);
        assert.ok(state.result !== null, `${seed}: ended without result`);
        assertZeroSum(state.result.payments, playerCount, `${seed} result.payments`);
      }
    }
  }
});

test('AI 레벨 1~3: 2인·3인 × 모든 PRESETS에서 항상 합법 수 선택 및 정상 종료', () => {
  const GAMES_PER_COMBO = 15;
  const MAX_STEPS = 250;

  for (const playerCount of [2, 3]) {
    for (const preset of PRESETS) {
      const rules = getPresetRules(preset.id, playerCount);
      const expectedDeckIds = getDeckIds(rules.bonusCards);

      for (let g = 1; g <= GAMES_PER_COMBO; g += 1) {
        const level = ((g - 1) % 3) + 1;
        const seed = `ai-${preset.id}-${playerCount}p-lv${level}-${g}`;
        let state = createGame({
          seed,
          players: playerCount,
          firstPlayer: g % playerCount,
          pointValue: 100,
          rules,
        });

        const rng = createRng(`airng-${seed}`);
        let steps = 0;

        while (state.phase !== 'ended') {
          assert.ok(steps < MAX_STEPS, `${seed}: exceeded step limit`);
          const view = makeView(state, state.currentPlayer);
          const action = chooseAction(view, level, rng);
          ({ state } = applyAction(state, action));
          steps += 1;
          assertCardConservation(state, expectedDeckIds, `${seed} step ${steps}`);
        }

        assertZeroSum(state.result.payments, playerCount, `${seed} result.payments`);
      }
    }
  }
});
